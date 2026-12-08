import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, closestCorners, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragOverEvent, type DragStartEvent, type UniqueIdentifier,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { api } from './api'
import type { Column, Field, Project, Task } from './types'
import { Icon, Popover, deadlineState, formatDeadline, formatValue, isEmpty, showError, toast, useRefreshOnFocus } from './ui'
import { TaskModal } from './TaskModal'
import { ColumnEditor, ColumnsSettings, DeleteColumnModal } from './ColumnsSettings'
import { FieldsSettings } from './FieldsSettings'
import { Dashboard } from './Dashboard'
import { htmlToText } from './RichText'

type Items = Record<string, string[]>

function group(columns: Column[], tasks: Task[]): Items {
  const items: Items = {}
  for (const c of columns) items[c.id] = []
  for (const t of [...tasks].sort((a, b) => a.position - b.position)) items[t.column_id]?.push(t.id)
  return items
}

export function BoardPage({ projectId, taskId, telegramReady, onBack }: {
  projectId: string; taskId: string | null; telegramReady: boolean; onBack: () => void
}) {
  const [project, setProject] = useState<Project | null | undefined>(undefined)
  const [loaded, setLoaded] = useState(false)
  const [columns, setColumns] = useState<Column[]>([])
  const [fields, setFields] = useState<Field[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [items, setItems] = useState<Items>({})
  const [activeId, setActiveId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState<
    | { kind: 'task'; task: Task | null; columnId: string }
    | { kind: 'columns' } | { kind: 'fields' } | { kind: 'deleteColumn'; column: Column } | null
  >(null)

  const load = useCallback(async () => {
    try {
      const [p, c, f, t] = await Promise.all([
        api.project(projectId), api.columns(projectId), api.fields(projectId), api.tasks(projectId)])
      setProject(p); setColumns(c); setFields(f); setTasks(t); setLoaded(true)
    } catch (e) { showError(e) }
  }, [projectId])
  useEffect(() => { load() }, [load])
  useRefreshOnFocus(useCallback(() => { if (!activeId && !modal) load() }, [activeId, modal, load]))

  useEffect(() => { if (!activeId) setItems(group(columns, tasks)) }, [columns, tasks, activeId])

  // Открытая задача хранится в адресе (#/p/<проект>/t/<задача>) — на неё ведёт ссылка из Telegram
  const projectHash = '#/p/' + projectId
  const openTask = (t: Task) => { location.hash = projectHash + '/t/' + t.id }
  useEffect(() => {
    if (!loaded) return
    if (taskId) {
      const t = tasks.find((x) => x.id === taskId)
      if (t) setModal((m) => (m?.kind === 'task' && m.task?.id === t.id ? m : { kind: 'task', task: t, columnId: t.column_id }))
      else { toast('Задача не найдена — возможно, её удалили', true); history.replaceState(null, '', projectHash) }
    } else {
      setModal((m) => (m?.kind === 'task' && m.task ? null : m))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId, loaded])
  const closeModal = () => {
    if (modal?.kind === 'task' && modal.task) location.hash = projectHash
    setModal(null)
  }

  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])
  const q = search.trim().toLowerCase()
  const matchesSearch = (t: Task) => !q || t.title.toLowerCase().includes(q) ||
    Object.values(t.field_values).some((v) => typeof v === 'string' && htmlToText(v).toLowerCase().includes(q))

  /* ---------- Drag & drop ---------- */
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  )
  const findContainer = (id: UniqueIdentifier) => {
    const s = String(id)
    if (s in items) return s
    return Object.keys(items).find((k) => items[k].includes(s))
  }
  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id))
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return
    const from = findContainer(active.id), to = findContainer(over.id)
    if (!from || !to || from === to) return
    setItems((prev) => {
      const a = String(active.id)
      const target = [...prev[to]]
      const overIdx = String(over.id) in prev ? target.length : target.indexOf(String(over.id))
      target.splice(overIdx < 0 ? target.length : overIdx, 0, a)
      return { ...prev, [from]: prev[from].filter((x) => x !== a), [to]: target }
    })
  }
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    let next = items
    const from = findContainer(active.id)
    if (over && from) {
      const to = findContainer(over.id)
      if (to === from) {
        const oldI = items[from].indexOf(String(active.id))
        const newI = String(over.id) in items ? items[from].length - 1 : items[from].indexOf(String(over.id))
        if (oldI !== newI && newI >= 0) next = { ...items, [from]: arrayMove(items[from], oldI, newI) }
      }
    }
    const changes: { id: string; column_id: string; position: number }[] = []
    const updated = tasks.map((t) => {
      for (const col of Object.keys(next)) {
        const idx = next[col].indexOf(t.id)
        if (idx >= 0) {
          if (t.column_id !== col || t.position !== idx) {
            changes.push({ id: t.id, column_id: col, position: idx })
            return { ...t, column_id: col, position: idx }
          }
          return t
        }
      }
      return t
    })
    setItems(next); setTasks(updated); setActiveId(null)
    if (changes.length) api.saveTaskOrder(changes).catch((e) => { showError(e); load() })
  }

  /* ---------- Колонки ---------- */
  const patchColumn = async (id: string, patch: Partial<Column>) => {
    setColumns((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)))
    try { await api.updateColumn(id, patch) } catch (e) { showError(e); load() }
  }
  const moveColumn = async (id: string, dir: -1 | 1) => {
    const i = columns.findIndex((c) => c.id === id), j = i + dir
    if (j < 0 || j >= columns.length) return
    const next = arrayMove(columns, i, j)
    setColumns(next.map((c, k) => ({ ...c, position: k })))
    try { await api.reorderColumns(next) } catch (e) { showError(e); load() }
  }
  const addColumn = async () => {
    try {
      const c = await api.createColumn(projectId, 'Новая колонка')
      setColumns((cs) => [...cs, c])
      setTimeout(() => document.getElementById('col-' + c.id)?.scrollIntoView({ behavior: 'smooth', inline: 'end' }), 50)
    } catch (e) { showError(e) }
  }

  if (project === undefined) return <div className="page muted pad">Загрузка…</div>
  if (project === null) return (
    <div className="page"><p>Проект не найден.</p><button className="btn" onClick={onBack}>К проектам</button></div>
  )

  const cardFields = fields.filter((f) => f.show_on_card)
  const activeTask = activeId ? taskById.get(activeId) : undefined

  return (
    <div className="board-page">
      <div className="board-head">
        <button className="icon-btn" onClick={onBack} aria-label="К проектам">{Icon.back}</button>
        <h1 className="board-title" title={project.name}>{project.name}</h1>
        <div className="search">
          {Icon.search}
          <input placeholder="Поиск задач" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="board-actions">
          <button className="btn" onClick={() => setModal({ kind: 'columns' })}>{Icon.columns}<span>Колонки</span></button>
          <button className="btn" onClick={() => setModal({ kind: 'fields' })}>{Icon.fields}<span>Поля<span className="hide-m"> карточек</span></span></button>
          <button className="btn primary" disabled={!columns.length}
            onClick={() => setModal({ kind: 'task', task: null, columnId: columns[0].id })}>{Icon.plus}<span>Задача</span></button>
        </div>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCorners}
        onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
        <div className="board-main">
        <div className="board">
          {columns.map((col, i) => (
            <BoardColumn key={col.id} column={col} ids={items[col.id] ?? []} taskById={taskById}
              isFirst={i === 0} isLast={i === columns.length - 1}
              cardFields={cardFields} dragDisabled={!!q} visible={matchesSearch}
              onAddTask={() => setModal({ kind: 'task', task: null, columnId: col.id })}
              onOpenTask={openTask}
              onPatch={(p) => patchColumn(col.id, p)} onMove={(d) => moveColumn(col.id, d)}
              onDelete={() => setModal({ kind: 'deleteColumn', column: col })} />
          ))}
          <button className="add-column" onClick={addColumn}>{Icon.plus}<span>Добавить колонку</span></button>
        </div>
        <Dashboard columns={columns} tasks={tasks} />
        </div>
        <DragOverlay>
          {activeTask && <TaskCard task={activeTask} cardFields={cardFields} done={columns.find((c) => c.id === activeTask.column_id)?.is_done} overlay />}
        </DragOverlay>
      </DndContext>

      {modal?.kind === 'task' && (
        <TaskModal key={modal.task?.id ?? 'new'} projectId={projectId} task={modal.task} columnId={modal.columnId}
          columns={columns} fields={fields} telegramReady={telegramReady}
          onFieldsChanged={setFields}
          onClose={closeModal}
          onSaved={(t, deleted) => {
            setTasks((ts) => deleted ? ts.filter((x) => x.id !== t.id)
              : ts.some((x) => x.id === t.id) ? ts.map((x) => (x.id === t.id ? t : x)) : [...ts, t])
            closeModal()
          }} />
      )}
      {modal?.kind === 'columns' && (
        <ColumnsSettings projectId={projectId} columns={columns} tasks={tasks}
          onChange={setColumns} onDelete={(c) => setModal({ kind: 'deleteColumn', column: c })}
          onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'fields' && (
        <FieldsSettings projectId={projectId} fields={fields} onChange={setFields} onClose={() => setModal(null)} />
      )}
      {modal?.kind === 'deleteColumn' && (
        <DeleteColumnModal column={modal.column} columns={columns}
          taskCount={tasks.filter((t) => t.column_id === modal.column.id).length}
          onClose={() => setModal(null)} onDone={() => { setModal(null); load() }} />
      )}
    </div>
  )
}

