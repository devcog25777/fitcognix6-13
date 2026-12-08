import { useMemo, useState } from 'react'
import {
  Award, CalendarCheck, CalendarPlus, Check, Droplet, Dumbbell, Flame, Footprints, Heart, Leaf, MapPin, Medal, Moon, Mountain, PartyPopper, Plus, Bike, Quote, ShieldCheck, Sun, Sunrise, Target, Trophy, Users, Waves,
} from 'lucide-react'
import { useStore, update, usePhotos } from '../lib/store'
import { Bar, Modal, PageHead, Seg, toast } from '../components/ui'
import { ShareButton } from '../components/Share'
import { streak } from '../lib/derived'
import { BRANCHES, TRAINERS, TRAINER_BY_ID } from '../data/seed'
import { CHALLENGE_TEMPLATES, TEMPLATE_BY_ID, challengeField, storyArt, type ChallengeTemplate } from '../data/community'
import { canCheck, cancelRsvp, expectedDays, placesLeft, rankChallenge, rsvp, storyPhotosPublic, storyPublic } from '../lib/community'
import { pushInbox } from '../lib/notify'
import { useT } from '../lib/i18n'
import { addDays, daysBetween, downloadText, fmtDate, initials, iso, today, uid } from '../lib/util'
import type { Challenge, EventKind, GroupEvent } from '../lib/types'

type Tab = 'challenges' | 'activities' | 'stories' | 'board'
const TPL_ICON = { droplet: Droplet, footprints: Footprints, trophy: Trophy, flame: Flame, moon: Moon, leaf: Leaf, dumbbell: Dumbbell, sun: Sun }
const EV_ICON: Record<EventKind, typeof Waves> = { run: Footprints, trek: Mountain, yoga: Waves, cycle: Bike, social: PartyPopper }
const branchName = (id: string) => BRANCHES.find((b) => b.id === id)?.name ?? id

export default function Community() {
  const t = useT()
  const [tab, setTab] = useState<Tab>('challenges')
  return (
    <div>
      <PageHead eyebrow="Challenges, activities, stories" title="Community">
        <Seg<Tab> value={tab} onChange={setTab} options={[{ v: 'challenges', label: t('com.tab.challenges') }, { v: 'activities', label: t('com.tab.activities') }, { v: 'stories', label: t('com.tab.stories') }, { v: 'board', label: t('com.tab.board') }]} />
      </PageHead>
      {tab === 'challenges' && <Challenges />}
      {tab === 'activities' && <Activities />}
      {tab === 'stories' && <Stories />}
      {tab === 'board' && <Board />}
    </div>
  )
}

