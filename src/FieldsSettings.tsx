import { useEffect, useState, type FormEvent } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import { api } from './api'
import { FIELD_TYPES, type Field, type FieldType } from './types'
import { Icon, Modal, showError } from './ui'

const parseOptions = (s: string) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))]

/** Форма добавления нового поля карточки */
export function NewFieldForm({ projectId, onCreated, onCancel }: {
  projectId: string; onCreated: (f: Field) => void; onCancel?: () => void
}) {
  const [name, setName] = useState('')
  const [type, setType] = useState<FieldType>('text')
  const [options, setOptions] = useState('')
  const [onCard, setOnCard] = useState(false)
  const [busy, setBusy] = useState(false)
  const valid = name.trim() && (type !== 'select' || parseOptions(options).length > 0)

  const submit = async (e?: FormEvent) => {
    e?.preventDefault(); e?.stopPropagation()
    if (!valid) return
    setBusy(true)
    try {
      const f = await api.createField(projectId, {
        name: name.trim(), type, options: type === 'select' ? parseOptions(options) : [], show_on_card: onCard,
      })
      onCreated(f); setName(''); setOptions(''); setOnCard(false); setType('text')
    } catch (err) { showError(err) }
    setBusy(false)
  }

  return (
    <div className="new-field">
      <div className="grid2">
        <label className="field">
          <span>Название поля</span>
          <input value={name} maxLength={60} placeholder="Например, Приоритет" onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit() } }} />
        </label>
        <label className="field">
          <span>Тип</span>
          <select value={type} onChange={(e) => setType(e.target.value as FieldType)}>
            {FIELD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
      </div>
      {type === 'select' && (
        <label className="field">
          <span>Варианты (через запятую)</span>
          <input value={options} placeholder="Низкий, Средний, Высокий" onChange={(e) => setOptions(e.target.value)} />
        </label>
      )}
      <label className="check-row">
        <input type="checkbox" checked={onCard} onChange={(e) => setOnCard(e.target.checked)} />
        <span>Показывать значение на карточке на доске</span>
      </label>
      <div className="row gap end">
        {onCancel && <button type="button" className="btn small" onClick={onCancel}>Отмена</button>}
        <button type="button" className="btn small primary" disabled={!valid || busy} onClick={() => submit()}>Добавить поле</button>
      </div>
    </div>
  )
}

function FieldRow({ field, first, last, onPatch, onMove, onDelete }: {
  field: Field; first: boolean; last: boolean
  onPatch: (p: Partial<Field>) => void; onMove: (d: -1 | 1) => void; onDelete: () => void
}) {
  const [name, setName] = useState(field.name)
  const [opts, setOpts] = useState(field.options.join(', '))
  useEffect(() => setName(field.name), [field.name])
  useEffect(() => setOpts(field.options.join(', ')), [field.options])

  return (
    <div className="settings-item">
      <div className="order-btns">
        <button className="icon-btn" disabled={first} onClick={() => onMove(-1)} aria-label="Выше">{Icon.up}</button>
        <button className="icon-btn" disabled={last} onClick={() => onMove(1)} aria-label="Ниже">{Icon.down}</button>
      </div>
      <div className="grow field-edit">
        <div className="grid2">
          <label className="field">
            <span>Название</span>
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)}
              onBlur={() => { const n = name.trim(); if (!n) setName(field.name); else if (n !== field.name) onPatch({ name: n }) }} />
          </label>
          <label className="field">
            <span>Тип</span>
            <select value={field.type} onChange={(e) => onPatch({ type: e.target.value as FieldType })}>
              {FIELD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
        </div>
        {field.type === 'select' && (
          <label className="field">
            <span>Варианты (через запятую)</span>
            <input value={opts} onChange={(e) => setOpts(e.target.value)} onBlur={() => onPatch({ options: parseOptions(opts) })} />
          </label>
        )}
        <label className="check-row">
          <input type="checkbox" checked={field.show_on_card} onChange={(e) => onPatch({ show_on_card: e.target.checked })} />
          <span>Показывать на карточке</span>
        </label>
      </div>
      <div className="item-side">
        <button className="icon-btn danger" onClick={onDelete} aria-label="Удалить поле">{Icon.trash}</button>
      </div>
    </div>
  )
}

export function FieldsSettings({ projectId, fields, onChange, onClose }: {
  projectId: string; fields: Field[]; onChange: (f: Field[]) => void; onClose: () => void
}) {
  const patch = async (id: string, p: Partial<Field>) => {
    onChange(fields.map((f) => (f.id === id ? { ...f, ...p } : f)))
    try { await api.updateField(id, p) } catch (e) { showError(e) }
  }
  const move = async (i: number, d: -1 | 1) => {
    const next = arrayMove(fields, i, i + d)
    onChange(next.map((f, k) => ({ ...f, position: k })))
    try { await api.reorderFields(next) } catch (e) { showError(e) }
  }
  const remove = async (f: Field) => {
    if (!confirm(`Удалить поле «${f.name}»? Его значения пропадут со всех карточек проекта.`)) return
    onChange(fields.filter((x) => x.id !== f.id))
    try { await api.deleteField(f.id) } catch (e) { showError(e) }
  }

  return (
    <Modal title="Поля карточек" onClose={onClose} wide footer={<button className="btn primary" onClick={onClose}>Готово</button>}>
      <p className="hint top">«Название задачи» есть у каждой карточки всегда. Ниже — дополнительные поля, они доступны во всех карточках этого проекта.</p>
      <div className="settings-list">
        {fields.length === 0 && <div className="muted pad">Дополнительных полей пока нет.</div>}
        {fields.map((f, i) => (
          <FieldRow key={f.id} field={f} first={i === 0} last={i === fields.length - 1}
            onPatch={(p) => patch(f.id, p)} onMove={(d) => move(i, d)} onDelete={() => remove(f)} />
        ))}
      </div>
      <h3 className="section-title">Новое поле</h3>
      <NewFieldForm projectId={projectId} onCreated={(f) => onChange([...fields, f])} />
    </Modal>
  )
}