function BoardColumn({ column, ids, taskById, cardFields, dragDisabled, visible, isFirst, isLast,
  onAddTask, onOpenTask, onPatch, onMove, onDelete }: {
  column: Column; ids: string[]; taskById: Map<string, Task>; cardFields: Field[]
  dragDisabled: boolean; visible: (t: Task) => boolean; isFirst: boolean; isLast: boolean
  onAddTask: () => void; onOpenTask: (t: Task) => void
  onPatch: (p: Partial<Column>) => void; onMove: (d: -1 | 1) => void; onDelete: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id })
  const [menu, setMenu] = useState<DOMRect | null>(null)
  const close = useCallback(() => setMenu(null), [])
  const over = column.wip_limit != null && ids.length > column.wip_limit
  const shown = ids.map((id) => taskById.get(id)).filter((t): t is Task => !!t && visible(t))

  return (
    <section className={'column' + (isOver ? ' over' : '')} id={'col-' + column.id}>
      <div className="column-bar" style={{ background: column.color }} />
      <header className="column-head">
        <span className="column-name" title={column.name}>{column.name}</span>
        <span className={'column-count' + (over ? ' over-limit' : '')}
          title={column.wip_limit != null ? 'Лимит задач в колонке: ' + column.wip_limit : undefined}>
          {ids.length}{column.wip_limit != null && '/' + column.wip_limit}
        </span>
        <span className="grow" />
        <button className="icon-btn" onClick={onAddTask} aria-label="Добавить задачу">{Icon.plus}</button>
        <div className="rel">
          <button className="icon-btn" onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())} aria-label="Настройки колонки">{Icon.dots}</button>
          {menu && (
            <Popover onClose={close} className="column-pop" anchor={menu} width={300}>
              <div className="pop-title">Колонка</div>
              <ColumnEditor column={column} onPatch={onPatch} />
              <div className="row gap">
                <button className="btn small" disabled={isFirst} onClick={() => onMove(-1)}>{Icon.left}Левее</button>
                <button className="btn small" disabled={isLast} onClick={() => onMove(1)}>Правее{Icon.right}</button>
              </div>
              <button className="btn small danger full" onClick={() => { close(); onDelete() }}>{Icon.trash}Удалить колонку</button>
            </Popover>
          )}
        </div>
      </header>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="column-body" ref={setNodeRef}>
          {shown.map((t) => (
            <SortableTask key={t.id} task={t} cardFields={cardFields} done={column.is_done} disabled={dragDisabled} onOpen={() => onOpenTask(t)} />
          ))}
          {ids.length === 0 && <div className="column-empty">Перетащите задачу сюда</div>}
        </div>
      </SortableContext>
      <button className="column-add" onClick={onAddTask}>{Icon.plus}<span>Добавить задачу</span></button>
    </section>
  )
}

