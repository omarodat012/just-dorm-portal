import { useEffect, useId, useRef, useState } from 'react'
import { Bell, CheckCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { languageOf } from '../i18n'
import { ammanMinute } from '../lib/maintenance'
import type { PortalNotification } from '../types/dorm'

interface Props {
  items: PortalNotification[]
  unread: number
  markRead: (id?: string) => Promise<void>
  openOrder: (id: string) => void
}

export function NotificationBell({ items, unread, markRead, openOrder }: Props) {
  const { t, i18n } = useTranslation()
  const lang = languageOf(i18n.language)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  useEffect(() => {
    if (!open) return
    function outside(event: Event) { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  async function mark(item?: PortalNotification) {
    if (busy) return
    setBusy(true)
    setError(false)
    try {
      if (!item?.isRead) await markRead(item?.id)
      if (item) { setOpen(false); openOrder(item.orderId) }
    } catch { setError(true) }
    finally { setBusy(false) }
  }
  return <div className="notification-control" ref={root}>
    <button ref={trigger} className="icon-btn notification-trigger" aria-expanded={open}
      aria-controls={open ? panelId : undefined} aria-label={unread ? t('unreadNotifications', { count: unread }) : t('notifications')}
      onClick={() => { setOpen(!open); setError(false) }}>
      <Bell size={19} />{unread > 0 && <span className="notification-count">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <section id={panelId} className="notification-pop" aria-label={t('notifications')}>
      <div className="panel-heading"><h2>{t('notifications')}</h2>
        {unread > 0 && <button className="text-btn" disabled={busy} onClick={() => void mark()}><CheckCheck size={16} />{t('markAllRead')}</button>}
      </div>
      {error && <p className="panel-message error" role="alert">{t('actionError')}</p>}
      {items.length ? <ul className="notification-list">{items.map(item => <li key={item.id}>
        <button disabled={busy} className="notification-item" data-unread={!item.isRead} onClick={() => void mark(item)}>
          <b>{item.title[lang]}</b><span>{item.body[lang]}</span><small dir="ltr">{ammanMinute(item.createdAt)}</small>
        </button>
      </li>)}</ul> : <p className="panel-message">{t('noNotifications')}</p>}
    </section>}
  </div>
}

