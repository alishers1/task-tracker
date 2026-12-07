import { useEffect, useState } from 'react'
import { api, telegramApi } from './api'
import { isCloud } from './store'
import type { TelegramSettings as TS } from './types'
import { Icon, Modal, showError, toast } from './ui'

const siteUrl = () => location.origin + location.pathname

export function TelegramSettings({ onClose, onSaved }: { onClose: () => void; onSaved: (s: TS) => void }) {
  const [s, setS] = useState<TS | null>(null)
  const [botName, setBotName] = useState('')
  const [chats, setChats] = useState<{ id: string; name: string }[] | null>(null)
  const [busy, setBusy] = useState('')

  useEffect(() => {
    api.telegram()
      .then((x) => setS(x ?? { id: 'main', bot_token: '', chat_id: '', enabled: true, site_url: siteUrl(), timezone: 'UTC' }))
      .catch((e) => { showError(e); onClose() })
  }, [onClose])

  if (!s) return <Modal title="Уведомления в Telegram" onClose={onClose}><div className="muted">Загрузка…</div></Modal>
  const set = (patch: Partial<TS>) => setS({ ...s, ...patch })
  const token = (s.bot_token ?? '').trim()

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    try { await fn() } catch (e) { showError(e) }
    setBusy('')
  }
  const checkBot = () => run('bot', async () => {
    const me = await telegramApi.me(token)
    setBotName('@' + me.username)
    toast('Бот найден: @' + me.username)
  })
  const findChats = () => run('chats', async () => {
    const list = await telegramApi.chats(token)
    setChats(list)
    if (list.length === 1) set({ chat_id: list[0].id })
    if (!list.length) toast('Сообщений боту пока нет. Напишите ему /start и нажмите ещё раз', true)
  })
  const test = () => run('test', async () => {
    await telegramApi.send(token, String(s.chat_id).trim(),
      '✅ <b>Task Tracker</b>\nУведомления о дедлайнах будут приходить сюда.')
    toast('Тестовое сообщение отправлено')
  })
  const save = () => run('save', async () => {
    const next: TS = {
      ...s, bot_token: token || null, chat_id: (s.chat_id ?? '').trim() || null,
      site_url: siteUrl(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    }
    await api.saveTelegram(next)
    onSaved(next)
    toast('Настройки Telegram сохранены')
    onClose()
  })

  return (
    <Modal title="Уведомления в Telegram" onClose={onClose} wide
      footer={<>
        <button className="btn" onClick={onClose}>Отмена</button>
        <button className="btn primary" disabled={!!busy} onClick={save}>Сохранить</button>
      </>}>
      {!isCloud && <p className="hint warn top">Демо-режим: настройки сохранятся, но сообщения отправляет база Supabase — без неё напоминания не придут.</p>}

      <ol className="steps">
        <li>
          <b>Создайте бота.</b> Откройте в Telegram <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">@BotFather</a>,
          отправьте <code>/newbot</code>, придумайте имя — он пришлёт токен вида <code>123456:ABC-DEF…</code>.
          <div className="row gap step-input">
            <input type="password" autoComplete="off" placeholder="Токен бота" value={s.bot_token ?? ''}
              onChange={(e) => { set({ bot_token: e.target.value }); setBotName('') }} />
            <button className="btn" disabled={!token || !!busy} onClick={checkBot}>Проверить</button>
          </div>
          {botName && <div className="ok-text">Бот {botName} найден</div>}
        </li>
        <li>
          <b>Напишите боту.</b> Откройте своего бота{botName && <> (<a href={'https://t.me/' + botName.slice(1)} target="_blank" rel="noreferrer">{botName}</a>)</>} и
          отправьте ему <code>/start</code>. Чтобы уведомления приходили в группу — добавьте бота в группу и напишите там любое сообщение.
        </li>
        <li>
          <b>Выберите чат.</b>
          <div className="row gap step-input">
            <input placeholder="chat_id" value={s.chat_id ?? ''} onChange={(e) => set({ chat_id: e.target.value })} />
            <button className="btn" disabled={!token || !!busy} onClick={findChats}>Найти</button>
          </div>
          {chats && chats.length > 1 && (
            <div className="chat-list">
              {chats.map((c) => (
                <label key={c.id} className="check-row">
                  <input type="radio" name="chat" checked={s.chat_id === c.id} onChange={() => set({ chat_id: c.id })} />
                  <span className="grow">{c.name}</span><span className="muted small">{c.id}</span>
                </label>
              ))}
            </div>
          )}
        </li>
        <li>
          <b>Проверьте.</b>
          <div className="row gap step-input">
            <button className="btn" disabled={!token || !s.chat_id || !!busy} onClick={test}>{Icon.send}<span>Отправить тестовое сообщение</span></button>
          </div>
        </li>
      </ol>

      <label className="switch-row">
        <input type="checkbox" checked={s.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        <span>Отправлять напоминания о дедлайнах</span>
      </label>
      <p className="hint">
        Напоминания проверяются каждые 5 минут. Время в сообщениях — по часовому поясу этого устройства
        ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Для задач в финальном статусе (например, «Готово») напоминания не отправляются.
      </p>
    </Modal>
  )
}
