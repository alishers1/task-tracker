import { useEffect, useState, type FormEvent } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import { api } from './api'
import { COLORS, type Column, type Task } from './types'
import { Icon, Modal, plural, showError } from './ui'

/** Название, цвет и лимит колонки. Изменения сохраняются сразу. */
export function ColumnEditor({ column, onPatch, compact }: { column: Column; onPatch: (p: Partial<Column>) => void; compact?: boolean }) {
  const [name, setName] = useState(column.name)
  const [limit, setLimit] = useState(column.wip_limit?.toString() ?? '')
  useEffect(() => setName(column.name), [column.name])
  useEffect(() => setLimit(column.wip_limit?.toString() ?? ''), [column.wip_limit])

  const saveName = () => {
    const n = name.trim()
    if (!n) return setName(column.name)
    if (n !== column.name) onPatch({ name: n })
  }
  const saveLimit = () => {
    const v = limit.trim() === '' ? null : Math.max(1, Math.floor(Number(limit)) || 1)
    setLimit(v?.toString() ?? '')
    if (v !== column.wip_limit) onPatch({ wip_limit: v })
  }
  return (
    <div className={'column-editor' + (compact ? ' compact' : '')}>
      <label className="field">
        <span>Название</span>
        <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={saveName}
          onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} />
      </label>
      <label className="field limit">
        <span>Лимит задач</span>
        <input type="number" min={1} placeholder="нет" value={limit} onChange={(e) => setLimit(e.target.value)} onBlur={saveLimit}
          onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} />
      </label>
      <label className="check-row done-row">
        <input type="checkbox" checked={column.is_done} onChange={(e) => onPatch({ is_done: e.target.checked })} />
        <span>Финальный статус <span className="muted small">— задачи закрыты, напоминания не приходят</span></span>
      </label>
      <div className="field colors-field">
        <span>Цвет</span>
        <div className="colors">
          {COLORS.map((c) => (
            <button key={c} type="button" className={'swatch' + (c === column.color ? ' on' : '')}
              style={{ background: c }} aria-label={'Цвет ' + c} onClick={() => onPatch({ color: c })} />
          ))}
        </div>
      </div>
    </div>
  )
}

export function ColumnsSettings({ projectId, columns, tasks, onChange, onDelete, onClose }: {
  projectId: string; columns: Column[]; tasks: Task[]
  onChange: (c: Column[]) => void; onDelete: (c: Column) => void; onClose: () => void
}) {
  const [newName, setNewName] = useState('')

  const patch = async (id: string, p: Partial<Column>) => {
    onChange(columns.map((c) => (c.id === id ? { ...c, ...p } : c)))
    try { await api.updateColumn(id, p) } catch (e) { showError(e) }
  }
  const move = async (i: number, j: number) => {
    const next = arrayMove(columns, i, j)
    onChange(next.map((c, k) => ({ ...c, position: k })))
    try { await api.reorderColumns(next) } catch (e) { showError(e) }
  }
  const add = async (e?: FormEvent) => {
    e?.preventDefault()
    const n = newName.trim()
    if (!n) return
    try {
      const c = await api.createColumn(projectId, n, COLORS[columns.length % COLORS.length])
      onChange([...columns, c]); setNewName('')
    } catch (err) { showError(err) }
  }

  return (
    <Modal title={`Настройка колонок · ${columns.length}`} onClose={onClose} wide
      footer={<button className="btn primary" onClick={onClose}>Готово</button>}>
      <div className="settings-list">
        {columns.map((c, i) => {
          const n = tasks.filter((t) => t.column_id === c.id).length
          return (
            <div key={c.id} className="settings-item" style={{ borderLeftColor: c.color }}>
              <div className="order-btns">
                <button className="icon-btn" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Выше">{Icon.up}</button>
                <button className="icon-btn" disabled={i === columns.length - 1} onClick={() => move(i, i + 1)} aria-label="Ниже">{Icon.down}</button>
              </div>
              <ColumnEditor column={c} onPatch={(p) => patch(c.id, p)} compact />
              <div className="item-side">
                <span className="muted small">{n} {plural(n, 'задача', 'задачи', 'задач')}</span>
                <button className="icon-btn danger" onClick={() => onDelete(c)} aria-label="Удалить колонку">{Icon.trash}</button>
              </div>
            </div>
          )
        })}
      </div>
      <form className="add-row" onSubmit={add}>
        <input placeholder="Название новой колонки" value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} />
        <button className="btn" disabled={!newName.trim()}>{Icon.plus}<span>Добавить</span></button>
      </form>
      <p className="hint">Порядок колонок меняется стрелками. Лимит задач — необязательный: если задач больше лимита, счётчик колонки станет красным.</p>
    </Modal>
  )
}

export function DeleteColumnModal({ column, columns, taskCount, onClose, onDone }: {
  column: Column; columns: Column[]; taskCount: number; onClose: () => void; onDone: () => void
}) {
  const others = columns.filter((c) => c.id !== column.id)
  const [target, setTarget] = useState<string>(others[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try { await api.deleteColumn(column, taskCount && target ? target : null); onDone() }
    catch (e) { showError(e); setBusy(false) }
  }
  return (
    <Modal title={`Удалить колонку «${column.name}»?`} onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn danger-fill" disabled={busy} onClick={run}>Удалить</button>
      </>}>
      {taskCount === 0 ? <p>В колонке нет задач.</p> : (
        <>
          <p>В колонке {taskCount} {plural(taskCount, 'задача', 'задачи', 'задач')}. Что с ними сделать?</p>
          <label className="field">
            <span>Задачи</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {others.map((c) => <option key={c.id} value={c.id}>Перенести в «{c.name}»</option>)}
              <option value="">Удалить вместе с колонкой</option>
            </select>
          </label>
        </>
      )}
    </Modal>
  )
}