// ---------------------------------------------------------------- Challenges
function Challenges() {
  const t = useT()
  const challenges = useStore((s) => s.challenges)
  const roster = useStore((s) => s.roster)
  const profile = useStore((s) => s.profile)
  const mine = challenges.filter((c) => c.joinedOn)
  const [boardFor, setBoardFor] = useState<string>(mine[0]?.id ?? 'ch30')
  const [len, setLen] = useState<'7' | '30' | '90'>('30')
  const td = today()

  const join = (tpl: ChallengeTemplate) => {
    update((s) => {
      const existing = s.challenges.find((c) => c.id === tpl.id)
      if (existing) { existing.joinedOn = td; existing.doneDays = 0; existing.log = []; existing.lastCheck = undefined }
      else s.challenges.push({ id: tpl.id, templateId: tpl.id, days: tpl.days, title: tpl.title, metric: tpl.metric, joinedOn: td, doneDays: 0, log: [] })
    })
    setBoardFor(tpl.id)
    toast(`Joined ${tpl.title}`)
  }
  const check = (c: Challenge) => {
    update((s) => {
      const x = s.challenges.find((y) => y.id === c.id)!
      if (!canCheck(x, td)) return
      x.doneDays += 1
      x.lastCheck = td
      x.log = [...(x.log ?? []), td]
      if (x.doneDays === x.days) pushInbox(s, { kind: 'challenge', title: `You finished ${x.title}!`, body: `${x.days} of ${x.days} days. Share it with your friends from Community.`, link: '/community' })
    })
    toast(c.doneDays + 1 >= c.days ? `Challenge complete — ${c.days} days!` : t('com.doneToday'))
  }
  const leave = (c: Challenge) => {
    if (!confirm(`Leave ${c.title}? Your progress will be cleared.`)) return
    update((s) => { const x = s.challenges.find((y) => y.id === c.id)!; x.joinedOn = undefined; x.doneDays = 0; x.log = []; x.lastCheck = undefined })
  }

  const boardC = challenges.find((c) => c.id === boardFor && c.joinedOn) ?? mine[0]
  const board = useMemo(() => {
    if (!boardC) return []
    const field = challengeField(boardC.templateId ?? boardC.id, boardC.days, roster, profile.branchId)
    return rankChallenge([...field, { id: 'me', name: `${profile.name.split(' ')[0]} (you)`, doneDays: boardC.doneDays, joinedOn: boardC.joinedOn! }])
  }, [boardC, roster, profile])

  return (
    <>
      <div className="row between mb-s"><div className="h2">My challenges</div><span className="small faint">{mine.length} active</span></div>
      {mine.length ? (
        <div className="grid g3 mb">
          {mine.map((c) => {
            const tpl = TEMPLATE_BY_ID[c.templateId ?? c.id]
            const Icon = TPL_ICON[tpl?.icon ?? 'trophy']
            const done = c.doneDays >= c.days
            const expected = expectedDays(c.joinedOn!, c.days, td)
            const behind = expected - c.doneDays - (c.lastCheck === td ? 0 : 1)
            return (
              <div key={c.id} className={`card ${c.days === 90 ? 'inverse' : ''}`}>
                <div className="row between"><span className="num" style={{ fontSize: 52, lineHeight: 0.9 }}>{c.days}<span style={{ fontSize: 18 }}> days</span></span><Icon /></div>
                <div className="h2 mt-s">{c.title}</div>
                <div className={c.days === 90 ? 'small' : 'small muted'}>{c.metric}</div>
                <div className="row between small mt"><span>Day {c.doneDays} of {c.days}</span><span>{Math.round((c.doneDays / c.days) * 100)}%</span></div>
                <Bar value={c.doneDays} max={c.days} />
                <CheckGrid c={c} />
                {!done && behind > 0 && <div className="small mt-s" style={{ color: 'var(--warn)' }}>{behind} day{behind > 1 ? 's' : ''} behind — keep going</div>}
                <div className="row mt">
                  <button className={`btn grow ${c.days === 90 ? 'dark' : 'primary'}`} disabled={!canCheck(c, td)} onClick={() => check(c)}>
                    <CalendarCheck /> {done ? 'Completed' : c.lastCheck === td ? t('com.doneToday') : t('com.markDone')}
                  </button>
                  <ShareButton card={{ eyebrow: c.title, big: String(c.doneDays), unit: `/${c.days}`, line: done ? `Finished the ${c.days}-day challenge` : `days done in the ${c.days}-day challenge`, sub: c.metric, name: profile.name }} label="" className="btn icon" />
                </div>
                <button className="btn ghost sm mt-s" style={{ alignSelf: 'flex-start' }} onClick={() => leave(c)}>Leave</button>
              </div>
            )
          })}
        </div>
      ) : <div className="card empty mb">You haven’t joined a challenge yet. Pick one below.</div>}

      <div className="grid g12">
        <div className="card span-7">
          <div className="card-head">
            <div className="card-title"><Target /> Ready-made challenges</div>
            <Seg value={len} onChange={setLen} options={[{ v: '7', label: '7 days' }, { v: '30', label: '30 days' }, { v: '90', label: '90 days' }]} />
          </div>
          {CHALLENGE_TEMPLATES.filter((x) => String(x.days) === len).map((tpl) => {
            const Icon = TPL_ICON[tpl.icon]
            const joined = mine.some((c) => (c.templateId ?? c.id) === tpl.id)
            return (
              <div key={tpl.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                <span className="avatar" style={{ flex: 'none' }}><Icon size={16} /></span>
                <div className="grow">
                  <div className="h3">{tpl.title}</div>
                  <div className="small muted">{tpl.metric}</div>
                  <div className="small faint">{tpl.blurb} · {tpl.members.toLocaleString('en-IN')} members in</div>
                </div>
                {joined ? <span className="tag ok"><Check size={12} /> Joined</span> : <button className="btn primary sm" onClick={() => join(tpl)}>{t('com.join')}</button>}
              </div>
            )
          })}
        </div>
        <div className="card span-5">
          <div className="card-head">
            <div className="card-title"><Trophy /> Challenge leaderboard</div>
            {mine.length > 1 && (
              <select className="select" style={{ width: 170, height: 30 }} value={boardC?.id} onChange={(e) => setBoardFor(e.target.value)} aria-label="Challenge">
                {mine.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            )}
          </div>
          {boardC ? (
            <>
              <div className="small faint mb-s">{boardC.title} · {branchName(profile.branchId)} · ranked by days done</div>
              {board.slice(0, 8).concat(board.findIndex((r) => r.id === 'me') >= 8 ? [board.find((r) => r.id === 'me')!] : []).map((r) => (
                <div key={r.id} className={`lb-row ${r.id === 'me' ? 'me' : ''}`}>
                  <span className="num" style={{ fontSize: 22, color: r.rank <= 3 ? 'var(--accent-text)' : 'var(--text-3)' }}>{r.rank}</span>
                  <span className="avatar">{initials(r.name)}</span>
                  <span><b style={{ fontWeight: 600 }}>{r.name}</b><span className="small faint"> · since {fmtDate(r.joinedOn)}</span></span>
                  <span className="num" style={{ fontSize: 20 }}>{r.doneDays}<span className="faint small">/{boardC.days}</span></span>
                </div>
              ))}
            </>
          ) : <div className="empty">Join a challenge to see who’s keeping up with you.</div>}
        </div>
      </div>
    </>
  )
}

function CheckGrid({ c }: { c: Challenge }) {
  const td = today()
  const total = Math.min(c.days, 30)
  const start = c.days > 30 ? Math.max(0, daysBetween(c.joinedOn!, td) - 29) : 0
  const log = new Set(c.log ?? [])
  const cells = Array.from({ length: total }, (_, n) => {
    const key = iso(addDays(c.joinedOn!, start + n))
    return { key, future: key > td }
  })
  const legacy = !c.log?.length && c.doneDays > 0 // seeded progress without a per-day log
  return (
    <div className="check-grid" aria-label={`${c.doneDays} of ${c.days} days checked`}>
      {cells.map((x, n) => <i key={x.key} className={(legacy ? n < c.doneDays : log.has(x.key)) ? 'on' : x.future ? 'future' : ''} title={x.key} />)}
    </div>
  )
}

// ---------------------------------------------------------------- Group activities
function Activities() {
  const t = useT()
  const events = useStore((s) => s.events ?? [])
  const role = useStore((s) => s.role)
  const profile = useStore((s) => s.profile)
  const [adding, setAdding] = useState(false)
  const td = today()
  const upcoming = [...events].filter((e) => e.date >= td).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))

  const go = (e: GroupEvent) => {
    let result = ''
    update((s) => {
      const i = s.events!.findIndex((x) => x.id === e.id)
      const r = rsvp(s.events![i], 'me')
      s.events![i] = r.event
      result = r.result
      if (r.result === 'going') pushInbox(s, { kind: 'event', title: `You’re going: ${e.title}`, body: `${fmtDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' })}, ${e.time} · ${e.place}`, link: '/community' })
    })
    toast(result === 'going' ? 'You’re on the list' : result === 'waitlist' ? 'Full — you’re on the waitlist' : 'Already on the list')
  }
  const cancel = (e: GroupEvent) => {
    update((s) => {
      const i = s.events!.findIndex((x) => x.id === e.id)
      s.events![i] = cancelRsvp(s.events![i], 'me').event
    })
    toast('RSVP cancelled')
  }
  const ics = (e: GroupEvent) => {
    const dt = `${e.date.replace(/-/g, '')}T${e.time.replace(':', '')}00`
    const end = new Date(`${e.date}T${e.time}:00`)
    end.setHours(end.getHours() + 2)
    const pad = (n: number) => String(n).padStart(2, '0')
    const dtEnd = `${end.getFullYear()}${pad(end.getMonth() + 1)}${pad(end.getDate())}T${pad(end.getHours())}${pad(end.getMinutes())}00`
    downloadText(`${e.id}.ics`, ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FitCognix//Community//EN', 'BEGIN:VEVENT', `UID:${e.id}@fitcognix`, `DTSTART;TZID=Asia/Kolkata:${dt}`, `DTEND;TZID=Asia/Kolkata:${dtEnd}`, `SUMMARY:${e.title}`, `LOCATION:${e.place}`, `DESCRIPTION:${e.notes.replace(/\n/g, ' ')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), 'text/calendar')
  }

  return (
    <>
      <div className="row between mb-s wrap">
        <div className="h2">Upcoming in Hubballi–Dharwad</div>
        {role !== 'member' && <button className="btn primary sm" onClick={() => setAdding(true)}><Plus /> Add activity</button>}
      </div>
      <div className="grid g2">
        {upcoming.map((e) => {
          const Icon = EV_ICON[e.kind]
          const going = e.going.includes('me')
          const waiting = e.waitlist.includes('me')
          const left = placesLeft(e)
          const host = TRAINER_BY_ID[e.hostId]
          const d = new Date(e.date + 'T00:00:00')
          return (
            <div key={e.id} className="card event-card">
              <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
                <div className="date-block"><span>{d.toLocaleDateString('en-IN', { month: 'short' })}</span><b className="num">{d.getDate()}</b><span>{d.toLocaleDateString('en-IN', { weekday: 'short' })}</span></div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}><Icon size={16} /><span className="tag">{e.level}</span>{going && <span className="tag ok"><Check size={12} /> Going</span>}{waiting && <span className="tag warn">Waitlist #{e.waitlist.indexOf('me') + 1}</span>}</div>
                  <div className="h3 mt-s">{e.title}</div>
                  <div className="small muted">{e.time} · <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.mapQuery)}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}><MapPin size={12} style={{ verticalAlign: -1 }} /> {e.place}</a></div>
                  {host && <div className="small faint">Led by {host.name} · {branchName(e.branchId)}</div>}
                </div>
              </div>
              <p className="small muted" style={{ margin: '12px 0' }}>{e.notes}</p>
              <div className="row between small"><span><Users size={13} style={{ verticalAlign: -2 }} /> {e.going.length} {t('com.going')}{e.waitlist.length ? ` · ${e.waitlist.length} waiting` : ''}</span><span className={left ? '' : 'faint'}>{left ? `${left} ${t('com.placesLeft')}` : 'Full'}</span></div>
              <Bar value={e.going.length} max={e.capacity} tone={left ? undefined : 'warn'} />
              <div className="row wrap mt">
                {going || waiting
                  ? <button className="btn grow" onClick={() => cancel(e)}>{t('com.cancelRsvp')}</button>
                  : <button className="btn primary grow" onClick={() => go(e)}>{left ? t('com.rsvp') : t('com.waitlist')}</button>}
                <button className="btn icon" onClick={() => ics(e)} aria-label="Add to calendar" title="Add to calendar"><CalendarPlus /></button>
                <ShareButton card={{ eyebrow: fmtDate(e.date, { weekday: 'long', day: 'numeric', month: 'long' }), big: e.time, line: e.title, sub: e.place, name: `Join me · ${profile.name.split(' ')[0]}` }} label="" className="btn icon" />
              </div>
            </div>
          )
        })}
        {!upcoming.length && <div className="card empty">No activities planned yet.</div>}
      </div>
      {adding && <AddActivity onClose={() => setAdding(false)} />}
    </>
  )
}

