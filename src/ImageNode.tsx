/**
 * Картинка в описании задачи.
 * В тексте хранится только путь к файлу (data-path) в закрытом хранилище;
 * при показе запрашивается временная ссылка.
 */
import { useEffect, useState } from 'react'
import { Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, type Editor, type NodeViewProps } from '@tiptap/react'
import { TextSelection } from '@tiptap/pm/state'
import { MAX_IMAGE_BYTES, images } from './api'
import { uid } from './store'
import { toast } from './toast'

function ImageView({ node, selected }: NodeViewProps) {
  const { path, src, uploadId, alt } = node.attrs as { path: string | null; src: string | null; uploadId: string | null; alt: string | null }
  const [url, setUrl] = useState<string | null>(path ? null : src)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!path) { setUrl(src); return }
    let alive = true
    images.url(path).then((u) => alive && setUrl(u)).catch(() => alive && setFailed(true))
    return () => { alive = false }
  }, [path, src])

  return (
    <NodeViewWrapper className={'rt-image' + (selected ? ' selected' : '') + (uploadId ? ' uploading' : '')} data-drag-handle="">
      {url ? (
        <img src={url} alt={alt ?? ''} draggable={false}
          title="Двойной клик — открыть в полном размере"
          onDoubleClick={() => window.open(url, '_blank', 'noopener')} />
      ) : (
        <div className="rt-image-stub">{failed ? 'Не удалось загрузить изображение' : 'Загрузка изображения…'}</div>
      )}
      {uploadId && <div className="rt-image-badge">Загрузка…</div>}
    </NodeViewWrapper>
  )
}

export const ImageNode = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      path: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-path'),
        renderHTML: (a) => (a.path ? { 'data-path': a.path } : {}),
      },
      src: {
        default: null,
        parseHTML: (el) => el.getAttribute('src'),
        // временные blob-ссылки и картинки из хранилища в текст не пишем
        renderHTML: (a) => (!a.src || a.path || String(a.src).startsWith('blob:') ? {} : { src: a.src }),
      },
      alt: { default: null },
      uploadId: { default: null, rendered: false },
    }
  },
  parseHTML() {
    return [{ tag: 'img[data-path]' }, { tag: 'img[src]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['img', mergeAttributes(HTMLAttributes)]
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView)
  },
})

/* Счётчик незавершённых загрузок — карточка ждёт их перед закрытием */
let pending = 0
let waiters: (() => void)[] = []
const done = () => { pending--; if (pending <= 0) { pending = 0; waiters.forEach((w) => w()); waiters = [] } }
export const uploadsInProgress = () => pending > 0
export function waitForUploads(): Promise<void> {
  return pending ? new Promise((r) => waiters.push(r)) : Promise.resolve()
}

const isImage = (f: File) => /^image\/(png|jpe?g|gif|webp)$/i.test(f.type)

/** Вставить картинки: сразу показываем превью, файл загружается в фоне */
export function insertImages(editor: Editor, files: File[], pos?: number) {
  const list = files.filter(isImage)
  if (!list.length) return false
  for (const file of list) {
    if (file.size > MAX_IMAGE_BYTES) { toast(`«${file.name}» больше 10 МБ — не загружено`, true); continue }
    const id = uid()
    const preview = URL.createObjectURL(file)
    const node = editor.schema.nodes.image.create({ src: preview, uploadId: id, alt: file.name })
    const tr = pos !== undefined ? editor.state.tr.insert(pos, node) : editor.state.tr.replaceSelectionWith(node)
    // курсор — на строку под картинкой, чтобы следующий ввод не заменил её
    let after = -1
    tr.doc.descendants((n, p) => {
      if (after >= 0) return false
      if (n.type.name === 'image' && n.attrs.uploadId === id) { after = p + n.nodeSize; return false }
      return true
    })
    if (after >= 0) {
      const next = tr.doc.nodeAt(after)
      if (!next || !next.isTextblock) tr.insert(after, editor.schema.nodes.paragraph.create())
      tr.setSelection(TextSelection.create(tr.doc, after + 1))
    }
    editor.view.dispatch(tr.scrollIntoView())

    const update = (attrs: Record<string, unknown> | null) => {
      if (editor.isDestroyed) return
      editor.state.doc.descendants((n, p) => {
        if (n.type.name !== 'image' || n.attrs.uploadId !== id) return true
        const t = editor.state.tr
        editor.view.dispatch(attrs ? t.setNodeMarkup(p, undefined, { ...n.attrs, ...attrs }) : t.delete(p, p + n.nodeSize))
        return false
      })
    }
    pending++
    images.upload(file)
      .finally(done)
      .then((r) => update({ path: r.path, src: r.path ? preview : r.src, uploadId: null }))
      .catch((e) => {
        console.error(e)
        update(null)
        toast('Не удалось загрузить изображение: ' + (e?.message ?? e), true)
      })
  }
  return true
}

/** Открыть выбор файла и вставить выбранные картинки */
export function pickImages(editor: Editor) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/png,image/jpeg,image/gif,image/webp'
  input.multiple = true
  input.style.display = 'none'
  // поле должно быть в документе — иначе Safari на iPhone не отдаёт выбранные файлы
  document.body.appendChild(input)
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])]
    input.remove()
    if (files.length) insertImages(editor, files)
  })
  input.addEventListener('cancel', () => input.remove())
  input.click()
}
