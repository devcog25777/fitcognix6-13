import { useMemo, useState } from 'react'
import { BellRing, CalendarClock, Check, History, Megaphone, MessageCircle, Send, Smartphone, X } from 'lucide-react'
import { update, useStore } from '../lib/store'
import { PageHead, Switch, toast } from '../components/ui'
import { useScope } from '../lib/scope'
import { useT, type TKey } from '../lib/i18n'
import { audienceFor, dispatch } from '../lib/notify'
import { simulateDelivery } from '../lib/community'
import { fmtNum, uid } from '../lib/util'
import type { Broadcast, NotifyChannel, Segment } from '../lib/types'

const SEGMENTS: Segment[] = ['all', 'branch', 'expiring7', 'inactive14', 'classBookers']
const CHANNELS: { id: NotifyChannel; label: string; icon: typeof Smartphone; note: string }[] = [
  { id: 'push', label: 'Push (FCM)', icon: Smartphone, note: 'Phone app, members with notifications on' },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, note: 'Opted-in members, approved template' },
  { id: 'inapp', label: 'In-app inbox', icon: BellRing, note: 'Everyone in the audience' },
]
const TEMPLATES = [
  { title: 'Renew early, save 15 %', body: 'Your membership ends this week. Use NEWYEAR15 at checkout for 15 % off the quarterly plan.', segment: 'expiring7' as Segment, promo: true },
  { title: 'We miss you!', body: 'It has been a while. Book any class this week and your first PT check-in is on us.', segment: 'inactive14' as Segment, promo: true },
  { title: 'Class timetable update', body: 'From Monday the 7 pm Zumba moves to Studio B (first floor). Same time, more space.', segment: 'classBookers' as Segment, promo: false },
]
const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