function AddActivity({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ kind: 'run' as EventKind, title: '', date: today(), time: '06:00', place: '', capacity: 20, hostId: 't-kiran', level: 'All levels', notes: '' })
  const ok = f.title.trim().length > 3 && f.place.trim().length > 3 && f.capacity > 0 && f.date >= today()
  return (
    <Modal open onClose={onClose} title="Add a group activity">
      <div className="grid g2">
        <label className="field"><span className="label">Type</span><select className="select" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as EventKind })}><option value="run">Run</option><option value="trek">Trek</option><option value="yoga">Yoga</option><option value="cycle">Cycle</option><option value="social">Social</option></select></label>
        <label className="field"><span className="label">Host</span><select className="select" value={f.hostId} onChange={(e) => setF({ ...f, hostId: e.target.value })}>{TRAINERS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span className="label">Title</span><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Nrupatunga Betta sunrise hike" /></label>
        <label className="field"><span className="label">Date</span><input className="input" type="date" min={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label className="field"><span className="label">Time</span><input className="input" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span className="label">Place</span><input className="input" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} placeholder="Nrupatunga Betta, Hubballi" /></label>
        <label className="field"><span className="label">Capacity</span><input className="input" type="number" min={1} max={500} value={f.capacity} onChange={(e) => setF({ ...f, capacity: +e.target.value })} /></label>
        <label className="field"><span className="label">Level</span><input className="input" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} /></label>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span className="label">Notes</span><textarea className="textarea" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
      </div>
      <button className="btn primary block mt" disabled={!ok} onClick={() => {
        update((s) => { (s.events ??= []).push({ id: uid('ev'), ...f, mapQuery: f.place, branchId: TRAINER_BY_ID[f.hostId]?.branchId ?? 'hbl-vid', going: [], waitlist: [] }) })
        toast('Activity published'); onClose()
      }}>Publish</button>
    </Modal>
  )
}

