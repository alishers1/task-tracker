import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isCloud, supabase } from './store'
import { ProjectsPage } from './ProjectsPage'
import { BoardPage } from './BoardPage'
import { Icon, Toaster, useTheme } from './ui'
import { api } from './api'
import { TelegramSettings } from './TelegramSettings'

function useHashRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const h = () => setHash(location.hash)
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  const m = hash.match(/^#\/p\/([\w-]+)(?:\/t\/([\w-]+))?/)
  return { projectId: m?.[1] ?? null, taskId: m?.[2] ?? null }
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(isCloud ? undefined : null)
  const { projectId, taskId } = useHashRoute()
  const [theme, toggleTheme] = useTheme()
  const [tgOpen, setTgOpen] = useState(false)
  const [tgReady, setTgReady] = useState(true)
  const closeTg = useCallback(() => setTgOpen(false), [])

  const loggedIn = !isCloud || !!session
  useEffect(() => {
    if (!loggedIn) return
    api.telegram().then((t) => setTgReady(!!(t?.bot_token && t?.chat_id && t.enabled))).catch(() => {})
  }, [loggedIn])

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (isCloud && session === undefined) return <div className="center muted">Загрузка…</div>
  if (isCloud && !session) return <><Login theme={theme} toggleTheme={toggleTheme} /><Toaster /></>

  return (
    <div className="app">
      <header className="topbar">
        <a className="logo" href="#/">
          <span className="logo-mark">{Icon.columns}</span>
          <span>Task Tracker</span>
        </a>
        <span className="grow" />
        {!isCloud && <span className="demo-badge" title="Данные хранятся только в этом браузере. Подключите Supabase, чтобы работать с телефона и ноутбука.">Демо-режим</span>}
        <button className="icon-btn tg-btn" title="Уведомления в Telegram" onClick={() => setTgOpen(true)}>
          {Icon.send}{!tgReady && <span className="dot-alert" />}
        </button>
        <button className="icon-btn" title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'} onClick={toggleTheme}>
          {theme === 'dark' ? Icon.sun : Icon.moon}
        </button>
        {session && (
          <>
            <span className="user muted">{session.user.email}</span>
            <button className="icon-btn" title="Выйти" onClick={() => supabase!.auth.signOut()}>{Icon.logout}</button>
          </>
        )}
      </header>
      {projectId
        ? <BoardPage key={projectId} projectId={projectId} taskId={taskId} telegramReady={tgReady} onBack={() => { location.hash = '#/' }} />
        : <ProjectsPage onOpen={(id) => { location.hash = '#/p/' + id }} />}
      {tgOpen && <TelegramSettings onClose={closeTg} onSaved={(t) => setTgReady(!!(t.bot_token && t.chat_id && t.enabled))} />}
      <Toaster />
    </div>
  )
}

function Login({ theme, toggleTheme }: { theme: string; toggleTheme: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setError(error.message === 'Invalid login credentials' ? 'Неверный e-mail или пароль' : error.message)
    setBusy(false)
  }
  return (
    <div className="center">
      <button type="button" className="icon-btn theme-corner" onClick={toggleTheme} title="Сменить тему">
        {theme === 'dark' ? Icon.sun : Icon.moon}
      </button>
      <form className="login" onSubmit={submit}>
        <div className="logo big"><span className="logo-mark">{Icon.columns}</span><span>Task Tracker</span></div>
        <label className="field"><span>E-mail</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="field"><span>Пароль</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary full" disabled={busy}>Войти</button>
      </form>
    </div>
  )
}