function SortableTask({ task, cardFields, done, disabled, onOpen }: { task: Task; cardFields: Field[]; done: boolean; disabled: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, disabled })
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? 'dragging' : ''} {...attributes} {...listeners}>
      <TaskCard task={task} cardFields={cardFields} done={done} onOpen={onOpen} />
    </div>
  )
}

function TaskCard({ task, cardFields, done, onOpen, overlay }: { task: Task; cardFields: Field[]; done?: boolean; onOpen?: () => void; overlay?: boolean }) {
  const dl = deadlineState(task.deadline, !!done)
  const chips = cardFields
    .map((f) => ({ f, v: task.field_values[f.id] }))
    .filter(({ v }) => !isEmpty(v))
  return (
    <div className={'card' + (overlay ? ' overlay' : '')} onClick={onOpen}>
      <div className={'card-title' + (done ? ' done' : '')}>{task.title}</div>
      {task.deadline && (
        <div className={'deadline-chip ' + dl} title={dl === 'overdue' ? 'Просрочено' : 'Дедлайн'}>
          {Icon.clock}{formatDeadline(task.deadline)}{dl === 'overdue' && ' · просрочено'}
        </div>
      )}
      {chips.length > 0 && (
        <div className="card-fields">
          {chips.map(({ f, v }) => (
            <span key={f.id} className={'chip' + (f.type === 'textarea' ? ' long' : '')} title={f.name}>
              {f.type !== 'checkbox' && f.type !== 'textarea' && <b>{f.name}: </b>}{formatValue(f, v)}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