// ---------------------------------------------------------------- Success stories
function Stories() {
  const t = useT()
  const stories = useStore((s) => s.stories ?? [])
  const role = useStore((s) => s.role)
  const [writing, setWriting] = useState(false)
  const pub = stories.filter(storyPublic).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const mine = stories.filter((s) => s.memberId === 'me')
  const pending = stories.filter((s) => s.status === 'pending')

  return (
    <>
      <div className="row between mb-s wrap">
        <div><div className="h2">Real members, real results</div><div className="small faint"><ShieldCheck size={12} style={{ verticalAlign: -2 }} /> Shared with the member’s written consent and approved by their trainer.</div></div>
        {role === 'member' && <button className="btn primary sm" onClick={() => setWriting(true)}><Plus /> {t('com.shareStory')}</button>}
      </div>
      {role === 'member' && mine.map((s) => (
        <div key={s.id} className={`note ${s.status === 'rejected' ? 'bad' : s.status === 'pending' ? 'warn' : ''} mb`}>
          <Quote />
          <div>Your story ({fmtDate(s.createdAt)}): {s.status === 'pending' ? t('com.pendingReview') : s.status === 'approved' ? 'Published — thank you!' : `Sent back${s.reviewNote ? `: ${s.reviewNote}` : ''}`}</div>
        </div>
      ))}
      {role !== 'member' && pending.length > 0 && <div className="note warn mb"><ShieldCheck /><div>{pending.length} stor{pending.length > 1 ? 'ies' : 'y'} waiting for approval on the Trainer desk.</div></div>}
      <div className="grid g3">
        {pub.map((s) => {
          const lost = Math.round((s.beforeKg - s.afterKg) * 10) / 10
          return (
            <div key={s.id} className="card story-card">
              {storyPhotosPublic(s) ? (
                <div className="grid g2" style={{ gap: 6 }}>
                  <img src={s.beforeImg} alt={`${s.name} before`} />
                  <img src={s.afterImg} alt={`${s.name} after`} />
                </div>
              ) : <div className="story-nophoto"><span className="num">{lost > 0 ? '−' : '+'}{Math.abs(lost)} kg</span><span className="small faint">Photos kept private</span></div>}
              <div className="row between mt"><b>{s.name}</b><span className="tag volt">{s.goal}</span></div>
              <div className="small faint">{branchName(s.branchId)} · {s.weeks} weeks · {s.beforeKg} → {s.afterKg} kg</div>
              <p style={{ margin: '10px 0', lineHeight: 1.55 }}>“{s.quote}”</p>
              <div className="row between mt-auto">
                <button className="btn ghost sm" onClick={() => update((x) => { x.stories!.find((y) => y.id === s.id)!.cheers += 1 })}><Heart /> {s.cheers}</button>
                <span className="small faint">Approved by {s.reviewer}</span>
              </div>
            </div>
          )
        })}
      </div>
      {writing && <StoryForm onClose={() => setWriting(false)} />}
    </>
  )
}

