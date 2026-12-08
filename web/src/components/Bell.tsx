import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell as BellIcon, CalendarDays, CreditCard, Megaphone, MessageSquareText, Salad, Trophy, Users } from 'lucide-react'
import { update, useStore } from '../lib/store'
import { useT } from '../lib/i18n'
import { unreadFor } from '../lib/community'
import { runDueBroadcasts } from '../lib/notify'
import { fmtDate } from '../lib/util'
import type { InboxItem, InboxKind } from '../lib/types'

const KIND_ICON: Record<InboxKind, typeof BellIcon> = { broadcast: Megaphone, message: MessageSquareText, class: CalendarDays, renewal: CreditCard, challenge: Trophy, plan: Salad, event: Users }

export function InboxRow({ n, onOpen }: { n: InboxItem; onOpen: (n: InboxItem) => void }) {
  const Icon = KIND_ICON[n.kind] ?? BellIcon
  const d = new Date(n.ts)
  const when = d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : fmtDate(n.ts)
  return (
    <button className={`inbox-item ${n.read ? '' : 'unread'}`} onClick={() => onOpen(n)}>
      <span className="ic"><Icon /></span>
      <span className="grow">
        <span className="row between" style={{ gap: 8 }}><b style={{ fontWeight: 600 }}>{n.title}</b><span className="small faint" style={{ whiteSpace: 'nowrap' }}>{when}</span></span>
        <span className="small muted" style={{ display: 'block' }}>{n.body}</span>
      </span>
    </button>
  )
}

export const openInbox = (n: InboxItem, go: (to: string) => void) => {
  update((s) => { const x = s.inbox?.find((y) => y.id === n.id); if (x) x.read = true })
  if (n.link) go(n.link)
}

/** Top-bar bell. Members: notification inbox with unread badge. Trainers / dietitians: unread member messages. */
export function Bell() {
  const t = useT()
  const nav = useNavigate()
  const role = useStore((s) => s.role)
  const inbox = useStore((s) => s.inbox ?? [])
  const threads = useStore((s) => s.threads ?? [])
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const staffId = role === 'dietitian' ? 'd-shweta' : 't-kiran'

  useEffect(() => {
    runDueBroadcasts()
    const id = window.setInterval(() => runDueBroadcasts(), 30_000)
    return () => window.clearInterval(id)
  }, [])
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', h)
    window.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); window.removeEventListener('keydown', k) }
  }, [open])

  if (role === 'manager' || role === 'admin') return null
  if (role === 'trainer' || role === 'dietitian') {
    const n = threads.filter((x) => x.staffId === staffId).reduce((a, x) => a + unreadFor(x.messages, 'staff'), 0)
    return (
      <button className="btn ghost icon bell" aria-label={`${t('nav.messages')}: ${n} ${t('msg.unread')}`} onClick={() => nav(role === 'dietitian' ? '/dietitian' : '/trainer')}>
        <MessageSquareText />{n > 0 && <span className="dotc">{n}</span>}
      </button>
    )
  }

  const unread = inbox.filter((n) => !n.read).length
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button className="btn ghost icon bell" aria-label={`${t('inbox.title')}: ${unread} ${t('msg.unread')}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <BellIcon />{unread > 0 && <span className="dotc">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label={t('inbox.title')}>
          <div className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
            <b>{t('inbox.title')}</b>
            <button className="btn ghost sm" disabled={!unread} onClick={() => update((s) => { s.inbox?.forEach((n) => { n.read = true }) })}>{t('inbox.markAll')}</button>
          </div>
          {inbox.length ? inbox.slice(0, 8).map((n) => <InboxRow key={n.id} n={n} onOpen={(x) => { setOpen(false); openInbox(x, nav) }} />) : <div className="empty">{t('inbox.empty')}</div>}
          <button className="btn ghost sm block mt-s" onClick={() => { setOpen(false); nav('/notifications') }}>See all</button>
        </div>
      )}
    </div>
  )
}
