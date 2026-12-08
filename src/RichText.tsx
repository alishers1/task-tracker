/**
 * Редактор многострочного текста (описание задачи и др.).
 * Ввод «/» открывает меню команд. Чтобы добавить команду — допишите её в SLASH_COMMANDS.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { EditorContent, Extension, useEditor, type Editor, type Range } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { PluginKey } from '@tiptap/pm/state'
import Suggestion, { exitSuggestion } from '@tiptap/suggestion'
import { ImageNode, insertImages, pickImages } from './ImageNode'

/* ---------- Команды меню «/» ---------- */
export interface SlashCommand {
  id: string
  title: string
  hint: string
  /** Слова, по которым команду можно найти: «/лин», «/hr» … */
  keywords: string[]
  icon: ReactNode
  run: (editor: Editor, range: Range) => void
}

const ico = (d: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: 'line',
    title: 'Линия',
    hint: 'Сплошная линия на всю ширину',
    keywords: ['линия', 'разделитель', 'черта', 'line', 'hr', 'divider', '---'],
    icon: ico(<path d="M3 12h18" />),
    run: (editor, range) => editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
  {
    id: 'image',
    title: 'Изображение',
    hint: 'Загрузить картинку с устройства',
    keywords: ['изображение', 'картинка', 'скриншот', 'фото', 'image', 'img', 'picture'],
    icon: ico(<><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" /></>),
    run: (editor, range) => { editor.chain().focus().deleteRange(range).run(); pickImages(editor) },
  },
]

function filterCommands(query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return SLASH_COMMANDS
  return SLASH_COMMANDS.filter((c) =>
    c.title.toLowerCase().includes(q) || c.keywords.some((k) => k.toLowerCase().startsWith(q)))
}

/* ---------- Преобразования текста ---------- */
const looksLikeHtml = (s: string) => /^\s*<(p|h\d|ul|ol|hr|blockquote|pre|div|img)[\s>/]/i.test(s)
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Старые значения были обычным текстом — переводим их в HTML с сохранением переносов строк */
export function toHtml(value: unknown): string {
  if (typeof value !== 'string' || !value) return ''
  if (looksLikeHtml(value)) return value
  return value.split('\n').map((line) => `<p>${escapeHtml(line)}</p>`).join('')
}

/** HTML → обычный текст (для превью на карточке и поиска) */
export function htmlToText(value: unknown): string {
  if (typeof value !== 'string') return ''
  if (!looksLikeHtml(value)) return value
  const el = document.createElement('div')
  el.innerHTML = value
    .replace(/<hr[^>]*>/gi, '<p>—</p>')
    .replace(/<img[^>]*>/gi, '<p>[изображение]</p>')
    .replace(/<\/(p|h\d|li|blockquote)>/gi, '</$1> ')
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/* ---------- Редактор ---------- */
type MenuState = {
  items: SlashCommand[]
  index: number
  rect: DOMRect | null
  pick: (c: SlashCommand) => void
}

const slashKey = new PluginKey('slash-commands')

export function RichText({ value, onChange, placeholder = 'Введите текст, «/» для команд, Ctrl+V — вставить скриншот' }: {
  value: unknown; onChange: (html: string) => void; placeholder?: string
}) {
  const [menu, setMenu] = useState<MenuState | null>(null)
  const menuRef = useRef(menu)
  menuRef.current = menu
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const slash = useMemo(() => Extension.create({
    name: 'slashCommands',
    addProseMirrorPlugins() {
      return [Suggestion<SlashCommand, SlashCommand>({
        editor: this.editor,
        pluginKey: slashKey,
        char: '/',
        items: ({ query }) => filterCommands(query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => ({
          onStart: (p) => setMenu({ items: p.items, index: 0, rect: p.clientRect?.() ?? null, pick: p.command }),
          onUpdate: (p) => setMenu((m) => ({
            items: p.items, rect: p.clientRect?.() ?? null, pick: p.command,
            index: Math.min(m?.index ?? 0, Math.max(0, p.items.length - 1)),
          })),
          onExit: () => setMenu(null),
          onKeyDown: ({ event, view }) => {
            const m = menuRef.current
            if (!m || !m.items.length) return false
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              const d = event.key === 'ArrowDown' ? 1 : -1
              setMenu({ ...m, index: (m.index + d + m.items.length) % m.items.length })
              return true
            }
            if (event.key === 'Enter' || event.key === 'Tab') {
              m.pick(m.items[m.index])
              return true
            }
            if (event.key === 'Escape') {
              // помечаем, чтобы карточка задачи не закрылась этим же нажатием
              ;(event as KeyboardEvent & { slashHandled?: boolean }).slashHandled = true
              exitSuggestion(view, slashKey)
              setMenu(null)
              return true
            }
            return false
          },
        }),
      })]
    },
  }), [])

  const editorRef = useRef<Editor | null>(null)
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
      Placeholder.configure({ placeholder }),
      ImageNode,
      slash,
    ],
    editorProps: {
      // Ctrl+V / «Вставить» из контекстного меню: картинки из буфера обмена загружаем
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])]
        if (!files.length || !editorRef.current) return false
        const handled = insertImages(editorRef.current, files)
        if (handled) event.preventDefault()
        return handled
      },
      // перетаскивание файлов в описание
      handleDrop: (view, event, _slice, moved) => {
        const files = [...(event.dataTransfer?.files ?? [])]
        if (moved || !files.length || !editorRef.current) return false
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
        const handled = insertImages(editorRef.current, files, pos)
        if (handled) event.preventDefault()
        return handled
      },
    },
    content: toHtml(value),
    onUpdate: ({ editor }) => onChangeRef.current(editor.isEmpty ? '' : editor.getHTML()),
  })
  editorRef.current = editor

  return (
    <div className="rich-editor" onMouseDown={(e) => {
      // клик по пустому месту рамки ставит курсор в конец текста
      if (e.target === e.currentTarget && editor) { e.preventDefault(); editor.commands.focus('end') }
    }}>
      <EditorContent editor={editor} className="rich-content" />
      {menu && menu.items.length > 0 && menu.rect && createPortal(
        <SlashMenu menu={menu} onHover={(i) => setMenu({ ...menu, index: i })} />, document.body)}
    </div>
  )
}

function SlashMenu({ menu, onHover }: { menu: MenuState; onHover: (i: number) => void }) {
  const r = menu.rect!
  const height = Math.min(320, 44 + menu.items.length * 52)
  const below = r.bottom + 6 + height < window.innerHeight
  const style = {
    left: Math.max(8, Math.min(r.left, window.innerWidth - 288)),
    top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - height),
  }
  return (
    <div className="slash-menu" style={style} onMouseDown={(e) => e.preventDefault()}>
      <div className="slash-title">Вставить</div>
      {menu.items.map((c, i) => (
        <button key={c.id} type="button" className={'slash-item' + (i === menu.index ? ' active' : '')}
          onMouseEnter={() => onHover(i)} onClick={() => menu.pick(c)}>
          <span className="slash-icon">{c.icon}</span>
          <span className="slash-text"><b>{c.title}</b><span>{c.hint}</span></span>
        </button>
      ))}
    </div>
  )
}
