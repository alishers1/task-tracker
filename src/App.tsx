import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isCloud, supabase } from './store'
import { ProjectsPage } from './ProjectsPage'
import { BoardPage } from './BoardPage'
import { Icon, Toaster } from './ui'

function useHashRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const h = () => setHash(location.hash)
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  const m = hash.match(/^#\/p\/([\w-]+)/)
  return { projectId: m?.[1] ?? null }
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(isCloud ? undefined : null)
  const { projectId } = useHashRoute()

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (isCloud && session === undefined) return <div className="center muted">Загрузка…</div>
  if (isCloud && !session) return <><Login /><Toaster /></>

  return (
    <div className="app">
      <header className="topbar">
        <a className="logo" href="#/">
          <span className="logo-mark">{Icon.columns}</span>
          <span>Task Tracker</span>
        </a>
        <span className="grow" />
        {!isCloud && <span className="demo-badge" title="Данные хранятся только в этом браузере. Подключите Supabase, чтобы работать с телефона и ноутбука.">Демо-режим</span>}
        {session && (
          <>
            <span className="user muted">{session.user.email}</span>
            <button className="icon-btn" title="Выйти" onClick={() => supabase!.auth.signOut()}>{Icon.logout}</button>
          </>
        )}
      </header>
      {projectId
        ? <BoardPage key={projectId} projectId={projectId} onBack={() => { location.hash = '#/' }} />
        : <ProjectsPage onOpen={(id) => { location.hash = '#/p/' + id }} />}
      <Toaster />
    </div>
  )
}

function Login() {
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
