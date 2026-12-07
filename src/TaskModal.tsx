import { useState, type FormEvent } from 'react'
import { api } from './api'
import { DEFAULT_REMINDERS, REMINDERS, type Column, type Field, type Task } from './types'
import { FieldInput, Icon, Modal, fromLocalInput, showError, toLocalInput } from './ui'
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

  const remove = async () => {
    if (!task || !confirm(`Удалить задачу «${task.title}»?`)) return
    try { await api.deleteTask(task.id); onSaved(task, true) } catch (e) { showError(e) }
  }

  return (
    <Modal title={task ? 'Задача' : 'Новая задача'} onClose={onClose} wide
      footer={<>
        {task && <button className="btn danger" onClick={remove}>{Icon.trash}<span>Удалить</span></button>}
        <span className="grow" />
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn primary" disabled={!title.trim() || busy} onClick={() => save()}>{task ? 'Сохранить' : 'Создать'}</button>
      </>}>
      <form onSubmit={save} className="task-form">
        <label className="field">
          <span>Название задачи <i className="req">*</i></span>
          <input autoFocus={!task} value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} placeholder="Что нужно сделать?" />
        </label>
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
        {fields.map((f) => (
          <div className="field" key={f.id}>
            <span>{f.name}</span>
            <FieldInput field={f} value={values[f.id]} onChange={(v) => setValues((x) => ({ ...x, [f.id]: v }))} />
          </div>
        ))}
        <button type="submit" hidden />
      </form>
      {adding ? (
        <div className="add-field-box">
          <h3 className="section-title">Новое поле</h3>
          <NewFieldForm projectId={projectId} onCancel={() => setAdding(false)}
            onCreated={(f) => { onFieldsChanged([...fields, f]); setAdding(false) }} />
          <p className="hint">Поле появится во всех карточках этого проекта.</p>
        </div>
      ) : (
        <button className="btn ghost" onClick={() => setAdding(true)}>{Icon.plus}<span>Добавить поле</span></button>
      )}
    </Modal>
  )
}
