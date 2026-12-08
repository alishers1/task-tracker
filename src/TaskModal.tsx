import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { api } from './api'
import { DEFAULT_REMINDERS, REMINDERS, type Column, type Field, type Task } from './types'
import { FieldInput, Icon, Modal, formatDeadline, fromLocalInput, showError, toLocalInput } from './ui'

const FULL_KEY = 'task-tracker-task-fullscreen'
import { NewFieldForm } from './FieldsSettings'

export function TaskModal({ projectId, task, columnId, columns, fields, telegramReady, onFieldsChanged, onClose, onSaved }: {
  projectId: string; task: Task | null; columnId: string; columns: Column[]; fields: Field[]; telegramReady: boolean
  onFieldsChanged: (f: Field[]) => void; onClose: () => void; onSaved: (t: Task, deleted?: boolean) => void
}) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [col, setCol] = useState(task?.column_id ?? columnId)
  const [values, setValues] = useState<Record<string, unknown>>(task?.field_values ?? {})
  const [deadline, setDeadline] = useState(task?.deadline ? toLocalInput(task.deadline) : '')
  const [reminders, setReminders] = useState<string[]>(task ? task.reminders : DEFAULT_REMINDERS)
  const [adding, setAdding] = useState(false)
  const toggleReminder = (v: string) =>
    setReminders((r) => (r.includes(v) ? r.filter((x) => x !== v) : [...r, v]))
  const [busy, setBusy] = useState(false)
  const [full, setFull] = useState(() => {
    try { return localStorage.getItem(FULL_KEY) !== '0' } catch { return true }
  })
  const toggleFull = () => setFull((f) => {
    try { localStorage.setItem(FULL_KEY, f ? '0' : '1') } catch { /* ignore */ }
    return !f
  })

  // Несохранённые изменения: спрашиваем перед закрытием, чтобы не потерять длинное описание
  const snapshot = JSON.stringify([title, col, values, deadline, [...reminders].sort()])
  const [initial] = useState(snapshot)
  const dirty = snapshot !== initial
  const close = useCallback(() => {
    if (dirty && !confirm('Есть несохранённые изменения. Закрыть без сохранения?')) return
    onClose()
  }, [dirty, onClose])
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const longFields = useMemo(() => fields.filter((f) => f.type === 'textarea'), [fields])
  const shortFields = useMemo(() => fields.filter((f) => f.type !== 'textarea'), [fields])

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    const t = title.trim()
    if (!t) return
    setBusy(true)
    try {
      // убираем значения удалённых полей
      const dl = deadline ? fromLocalInput(deadline) : null
      const clean = Object.fromEntries(Object.entries(values).filter(([k]) => fields.some((f) => f.id === k)))
      if (task) {
        const patch: Partial<Task> = { title: t, field_values: clean, deadline: dl, reminders }
        let position = task.position
        if (col !== task.column_id) {
          const n = (await api.tasks(projectId)).filter((x) => x.column_id === col).length
          patch.column_id = col; patch.position = position = n
        }
        await api.updateTask(task.id, patch)
        onSaved({ ...task, ...patch, position, updated_at: new Date().toISOString() })
      } else {
        onSaved(await api.createTask({ project_id: projectId, column_id: col, title: t, field_values: clean, deadline: dl, reminders }))
      }
    } catch (err) { showError(err); setBusy(false) }
  }

  // Ctrl/Cmd + Enter — сохранить
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save() } }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  })

  const remove = async () => {
    if (!task || !confirm(`Удалить задачу «${task.title}»?`)) return
    try { await api.deleteTask(task.id); onSaved(task, true) } catch (e) { showError(e) }
  }

  const fieldBlock = (f: Field) => (
    <div className={'field' + (f.type === 'textarea' ? ' long' : '')} key={f.id}>
      <span>{f.name}</span>
      <FieldInput field={f} value={values[f.id]} onChange={(v) => setValues((x) => ({ ...x, [f.id]: v }))} />
    </div>
  )

  return (
    <Modal title={task ? 'Задача' : 'Новая задача'} onClose={close} wide full={full}
      headExtra={
        <button className="icon-btn" onClick={toggleFull}
          title={full ? 'Обычное окно' : 'На весь экран'} aria-label={full ? 'Обычное окно' : 'На весь экран'}>
          {full ? Icon.shrink : Icon.expand}
        </button>
      }
      footer={<>
        {task && <button className="btn danger" onClick={remove}>{Icon.trash}<span>Удалить</span></button>}
        <span className="grow" />
        <span className="muted small save-hint">Ctrl + Enter — сохранить</span>
        <button className="btn" onClick={close}>Отмена</button>
        <button className="btn primary" disabled={!title.trim() || busy} onClick={() => save()}>{task ? 'Сохранить' : 'Создать'}</button>
      </>}>
      <form onSubmit={save} className="task-layout">
        <div className="task-main">
          <label className="field">
            <span>Название задачи <i className="req">*</i></span>
            <input className="title-input" autoFocus={!task} value={title} maxLength={300}
              onChange={(e) => setTitle(e.target.value)} placeholder="Что нужно сделать?" />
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

          {task && (
            <div className="task-meta muted small">
              <div>Создана: {formatDeadline(task.created_at)}</div>
              <div>Изменена: {formatDeadline(task.updated_at)}</div>
            </div>
          )}
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