function StoryForm({ onClose }: { onClose: () => void }) {
  const profile = useStore((s) => s.profile)
  const body = useStore((s) => s.body)
  const photoConsent = useStore((s) => s.consents?.photos.granted ?? true)
  const photos = usePhotos()
  const weeks = Math.max(1, Math.round(daysBetween(body[0]?.date ?? today(), today()) / 7))
  const [f, setF] = useState({ quote: '', weeks, beforeKg: body[0]?.weightKg ?? profile.weightKg, afterKg: body[body.length - 1]?.weightKg ?? profile.weightKg, quoteOk: false, photosOk: false })
  const before = photos.find((p) => p.label === 'Before')
  const after = [...photos].reverse().find((p) => p.label !== 'Before')
  const ok = f.quote.trim().length >= 20 && f.quoteOk
  return (
    <Modal open onClose={onClose} title="Share your story">
      <div className="grid g2">
        <label className="field"><span className="label">Weeks training</span><input className="input" type="number" min={1} value={f.weeks} onChange={(e) => setF({ ...f, weeks: +e.target.value })} /></label>
        <div />
        <label className="field"><span className="label">Before (kg)</span><input className="input" type="number" step="0.1" value={f.beforeKg} onChange={(e) => setF({ ...f, beforeKg: +e.target.value })} /></label>
        <label className="field"><span className="label">Now (kg)</span><input className="input" type="number" step="0.1" value={f.afterKg} onChange={(e) => setF({ ...f, afterKg: +e.target.value })} /></label>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span className="label">In your words (20+ characters)</span><textarea className="textarea" rows={4} value={f.quote} onChange={(e) => setF({ ...f, quote: e.target.value })} placeholder="What changed, what helped, what you’d tell someone starting out…" /></label>
      </div>
      <label className="consent-row mt"><input type="checkbox" checked={f.quoteOk} onChange={(e) => setF({ ...f, quoteOk: e.target.checked })} /><span>I agree that FitCognix may show my first name, initial, branch, result and this quote to other members and on FitCognix social pages. I can withdraw this any time in Settings.</span></label>
      <label className="consent-row"><input type="checkbox" disabled={!photoConsent} checked={f.photosOk && photoConsent} onChange={(e) => setF({ ...f, photosOk: e.target.checked })} /><span>Also show my before/after photos{before && after ? '' : ' (you have no progress photos yet — a results card is shown instead)'}.{!photoConsent && ' Photo consent is off in your Privacy centre.'}</span></label>
      <div className="note mt"><ShieldCheck /><div>Your trainer reviews every story before it’s published. Nothing about your health questionnaire or measurements is shared.</div></div>
      <button className="btn primary block mt" disabled={!ok} onClick={() => {
        update((s) => {
          ;(s.stories ??= []).push({
            id: uid('st'), memberId: 'me', name: profile.name.replace(/^(\S+)\s+(\S).*$/, '$1 $2.'), branchId: profile.branchId, goal: profile.goal === 'fat_loss' ? 'Fat loss' : profile.goal === 'weight_gain' ? 'Weight gain' : 'Transformation',
            weeks: f.weeks, beforeKg: f.beforeKg, afterKg: f.afterKg, quote: f.quote.trim(),
            beforeImg: f.photosOk && before ? before.dataUrl : storyArt('Before', f.beforeKg, 'before'), afterImg: f.photosOk && after ? after.dataUrl : storyArt('After', f.afterKg, 'after'),
            consent: { photos: f.photosOk && photoConsent, quote: true, at: new Date().toISOString() }, status: 'pending', createdAt: today(), cheers: 0,
          })
        })
        toast('Sent to your trainer for approval'); onClose()
      }}>Send for approval</button>
    </Modal>
  )
}

