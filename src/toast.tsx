import { useEffect, useState } from 'react'

/* ---------- Уведомления ---------- */
type ToastMsg = { id: number; text: string; error?: boolean }
let pushToast: (m: ToastMsg) => void = () => {}
export function toast(text: string, error = false) { pushToast({ id: Date.now() + Math.random(), text, error }) }
export function showError(e: unknown) {
  console.error(e)
  const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)
  toast('Ошибка: ' + msg, true)
}
export function Toaster() {
  const [items, setItems] = useState<ToastMsg[]>([])
  useEffect(() => {
    pushToast = (m) => {
      setItems((x) => [...x, m])
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== m.id)), 4000)
    }
  }, [])
  return <div className="toasts">{items.map((t) => <div key={t.id} className={'toast' + (t.error ? ' error' : '')}>{t.text}</div>)}</div>
}

