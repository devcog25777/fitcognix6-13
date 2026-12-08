import { useEffect, useMemo, useRef, useState } from 'react'
import { MessageSquareText, Send, ShieldAlert } from 'lucide-react'
import { update, useStore } from '../lib/store'
import { markRead, unreadFor } from '../lib/community'
import { detectRedFlags, FLAG_LABEL, type RedFlag } from '../ai/safety'
import { pushInbox } from '../lib/notify'
import { useT } from '../lib/i18n'
import { TRAINER_BY_ID } from '../data/seed'
import { DIETITIAN_BY_ID } from '../data/community'
import { fmtDate, initials, uid } from '../lib/util'
import type { Thread } from '../lib/types'

export const staffName = (id: string) => TRAINER_BY_ID[id]?.name ?? DIETITIAN_BY_ID[id]?.name ?? id
export const staffTitle = (id: string) => (TRAINER_BY_ID[id] ? `Trainer · ${TRAINER_BY_ID[id].speciality}` : DIETITIAN_BY_ID[id] ? 'Dietitian' : '')
export const threadId = (memberId: string, staffId: string) => `th-${memberId}-${staffId.replace(/^[a-z]-/, '')}`

/** Makes sure a member–staff thread exists (one per pair). */
export function ensureThread(memberId: string, staffId: string) {
  update((s) => {
    s.threads ??= []
    if (!s.threads.some((t) => t.memberId === memberId && t.staffId === staffId)) s.threads.push({ id: threadId(memberId, staffId), memberId, staffId, messages: [] })
  })
}

const timeOf = (ts: string) => {
  const d = new Date(ts)
  const sameDay = d.toDateString() === new Date().toDateString()
  return sameDay ? d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : `${fmtDate(ts)} · ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`
}

/** A conversation as seen by one side. Opening it marks the other side's messages read. */
export function ThreadView({ thread, side, title, subtitle }: { thread: Thread; side: 'member' | 'staff'; title: string; subtitle?: string }) {
  const t = useT()
  const [text, setText] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const unread = unreadFor(thread.messages, side)
  useEffect(() => {
    if (unread) update((s) => { const x = s.threads!.find((y) => y.id === thread.id); if (x) x.messages = markRead(x.messages, side) })
  }, [thread.id, unread, side])
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) }, [thread.id, thread.messages.length])

  const send = () => {
    const body = text.trim()
    if (!body) return
    const flags = side === 'member' ? detectRedFlags(body) : []
    update((s) => {
      const x = s.threads!.find((y) => y.id === thread.id)!
      x.messages.push({ id: uid('tm'), from: side, text: body.slice(0, 2000), ts: new Date().toISOString(), read: false, flags: flags.length ? flags : undefined })
      if (side === 'staff' && x.memberId === 'me') pushInbox(s, { kind: 'message', title: `${staffName(x.staffId)} sent a message`, body: body.slice(0, 120), link: '/messages' })
    })
    setText('')
  }

  return (
    <div className="thread">
      <div className="row" style={{ paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
        <span className="avatar">{initials(title)}</span>
        <div className="grow"><b>{title}</b>{subtitle && <div className="small faint">{subtitle}</div>}</div>
      </div>
      <div className="chat-log" ref={log} style={{ paddingTop: 12 }}>
        {thread.messages.length === 0 && <div className="empty">{t('msg.empty')}</div>}
        {thread.messages.map((m) => (
          <div key={m.id} className={`msg ${m.from === side ? 'user' : 'bot'}`}>
            {m.text}
            {side === 'staff' && m.flags?.length ? (
              <div className="row wrap mt-s" style={{ gap: 4 }}><ShieldAlert size={14} style={{ color: 'var(--danger)' }} />{(m.flags as RedFlag[]).map((f) => <span key={f} className="tag bad">{FLAG_LABEL[f]}</span>)}</div>
            ) : null}
            <div className="msg-meta">{timeOf(m.ts)}{m.from === side && <span>{m.read ? '· Seen' : '· Sent'}</span>}</div>
          </div>
        ))}
      </div>
      {side === 'member' && <div className="small faint" style={{ paddingBottom: 6 }}>Coaching chat — not for emergencies. For chest pain, fainting or injury, stop and see a doctor.</div>}
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send() }}>
        <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('msg.placeholder')} aria-label={t('msg.placeholder')} maxLength={2000} />
        <button className="btn primary" type="submit" disabled={!text.trim()} aria-label={t('msg.send')}><Send /></button>
      </form>
    </div>
  )
}

/** Trainer / dietitian side: their member threads with unread counts, and the open conversation. */
export function StaffInbox({ staffId }: { staffId: string }) {
  const t = useT()
  const threads = useStore((s) => s.threads ?? [])
  const roster = useStore((s) => s.roster)
  const profile = useStore((s) => s.profile)
  const mine = useMemo(() => threads.filter((x) => x.staffId === staffId).sort((a, b) => (b.messages[b.messages.length - 1]?.ts ?? '').localeCompare(a.messages[a.messages.length - 1]?.ts ?? '')), [threads, staffId])
  const [open, setOpen] = useState<string | null>(null)
  const current = mine.find((x) => x.id === open) ?? mine[0]
  const nameOf = (id: string) => (id === 'me' ? profile.name : roster.find((m) => m.id === id)?.name ?? id)
  const total = mine.reduce((a, x) => a + unreadFor(x.messages, 'staff'), 0)

  return (
    <div className="card span-12">
      <div className="card-head"><div className="card-title"><MessageSquareText /> {t('nav.messages')}</div>{total > 0 && <span className="tag warn">{total} {t('msg.unread')}</span>}</div>
      {mine.length ? (
        <div className="grid g12">
          <div className="span-4 thread-list">
            {mine.map((x) => {
              const n = unreadFor(x.messages, 'staff')
              const last = x.messages[x.messages.length - 1]
              return (
                <button key={x.id} className={`thread-row ${current?.id === x.id ? 'on' : ''}`} onClick={() => setOpen(x.id)}>
                  <span className="avatar">{initials(nameOf(x.memberId))}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <b style={{ fontWeight: n ? 700 : 600 }}>{nameOf(x.memberId)}</b>
                    <span className="small faint" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{last ? `${last.from === 'staff' ? 'You: ' : ''}${last.text}` : 'No messages'}</span>
                  </span>
                  {n > 0 && <span className="count-badge">{n}</span>}
                </button>
              )
            })}
          </div>
          <div className="span-8">{current && <ThreadView thread={current} side="staff" title={nameOf(current.memberId)} subtitle={current.memberId === 'me' ? `${profile.memberCode}` : roster.find((m) => m.id === current.memberId)?.phone} />}</div>
        </div>
      ) : <div className="empty">No conversations yet.</div>}
    </div>
  )
}
