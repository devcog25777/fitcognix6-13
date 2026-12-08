import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock, MapPin, Radio, User, Users, Video } from 'lucide-react'
import { useStore, update } from '../lib/store'
import { useT } from '../lib/i18n'
import { Bar, Modal, PageHead, toast } from '../components/ui'
import { TRAINER_BY_ID } from '../data/seed'
import type { ClassSession, ClassType } from '../lib/types'
import { addDays, fmtDate, iso, weekdayIdx } from '../lib/util'
import { MODE_LABEL } from '../lib/live'

const TYPES: ClassType[] = ['Yoga', 'Zumba', 'Dance', 'Karate', 'Kickboxing', 'CrossFit', 'HIIT', 'Cardio', 'PT']
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export default function Classes() {
  const t = useT()
  const classes = useStore((s) => s.classes)
  const membership = useStore((s) => s.membership)
  const [filter, setFilter] = useState<ClassType | 'All'>('All')
  const [open, setOpen] = useState<ClassSession | null>(null)
  const nav = useNavigate()
  const todayIdx = weekdayIdx()
  const monday = addDays(new Date(), -todayIdx)
  const mine = classes.filter((c) => c.booked.includes('me') || c.waitlist.includes('me'))

  const act = (c: ClassSession) => {
    const booked = c.booked.includes('me')
    const waiting = c.waitlist.includes('me')
    update((s) => {
      const x = s.classes.find((y) => y.id === c.id)!
      if (booked) {
        x.booked = x.booked.filter((m) => m !== 'me')
        const next = x.waitlist.shift()
        if (next) x.booked.push(next)
        if (c.type === 'PT') s.membership.ptLeft += 1
      } else if (waiting) {
        x.waitlist = x.waitlist.filter((m) => m !== 'me')
      } else if (x.booked.length < x.capacity) {
        x.booked.push('me')
        if (c.type === 'PT') s.membership.ptLeft -= 1
      } else {
        x.waitlist.push('me')
      }
    })
    toast(booked ? 'Booking cancelled' : waiting ? 'Left the waitlist' : c.booked.length < c.capacity ? `Booked · ${c.title}` : `Waitlisted · #${c.waitlist.length + 1}`)
    setOpen(null)
  }

  const live = open ? classes.find((c) => c.id === open.id)! : null

  return (
    <div>
      <PageHead eyebrow={`Week of ${fmtDate(iso(monday), { day: 'numeric', month: 'long' })}`} title="Classes">
        <span className="chip"><User /> PT sessions left: <b>{membership.ptLeft}</b></span>
      </PageHead>

      <div className="row wrap mb" style={{ gap: 6 }}>
        {(['All', ...TYPES] as const).map((x) => <button key={x} className={`chip ${filter === x ? 'on' : ''}`} onClick={() => setFilter(x)}>{x}</button>)}
      </div>

      <div className="cal">
        {DAYS.map((d, n) => {
          const list = classes.filter((c) => c.weekday === n && (filter === 'All' || c.type === filter)).sort((a, b) => a.time.localeCompare(b.time))
          return (
            <div key={d} className="cal-day">
              <h4 className={n === todayIdx ? 'today' : ''}><span>{d}</span><span className="faint">{addDays(monday, n).getDate()}</span></h4>
              {list.map((c) => {
                const left = c.capacity - c.booked.length
                const mineB = c.booked.includes('me')
                const mineW = c.waitlist.includes('me')
                return (
                  <div key={c.id} className={`class-slot ${mineB ? 'booked' : ''} ${left <= 0 && !mineB ? 'full' : ''}`} onClick={() => setOpen(c)} role="button" tabIndex={0}>
                    <div className="row between small"><b>{c.time}</b><span className="faint">{c.minutes}m</span></div>
                    <div style={{ fontWeight: 600, marginTop: 2 }}>{c.title}</div>
                    <div className="small faint">{TRAINER_BY_ID[c.trainerId].name.split(' ')[0]}</div>
                    {c.mode && c.mode !== 'studio' && <div style={{ marginTop: 4 }}><span className="tag live"><Radio size={11} /> {c.mode === 'online' ? 'Live' : 'Hybrid'}</span></div>}
                    <div className="row between small" style={{ marginTop: 6 }}>
                      {mineB ? <span className="tag volt">Booked</span> : mineW ? <span className="tag warn">Waitlist</span> : left <= 0 ? <span className="tag bad">{t('common.full')}</span> : <span className="faint">{c.type === 'PT' ? '1:1' : `${left} ${t('common.seatsLeft')}`}</span>}
                    </div>
                  </div>
                )
              })}
              {!list.length && <div className="faint small" style={{ padding: 8 }}>—</div>}
            </div>
          )
        })}
      </div>

      <div className="card mt">
        <div className="card-title mb">My bookings</div>
        {mine.length ? mine.map((c) => (
          <div key={c.id} className="list-item">
            <div className="num" style={{ fontSize: 22, width: 54 }}>{DAYS[c.weekday]}</div>
            <div className="grow"><div className="h3">{c.title} {c.mode && c.mode !== 'studio' && <span className="tag live"><Radio size={11} /> {MODE_LABEL[c.mode]}</span>}</div><div className="small faint">{c.time} · {TRAINER_BY_ID[c.trainerId].name} · {c.room}</div></div>
            {c.waitlist.includes('me') ? <span className="tag warn">Waitlist #{c.waitlist.indexOf('me') + 1}</span> : <span className="tag volt">Confirmed</span>}
            {c.mode && c.mode !== 'studio' && c.booked.includes('me') && <button className="btn sm primary" onClick={() => nav(`/live/${c.id}`)}><Video /> Join</button>}
            <button className="btn sm" onClick={() => act(c)}>{t('common.cancel')}</button>
          </div>
        )) : <div className="faint">No bookings this week.</div>}
      </div>

      <Modal open={!!live} onClose={() => setOpen(null)} title={live?.title ?? ''}>
        {live && (
          <div className="stack">
            <div className="row"><span className="tag">{live.type}</span>{live.mode && live.mode !== 'studio' && <span className="tag live"><Radio size={11} /> {MODE_LABEL[live.mode]}</span>}{live.type === 'PT' && <span className="tag volt">Uses 1 PT credit</span>}</div>
            <div className="row muted"><Clock size={16} /> {DAYS[live.weekday]}, {fmtDate(iso(addDays(monday, live.weekday)))} · {live.time} · {live.minutes} min</div>
            <div className="row muted"><User size={16} /> {TRAINER_BY_ID[live.trainerId].name} · {TRAINER_BY_ID[live.trainerId].speciality}</div>
            <div className="row muted"><MapPin size={16} /> {live.mode === 'online' ? 'Online — join from home' : `${live.room}, FitCognix Vidyanagar${live.mode === 'hybrid' ? ' · or join live online' : ''}`}</div>
            <div className="row muted"><Users size={16} /> {live.booked.length}/{live.capacity} booked{live.waitlist.length ? ` · ${live.waitlist.length} waiting` : ''}</div>
            <Bar value={live.booked.length} max={live.capacity} tone={live.booked.length >= live.capacity ? 'bad' : live.booked.length / live.capacity > 0.8 ? 'warn' : undefined} />
            {live.type === 'PT' && membership.ptLeft <= 0 && !live.booked.includes('me') ? (
              <div className="note warn">No PT credits left. Add a PT pack in Membership.</div>
            ) : (
              <button className={`btn lg block ${live.booked.includes('me') || live.waitlist.includes('me') ? '' : 'primary'}`} onClick={() => act(live)}>
                {live.booked.includes('me') ? t('common.cancelBooking') : live.waitlist.includes('me') ? 'Leave waitlist' : live.booked.length < live.capacity ? t('common.book') : t('common.joinWaitlist')}
              </button>
            )}
            {live.mode && live.mode !== 'studio' && live.booked.includes('me') && (
              <button className="btn block" onClick={() => nav(`/live/${live.id}`)}><Video /> Join live class</button>
            )}
            <p className="small faint">Free cancellation up to 2 hours before class. Waitlisted members are promoted automatically.</p>
          </div>
        )}
      </Modal>
    </div>
  )
}