export default function Notify() {
  const t = useT()
  const scope = useScope()
  const state = useStore((s) => s)
  const history = state.broadcasts ?? []
  const defaultBranch = scope.owner ? (scope.branchId === 'all' ? 'all' : scope.branchId) : scope.branches[0]?.id ?? 'all'
  const [f, setF] = useState({ title: '', body: '', segment: 'all' as Segment, branchId: defaultBranch, channels: ['push', 'inapp'] as NotifyChannel[], promo: false, later: false, at: toLocalInput(new Date(Date.now() + 3600_000)) })
  const branch = f.segment === 'branch' && f.branchId === 'all' ? scope.branches[0]?.id ?? 'all' : f.branchId
  const audience = useMemo(() => audienceFor(state, { segment: f.segment, branchId: branch }), [state, f.segment, branch])
  const est = simulateDelivery(audience.length, f.channels, 'preview')
  const list = (scope.owner ? history : history.filter((b) => scope.inScope(b.branchId))).slice().sort((a, b) => (b.sentAt ?? b.scheduledFor ?? b.createdAt).localeCompare(a.sentAt ?? a.scheduledFor ?? a.createdAt))
  const when = f.later ? new Date(f.at) : null
  const ok = f.title.trim().length >= 2 && f.body.trim().length >= 2 && f.channels.length > 0 && audience.length > 0 && (!when || when.getTime() > Date.now())

  const send = () => {
    const b: Broadcast = {
      id: uid('bc'), title: f.title.trim(), body: f.body.trim(), segment: f.segment, branchId: branch, channels: f.channels, promo: f.promo,
      createdAt: new Date().toISOString(), createdBy: scope.actor, status: 'scheduled', scheduledFor: when?.toISOString(), audience: audience.length,
    }
    update((s) => {
      if (!when) dispatch(s, b)
      ;(s.broadcasts ??= []).unshift(b)
    })
    toast(when ? `Scheduled for ${when.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : `Sent to ${fmtNum(audience.length)} members`)
    setF({ ...f, title: '', body: '', later: false })
  }
  const toggle = (c: NotifyChannel) => setF({ ...f, channels: f.channels.includes(c) ? f.channels.filter((x) => x !== c) : [...f.channels, c] })
  const bName = (id: string) => (id === 'all' ? 'All branches' : scope.all.find((b) => b.id === id)?.name ?? id)

  const sent = list.filter((b) => b.status === 'sent')
  const reach30 = sent.filter((b) => Date.now() - new Date(b.sentAt!).getTime() < 30 * 86400000)
  const delivered30 = reach30.reduce((a, b) => a + Math.max(...Object.values(b.delivered ?? {}), 0), 0)
  const opened30 = reach30.reduce((a, b) => a + (b.opened ?? 0), 0)

  return (
    <div>
      <PageHead eyebrow={scope.manager ? `Branch manager · ${scope.branches[0]?.name}` : 'Owner · all branches'} title={t('nav.notify')} />
      <div className="grid g4 mb">
        <div className="card kpi"><span className="eyebrow">Broadcasts · 30 days</span><span className="v">{reach30.length}</span><span className="d muted">{list.filter((b) => b.status === 'scheduled').length} scheduled</span></div>
        <div className="card kpi"><span className="eyebrow">Delivered · 30 days</span><span className="v">{fmtNum(delivered30)}</span><span className="d muted">best channel per broadcast</span></div>
        <div className="card kpi"><span className="eyebrow">Opened</span><span className="v">{delivered30 ? Math.round((opened30 / delivered30) * 100) : 0}%</span><span className="d muted">{fmtNum(opened30)} opens</span></div>
        <div className="card kpi"><span className="eyebrow">Channels</span><span className="v" style={{ fontSize: 22 }}>FCM · WhatsApp · In-app</span><span className="d muted">Demo: delivery is simulated</span></div>
      </div>

      <div className="grid g12">
        <div className="card span-7">
          <div className="card-head"><div className="card-title"><Megaphone /> {t('ntf.compose')}</div>
            <select className="select" style={{ width: 'auto', height: 30 }} value="" onChange={(e) => { const x = TEMPLATES[+e.target.value]; if (x) setF({ ...f, ...x }) }} aria-label="Start from a template">
              <option value="">Start from a template…</option>
              {TEMPLATES.map((x, i) => <option key={i} value={i}>{x.title}</option>)}
            </select>
          </div>
          <div className="grid g2">
            <label className="field" style={{ gridColumn: '1 / -1' }}><span className="label">Title</span><input className="input" maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Sunday run club is on" /></label>
            <label className="field" style={{ gridColumn: '1 / -1' }}><span className="label">Message · {f.body.length}/500</span><textarea className="textarea" rows={3} maxLength={500} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="See you at Unkal Lake, 6:00 am." /></label>
            <label className="field"><span className="label">{t('ntf.segment')}</span>
              <select className="select" value={f.segment} onChange={(e) => setF({ ...f, segment: e.target.value as Segment })}>
                {SEGMENTS.map((s) => <option key={s} value={s}>{t(`ntf.seg.${s}` as TKey)}</option>)}
              </select>
            </label>
            <label className="field"><span className="label">Branch</span>
              <select className="select" value={branch} disabled={scope.manager} onChange={(e) => setF({ ...f, branchId: e.target.value })}>
                {scope.owner && f.segment !== 'branch' && <option value="all">All branches</option>}
                {scope.branches.map((b) => <option key={b.id} value={b.id}>{b.name}, {b.city}</option>)}
              </select>
            </label>
          </div>
          <div className="label mt">{t('ntf.channels')}</div>
          <div className="grid g3" style={{ gap: 8 }}>
            {CHANNELS.map((c) => (
              <div key={c.id} className={`channel-opt ${f.channels.includes(c.id) ? 'on' : ''}`} role="checkbox" aria-checked={f.channels.includes(c.id)} tabIndex={0} onClick={() => toggle(c.id)} onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), toggle(c.id))}>
                <c.icon size={18} />
                <span className="grow"><b style={{ fontSize: 13 }}>{c.label}</b><span className="small faint" style={{ display: 'block' }}>{c.note}</span></span>
                {f.channels.includes(c.id) && <Check size={16} />}
              </div>
            ))}
          </div>
          <div className="row between mt"><span>Promotional <span className="small faint">· only members who allowed offers</span></span><Switch on={f.promo} onChange={(v) => setF({ ...f, promo: v })} label="Promotional" /></div>
          <div className="row between mt-s wrap"><span><CalendarClock size={15} style={{ verticalAlign: -2 }} /> {t('ntf.schedule')}</span>
            <div className="row">
              <Switch on={f.later} onChange={(v) => setF({ ...f, later: v })} label="Schedule for later" />
              {f.later && <input className="input" type="datetime-local" style={{ width: 210 }} value={f.at} min={toLocalInput(new Date())} onChange={(e) => setF({ ...f, at: e.target.value })} />}
            </div>
          </div>
          <div className="note mt"><Send /><div><b>{fmtNum(audience.length)}</b> members · estimated {f.channels.map((c) => `${CHANNELS.find((x) => x.id === c)!.label.split(' ')[0]} ${fmtNum(est.delivered[c] ?? 0)}`).join(' · ') || 'pick a channel'}</div></div>
          <button className="btn primary block mt" disabled={!ok} onClick={send}>{f.later ? <><CalendarClock /> {t('ntf.schedule')}</> : <><Send /> {t('ntf.sendNow')}</>}</button>
          {f.later && when && when.getTime() <= Date.now() && <div className="small mt-s" style={{ color: 'var(--danger)' }}>Pick a time in the future.</div>}
        </div>

        <div className="card span-5">
          <div className="card-title mb">Segments right now</div>
          {SEGMENTS.filter((s) => s !== 'branch').map((s) => {
            const n = audienceFor(state, { segment: s, branchId: scope.owner ? (scope.branchId === 'all' ? 'all' : scope.branchId) : scope.branches[0]?.id ?? 'all' }).length
            return <div key={s} className="list-item"><span className="grow">{t(`ntf.seg.${s}` as TKey)}</span><span className="num" style={{ fontSize: 22 }}>{fmtNum(n)}</span><button className="btn ghost sm" onClick={() => setF({ ...f, segment: s })}>Use</button></div>
          })}
          <p className="small faint mt-s">Server: <code>POST /api/notifications/broadcasts</code> sends through the channels switched on in <code>NOTIFY_CHANNELS</code> (FCM HTTP v1, WhatsApp Cloud API templates, in-app). WhatsApp goes only to members with a recorded opt-in.</p>
        </div>

        <div className="card flush span-12">
          <div className="card-head" style={{ padding: '16px 18px 0' }}><div className="card-title"><History /> {t('ntf.history')}</div></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Broadcast</th><th>{t('ntf.segment')}</th><th>Channels</th><th>When</th><th className="r">Audience</th><th className="r">{t('ntf.delivered')}</th><th className="r">Opened</th><th /></tr></thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.id}>
                    <td style={{ minWidth: 220 }}><b style={{ fontWeight: 600 }}>{b.title}</b>{b.promo && <span className="tag warn" style={{ marginLeft: 6 }}>Promo</span>}<div className="small faint" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.body}</div></td>
                    <td className="muted">{t(`ntf.seg.${b.segment}` as TKey)}<div className="small faint">{bName(b.branchId)}</div></td>
                    <td className="muted small">{b.channels.map((c) => CHANNELS.find((x) => x.id === c)?.label.split(' ')[0]).join(', ')}</td>
                    <td>{b.status === 'scheduled' ? <span className="tag volt"><CalendarClock size={12} /> {new Date(b.scheduledFor!).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span> : b.status === 'cancelled' ? <span className="tag">Cancelled</span> : <span className="muted">{new Date(b.sentAt!).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>}</td>
                    <td className="r">{b.status === 'sent' ? fmtNum(b.audience) : '—'}</td>
                    <td className="r small">{b.status === 'sent' ? b.channels.map((c) => `${CHANNELS.find((x) => x.id === c)?.label.split(' ')[0]} ${fmtNum(b.delivered?.[c] ?? 0)}`).join(' · ') : '—'}</td>
                    <td className="r">{b.status === 'sent' ? fmtNum(b.opened ?? 0) : '—'}</td>
                    <td className="r">{b.status === 'scheduled' && <button className="btn ghost sm" onClick={() => update((s) => { const x = s.broadcasts!.find((y) => y.id === b.id)!; x.status = 'cancelled' })}><X /> Cancel</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
