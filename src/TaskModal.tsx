import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from './api'
import { DEFAULT_REMINDERS, REMINDERS, type Column, type Field, type Task } from './types'
import { FieldInput, Icon, Modal, formatDeadline, fromLocalInput, isEmpty, showError, toLocalInput } from './ui'

const FULL_KEY = 'task-tracker-task-fullscreen'
import { NewFieldForm } from './FieldsSettings'
import { uploadsInProgress, waitForUploads } from './ImageNode'

type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'uploading'
const AUTOSAVE_MS = 600

const sameTime = (a: string | null, b: string | null) =>
  (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null)
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/**
 * Карточка задачи с автосохранением (как в Notion / Linear):
 * изменения пишутся в базу сами через ~0,6 с после последнего ввода,
 * новая задача создаётся, как только у неё появилось название.
 */
export function TaskModal({ projectId, task, columnId, columns, fields, telegramReady, onFieldsChanged, onClose, onChange, onDeleted }: {
  projectId: string; task: Task | null; columnId: string; columns: Column[]; fields: Field[]; telegramReady: boolean
  onFieldsChanged: (f: Field[]) => void; onClose: () => void
  /** Задача создана или изменена — обновить доску, карточка остаётся открытой */
  onChange: (t: Task) => void
  onDeleted: (t: Task) => void
}) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [col, setCol] = useState(task?.column_id ?? columnId)
  const [values, setValues] = useState<Record<string, unknown>>(task?.field_values ?? {})
  const [deadline, setDeadline] = useState(task?.deadline ? toLocalInput(task.deadline) : '')
  const [reminders, setReminders] = useState<string[]>(task ? task.reminders : DEFAULT_REMINDERS)
  const [adding, setAdding] = useState(false)
  const toggleReminder = (v: string) =>
    setReminders((r) => (r.includes(v) ? r.filter((x) => x !== v) : [...r, v]))
  const [full, setFull] = useState(() => {
    try { return localStorage.getItem(FULL_KEY) !== '0' } catch { return true }
  })
  const toggleFull = () => setFull((f) => {
    try { localStorage.setItem(FULL_KEY, f ? '0' : '1') } catch { /* ignore */ }
    return !f
  })

  /* ---------- Автосохранение ---------- */
  const [status, setStatus] = useState<SaveStatus>('idle')
  const [savedTask, setSavedTask] = useState<Task | null>(task)
  const savedRef = useRef<Task | null>(task)        // последняя сохранённая версия
  const draftRef = useRef({ title, col, values, deadline, reminders })
  draftRef.current = { title, col, values, deadline, reminders }
  const fieldsRef = useRef(fields)
  fieldsRef.current = fields
  const cbRef = useRef({ onChange })
  cbRef.current = { onChange }
  const queue = useRef<Promise<void>>(Promise.resolve())
  const timer = useRef<number | undefined>(undefined)

  /** Записать текущий черновик (запросы идут строго по очереди) */
  const persist = useCallback(() => {
    window.clearTimeout(timer.current); timer.current = undefined
    queue.current = queue.current.then(async () => {
      const d = draftRef.current
      const t = d.title.trim()
      const dl = d.deadline ? fromLocalInput(d.deadline) : null
      const clean = Object.fromEntries(Object.entries(d.values).filter(([k]) => fieldsRef.current.some((f) => f.id === k)))
      const cur = savedRef.current
      try {
        if (!cur) {
          if (!t) { setStatus('idle'); return } // без названия задачу не создаём
          setStatus('saving')
          const created = await api.createTask({
            project_id: projectId, column_id: d.col, title: t, field_values: clean, deadline: dl, reminders: d.reminders,
          })
          savedRef.current = created; setSavedTask(created)
          cbRef.current.onChange(created)
        } else {
          const patch: Partial<Task> = {}
          if (t && t !== cur.title) patch.title = t
          if (JSON.stringify(clean) !== JSON.stringify(cur.field_values ?? {})) patch.field_values = clean
          if (!sameTime(dl, cur.deadline)) patch.deadline = dl
          if (!sameSet(d.reminders, cur.reminders)) patch.reminders = d.reminders
          if (d.col !== cur.column_id) {
            patch.column_id = d.col
            patch.position = (await api.tasks(projectId)).filter((x) => x.column_id === d.col).length
          }
          if (!Object.keys(patch).length) { setStatus((s) => (s === 'pending' ? 'saved' : s)); return }
          setStatus('saving')
          await api.updateTask(cur.id, patch)
          const next = { ...cur, ...patch, updated_at: new Date().toISOString() }
          savedRef.current = next; setSavedTask(next)
          cbRef.current.onChange(next)
        }
        setStatus('saved')
      } catch (err) { showError(err); setStatus('error') }
    })
    return queue.current
  }, [projectId])

  // Любое изменение — сохранить с небольшой задержкой
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    setStatus('pending')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(persist, AUTOSAVE_MS)
  }, [title, col, values, deadline, reminders, persist])

  // Если карточку закрыли другим способом (назад в браузере и т. п.) — дописать изменения
  useEffect(() => () => { if (timer.current) persist() }, [persist])

  // Не дать закрыть вкладку, пока изменения не записаны
  const unsaved = status === 'pending' || status === 'saving' || status === 'error' || status === 'uploading'
  useEffect(() => {
    if (!unsaved) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [unsaved])

  const closing = useRef(false)
  const close = useCallback(async () => {
    if (closing.current) return
    closing.current = true
    if (uploadsInProgress()) {
      setStatus('uploading')
      await waitForUploads()
      await new Promise((r) => setTimeout(r, 80)) // дать редактору записать путь к картинке
    }
    await persist()
    const d = draftRef.current
    const hasContent = Object.values(d.values).some((v) => !isEmpty(v)) || d.deadline
    if (!savedRef.current && !d.title.trim() && hasContent &&
      !confirm('У задачи нет названия, поэтому она не сохранится. Закрыть?')) { closing.current = false; return }
    onClose()
  }, [persist, onClose])

  // Ctrl/Cmd + Enter — закрыть карточку (всё уже сохранено)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); close() } }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [close])

  const longFields = useMemo(() => fields.filter((f) => f.type === 'textarea'), [fields])
  const shortFields = useMemo(() => fields.filter((f) => f.type !== 'textarea'), [fields])

  const remove = async () => {
    const cur = savedRef.current
    if (!cur) { onClose(); return }
    if (!confirm(`Удалить задачу «${cur.title}»?`)) return
    window.clearTimeout(timer.current); timer.current = undefined
    try { await queue.current; await api.deleteTask(cur.id); onDeleted(cur) } catch (e) { showError(e) }
  }

  const statusView = status === 'uploading'
    ? <span className="save-status">{Icon.spinner}Загрузка изображения…</span>
    : status === 'saving' || status === 'pending'
    ? <span className="save-status">{Icon.spinner}Сохранение…</span>
    : status === 'error'
      ? <button className="save-status error" onClick={() => persist()}>Не сохранено · повторить</button>
      : status === 'saved'
        ? <span className="save-status ok">{Icon.check}Сохранено</span>
        : !savedRef.current
          ? <span className="save-status muted">Задача создастся, когда появится название</span>
          : null

  const fieldBlock = (f: Field) => (
    <div className={'field' + (f.type === 'textarea' ? ' long' : '')} key={f.id}>
      <span>{f.name}</span>
      <FieldInput field={f} value={values[f.id]} onChange={(v) => setValues((x) => ({ ...x, [f.id]: v }))} />
    </div>
  )

  return (
    <Modal title={savedTask ? 'Задача' : 'Новая задача'} onClose={close} wide full={full}
      headExtra={<>
        {statusView}
        {savedTask && (
          <button className="icon-btn danger" onClick={remove} title="Удалить задачу" aria-label="Удалить задачу">{Icon.trash}</button>
        )}
        <button className="icon-btn" onClick={toggleFull}
          title={full ? 'Обычное окно' : 'На весь экран'} aria-label={full ? 'Обычное окно' : 'На весь экран'}>
          {full ? Icon.shrink : Icon.expand}
        </button>
      </>}>
      <form onSubmit={(e) => { e.preventDefault(); persist() }} className="task-layout">
        <div className="task-main">
          <label className="field">
            <span>Название задачи <i className="req">*</i></span>
            <input className="title-input" autoFocus={!task} value={title} maxLength={300}
              onChange={(e) => setTitle(e.target.value)} placeholder="Что нужно сделать?" />
            {savedTask && !title.trim() && <span className="error-text">Название не может быть пустым — сохранено прежнее</span>}
          </label>
          {longFields.map(fieldBlock)}
        </div>

        <div className="task-side">
          <label className="field">
            <span>Статус</span>
            <select value={col} onChange={(e) => setCol(e.target.value)}>
              {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <div className="deadline-box">
            <label className="field">
              <span>Дедлайн</span>
              <div className="row gap">
                <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                {deadline && <button type="button" className="icon-btn" title="Убрать дедлайн" onClick={() => setDeadline('')}>{Icon.close}</button>}
              </div>
            </label>
            <div className={'field' + (deadline ? '' : ' disabled')}>
              <span>Напомнить в Telegram</span>
              <div className="toggles">
                {REMINDERS.map((r) => (
                  <button type="button" key={r.value} disabled={!deadline}
                    className={'toggle' + (reminders.includes(r.value) ? ' on' : '')}
                    onClick={() => toggleReminder(r.value)}>{r.label}</button>
                ))}
              </div>
              {deadline && !telegramReady && (
                <p className="hint warn">Telegram ещё не подключён — напоминания начнут приходить после настройки (кнопка {Icon.send} вверху страницы).</p>
              )}
            </div>
          </div>
          {shortFields.map(fieldBlock)}

          {adding ? (
            <div className="add-field-box">
              <h3 className="section-title">Новое поле</h3>
              <NewFieldForm projectId={projectId} onCancel={() => setAdding(false)}
                onCreated={(f) => { onFieldsChanged([...fields, f]); setAdding(false) }} />
              <p className="hint">Поле появится во всех карточках этого проекта.</p>
            </div>
          ) : (
            <button type="button" className="btn ghost" onClick={() => setAdding(true)}>{Icon.plus}<span>Добавить поле</span></button>
          )}

          {savedTask && (
            <div className="task-meta muted small">
              <div>Создана: {formatDeadline(savedTask.created_at)}</div>
              <div>Изменена: {formatDeadline(savedTask.updated_at)}</div>
              <div className="autosave-note">Изменения сохраняются автоматически · Ctrl + Enter или Esc — закрыть</div>
            </div>
          )}
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
