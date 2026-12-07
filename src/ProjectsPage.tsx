import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, type Counts } from './api'
import type { Column, Project } from './types'
import { Icon, Modal, Popover, plural, showError, toast, useRefreshOnFocus } from './ui'

export function ProjectsPage({ onOpen }: { onOpen: (id: string) => void }) {
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [counts, setCounts] = useState<Counts>({})
  const [editing, setEditing] = useState<Project | 'new' | null>(null)

  const load = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([api.projects(), api.taskCounts()])
      setProjects(p); setCounts(c)
    } catch (e) { showError(e) }
  }, [])
  useEffect(() => { load() }, [load])
  useRefreshOnFocus(load)

  const remove = async (p: Project) => {
    const n = Object.values(counts[p.id] ?? {}).reduce((a, b) => a + b, 0)
    if (!confirm(`Удалить проект «${p.name}»?` + (n ? `\nВместе с ним удалятся ${n} ${plural(n, 'задача', 'задачи', 'задач')}.` : ''))) return
    try { await api.deleteProject(p.id); toast('Проект удалён'); load() } catch (e) { showError(e) }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Проекты</h1>
        <button className="btn primary" onClick={() => setEditing('new')}>{Icon.plus}<span>Новый проект</span></button>
      </div>

      {projects === null ? <div className="muted pad">Загрузка…</div> : projects.length === 0 ? (
        <div className="empty">
          {Icon.folder}
          <p>Пока нет ни одного проекта</p>
          <button className="btn primary" onClick={() => setEditing('new')}>{Icon.plus}<span>Создать первый проект</span></button>
        </div>
      ) : (
        <div className="project-grid">
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} counts={counts[p.id] ?? {}}
              onOpen={() => onOpen(p.id)} onEdit={() => setEditing(p)} onDelete={() => remove(p)}
              onChanged={(patch) => setProjects((ps) => ps!.map((x) => (x.id === p.id ? { ...x, ...patch } : x)))} />
          ))}
        </div>
      )}

      {editing && (
        <ProjectModal project={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
          onSaved={(id) => { setEditing(null); load(); if (id) onOpen(id) }} />
      )}
    </div>
  )
}

function ProjectCard({ project, counts, onOpen, onEdit, onDelete, onChanged }: {
  project: Project; counts: Record<string, number>
  onOpen: () => void; onEdit: () => void; onDelete: () => void; onChanged: (p: Partial<Project>) => void
}) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  return (
    <div className="project-card" onClick={onOpen} role="link" tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onOpen()}>
      <div className="project-head">
        <span className="project-name">{project.name}</span>
        <BellControl project={project} counts={counts} onChanged={onChanged} />
      </div>
      <div className="project-foot">
        <span className="muted">{total} {plural(total, 'задача', 'задачи', 'задач')}</span>
        <span className="project-actions" onClick={(e) => e.stopPropagation()}>
          <button className="icon-btn" title="Переименовать" onClick={onEdit}>{Icon.edit}</button>
          <button className="icon-btn danger" title="Удалить" onClick={onDelete}>{Icon.trash}</button>
        </span>
      </div>
    </div>
  )
}

/** Колокольчик: число задач в выбранных статусах. При наведении появляются «три точки» с настройками. */
function BellControl({ project, counts, onChanged }: {
  project: Project; counts: Record<string, number>; onChanged: (p: Partial<Project>) => void
}) {
  const [open, setOpen] = useState(false)
  const [cols, setCols] = useState<Column[] | null>(null)
  const count = project.bell_column_ids.reduce((s, id) => s + (counts[id] ?? 0), 0)
  const close = useCallback(() => setOpen(false), [])

  const openSettings = async () => {
    setOpen(true)
    try { setCols(await api.columns(project.id)) } catch (e) { showError(e) }
  }
  const save = async (patch: Partial<Project>) => {
    onChanged(patch)
    try { await api.updateProject(project.id, patch) } catch (e) { showError(e) }
  }
  const toggle = (id: string) => {
    const ids = project.bell_column_ids.includes(id)
      ? project.bell_column_ids.filter((x) => x !== id)
      : [...project.bell_column_ids, id]
    save({ bell_column_ids: ids })
  }

  const names = cols?.filter((c) => project.bell_column_ids.includes(c.id)).map((c) => c.name).join(', ')
  const title = !project.bell_enabled ? 'Счётчик выключен'
    : project.bell_column_ids.length === 0 ? 'Не выбран статус для подсчёта'
    : `Активных задач: ${count}` + (names ? ` (${names})` : '')

  return (
    <div className={'bell-wrap' + (open ? ' open' : '')} onClick={(e) => e.stopPropagation()}>
      <span className={'bell' + (project.bell_enabled && count > 0 ? ' active' : '')} title={title}
        onMouseEnter={() => !cols && api.columns(project.id).then(setCols).catch(() => {})}>
        {project.bell_enabled ? Icon.bell : Icon.bellOff}
        {project.bell_enabled && count > 0 && <span className="badge">{count > 99 ? '99+' : count}</span>}
      </span>
      <button className="bell-dots icon-btn" aria-label="Настройки колокольчика" onClick={openSettings}>{Icon.dots}</button>
      {open && (
        <Popover onClose={close} className="bell-pop">
          <div className="pop-title">Колокольчик</div>
          <label className="switch-row">
            <input type="checkbox" checked={project.bell_enabled} onChange={(e) => save({ bell_enabled: e.target.checked })} />
            <span>Показывать счётчик задач</span>
          </label>
          <div className="pop-sub">Считать задачи в статусах:</div>
          {cols === null ? <div className="muted">Загрузка…</div> : cols.length === 0 ? <div className="muted">В проекте нет колонок</div> : (
            <div className="pop-list">
              {cols.map((c) => (
                <label key={c.id} className={'check-row' + (project.bell_enabled ? '' : ' disabled')}>
                  <input type="checkbox" disabled={!project.bell_enabled}
                    checked={project.bell_column_ids.includes(c.id)} onChange={() => toggle(c.id)} />
                  <span className="dot" style={{ background: c.color }} />
                  <span className="grow">{c.name}</span>
                  <span className="muted">{counts[c.id] ?? 0}</span>
                </label>
              ))}
            </div>
          )}
          <button className="btn small full" onClick={close}>Готово</button>
        </Popover>
      )}
    </div>
  )
}

function ProjectModal({ project, onClose, onSaved }: {
  project: Project | null; onClose: () => void; onSaved: (openId?: string) => void
}) {
  const [name, setName] = useState(project?.name ?? '')
  const [busy, setBusy] = useState(false)
  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    const n = name.trim()
    if (!n) return
    setBusy(true)
    try {
      if (project) { await api.updateProject(project.id, { name: n }); onSaved() }
      else { const p = await api.createProject(n); toast('Проект создан'); onSaved(p.id) }
    } catch (err) { showError(err); setBusy(false) }
  }
  return (
    <Modal title={project ? 'Редактировать проект' : 'Новый проект'} onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn primary" disabled={!name.trim() || busy} onClick={() => submit()}>{project ? 'Сохранить' : 'Создать'}</button>
      </>}>
      <form onSubmit={submit}>
        <label className="field">
          <span>Название проекта</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Например, SMS Gate" maxLength={120} />
        </label>
        {!project && <p className="hint">Будут созданы колонки по умолчанию: К выполнению, В работе, На проверке, Готово. Их можно изменить внутри проекта.</p>}
      </form>
    </Modal>
  )
}