// ---------------------------------------------------------------- Leaderboard + badges
function Board() {
  const state = useStore((s) => s)
  const { roster, workouts, body, water, profile } = state
  const [board, setBoard] = useState<'branch' | 'all'>('branch')
  const st = useMemo(() => streak(state), [state])

  const leaders = useMemo(() => roster
    .filter((m) => board === 'all' || m.branchId === profile.branchId)
    .map((m) => ({ id: m.id, name: m.name, branch: m.branchId, pts: m.id === 'me' ? workouts.filter((w) => daysBetween(w.date, today()) <= 30).length * 40 + st * 10 + 120 : m.visits30 * 38 + (m.id.charCodeAt(4) % 9) * 11 }))
    .sort((a, b) => b.pts - a.pts), [roster, board, profile.branchId, workouts, st])
  const myRank = leaders.findIndex((l) => l.id === 'me')
  const shown = leaders.slice(0, 10)
  if (myRank >= 10) shown.push(leaders[myRank])

  const lost = body.length ? body[0].weightKg - body[body.length - 1].weightKg : 0
  const hydratedDays = Object.values(water).filter((g) => g >= profile.waterGoal).length
  const badges = [
    { icon: Dumbbell, name: 'First session', got: workouts.length >= 1 },
    { icon: Target, name: '25 sessions', got: workouts.length >= 25 },
    { icon: Award, name: '50 sessions', got: workouts.length >= 50 },
    { icon: Flame, name: '7-day streak', got: st >= 7 },
    { icon: Medal, name: '5 kg down', got: lost >= 5 },
    { icon: Droplet, name: 'Hydration hero', got: hydratedDays >= 3 },
    { icon: Sunrise, name: 'Early bird', got: false },
    { icon: Users, name: 'Class regular', got: state.classes.filter((c) => c.booked.includes('me')).length >= 3 },
  ]

  return (
    <div className="grid g12">
      <div className="card span-7">
        <div className="card-head">
          <div className="card-title"><Trophy /> Leaderboard · last 30 days</div>
          <Seg value={board} onChange={setBoard} options={[{ v: 'branch', label: 'My branch' }, { v: 'all', label: 'All branches' }]} />
        </div>
        {shown.map((l) => {
          const rank = leaders.indexOf(l) + 1
          return (
            <div key={l.id} className={`lb-row ${l.id === 'me' ? 'me' : ''}`}>
              <span className="num" style={{ fontSize: 22, color: rank <= 3 ? 'var(--accent-text)' : 'var(--text-3)' }}>{rank}</span>
              <span className="avatar">{initials(l.name)}</span>
              <span><b style={{ fontWeight: 600 }}>{l.id === 'me' ? `${l.name} (you)` : l.name}</b><span className="small faint"> · {branchName(l.branch)}</span></span>
              <span className="num" style={{ fontSize: 20 }}>{l.pts.toLocaleString('en-IN')}<span className="faint small"> pts</span></span>
            </div>
          )
        })}
        <div className="row between mt-s wrap">
          <p className="small faint" style={{ margin: 0 }}>40 pts per logged session, 10 per streak day, bonus for challenges.</p>
          {myRank >= 0 && <ShareButton card={{ eyebrow: `Leaderboard · ${branchName(profile.branchId)}`, big: `#${myRank + 1}`, line: `of ${leaders.length} members this month`, sub: `${st}-day streak`, name: profile.name }} />}
        </div>
      </div>
      <div className="card span-5">
        <div className="card-head"><div className="card-title"><Award /> Badges</div><span className="faint small">{badges.filter((b) => b.got).length}/{badges.length}</span></div>
        <div className="grid g4" style={{ gap: 8 }}>
          {badges.map((b) => (
            <div key={b.name} className={`badge ${b.got ? '' : 'locked'}`}>
              <div className="medal"><b.icon size={20} /></div>
              <div className="small" style={{ fontWeight: 600, lineHeight: 1.2 }}>{b.name}</div>
            </div>
          ))}
        </div>
        <div className="divider" />
        <div className="row between"><span className="muted">Current streak</span><span className="num" style={{ fontSize: 30 }}>{st} days</span></div>
        {lost > 0 && <div className="mt"><ShareButton className="btn block" label="Share my progress" card={{ eyebrow: 'My progress', big: `−${lost.toFixed(1)}`, unit: ' kg', line: `in ${Math.max(1, Math.round(daysBetween(body[0].date, today()) / 7))} weeks of training`, sub: `${st}-day streak · ${workouts.length} sessions logged`, name: profile.name }} /></div>}
      </div>
    </div>
  )
}
