/**
 * Хранилище данных.
 * Если заданы VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY — данные хранятся в облаке (Supabase),
 * и они общие для телефона и ноутбука. Иначе — демо-режим: данные в localStorage этого браузера.
 */
import { createClient } from '@supabase/supabase-js'
import type { Column, Field, Project, Task, TelegramSettings } from './types'

type Rows = { projects: Project; board_columns: Column; task_fields: Field; tasks: Task; telegram_settings: TelegramSettings }
export type TableName = keyof Rows
type Eq<T extends TableName> = Partial<Record<keyof Rows[T], string>>

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const supabase = url && key ? createClient(url, key) : null
export const isCloud = supabase !== null

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 3) | 8).toString(16)
  })
}

interface Backend {
  select<T extends TableName>(t: T, eq?: Eq<T>, cols?: string): Promise<Rows[T][]>
  insert<T extends TableName>(t: T, rows: Rows[T][]): Promise<void>
  update<T extends TableName>(t: T, id: string, patch: Partial<Rows[T]>): Promise<void>
  remove<T extends TableName>(t: T, eq: Eq<T>): Promise<void>
  upsert<T extends TableName>(t: T, row: Rows[T]): Promise<void>
}

/* ---------- Демо-режим: localStorage ---------- */
type AnyRow = Record<string, unknown> & { id: string }
const LS_KEY = 'task-tracker-db-v1'
function loadLocal(): Record<TableName, AnyRow[]> {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* ignore */ }
  return { projects: [], board_columns: [], task_fields: [], tasks: [], telegram_settings: [] }
}
const mem = loadLocal()
mem.telegram_settings ??= []
const persist = () => localStorage.setItem(LS_KEY, JSON.stringify(mem))
const matches = (row: AnyRow, eq?: Record<string, unknown>) =>
  Object.entries(eq ?? {}).every(([k, v]) => row[k] === v)

const local: Backend = {
  async select(t, eq) {
    return mem[t].filter((r) => matches(r, eq)).map((r) => structuredClone(r)) as never
  },
  async insert(t, rows) {
    mem[t].push(...(structuredClone(rows) as unknown as AnyRow[]))
    persist()
  },
  async update(t, id, patch) {
    const r = mem[t].find((x) => x.id === id)
    if (r) Object.assign(r, structuredClone(patch))
    persist()
  },
  async remove(t, eq) {
    mem[t] = mem[t].filter((r) => !matches(r, eq))
    persist()
  },
  async upsert(t, row) {
    const r = row as unknown as AnyRow
    const i = mem[t].findIndex((x) => x.id === r.id)
    if (i >= 0) mem[t][i] = structuredClone(r)
    else mem[t].push(structuredClone(r))
    persist()
  },
}

/* ---------- Облако: Supabase ---------- */
const cloud: Backend = {
  async select(t, eq, cols = '*') {
    let q = supabase!.from(t).select(cols)
    for (const [k, v] of Object.entries(eq ?? {})) q = q.eq(k, v as string)
    const { data, error } = await q
    if (error) throw error
    return data as never
  },
  async insert(t, rows) {
    if (!rows.length) return
    const { error } = await supabase!.from(t).insert(rows as never)
    if (error) throw error
  },
  async update(t, id, patch) {
    const { error } = await supabase!.from(t).update(patch as never).eq('id', id)
    if (error) throw error
  },
  async remove(t, eq) {
    let q = supabase!.from(t).delete()
    for (const [k, v] of Object.entries(eq)) q = q.eq(k, v as string)
    const { error } = await q
    if (error) throw error
  },
  async upsert(t, row) {
    const { error } = await supabase!.from(t).upsert(row as never)
    if (error) throw error
  },
}

export const db: Backend = isCloud ? cloud : local
