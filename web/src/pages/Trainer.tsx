import { useMemo, useState } from 'react'
import { Rich } from '../components/Rich'
import { StaffInbox } from '../components/Thread'
import { Link } from 'react-router-dom'
import { BookPlus, Camera, Check, Radio, Video, ClipboardList, MessageSquareWarning, NotebookPen, Pencil, ShieldAlert, Users } from 'lucide-react'
import { useStore, update } from '../lib/store'
import { Modal, PageHead, toast } from '../components/ui'
import { PLAN_BY_ID, TRAINERS, TRAINER_BY_ID } from '../data/seed'
import { PROGRAMMES, PROG_BY_ID } from '../data/programmes'
import { FLAG_LABEL, type RedFlag } from '../ai/safety'
import { FAULT_CUES, FORM_BY_ID } from '../lib/formEngine'
import type { RosterMember } from '../lib/types'
import { daysBetween, fmtDate, initials, today, uid } from '../lib/util'
import { pushInbox } from '../lib/notify'

const GOAL_LABEL: Record<string, string> = { fat_loss: 'Fat loss', weight_gain: 'Weight gain', strength: 'Strength', bodybuilding: 'Bodybuilding', transformation: 'Transformation', general: 'General' }

export default function Trainer() {
  const [trainerId, setTrainerId] = useState('t-kiran')
  const roster = useStore((s) => s.roster)
  const plans = useStore((s) => s.aiPlans)
  const sessions = useStore((s) => s.sessions)
  const chat = useStore((s) => s.chat)
  const profile = useStore((s) => s.profile)
  const formStored = useStore((s) => s.formSessions)
  const classes = useStore((s) => s.classes)
  const formLog = useMemo(() => [...(formStored ?? [])].reverse().slice(0, 6), [formStored])
  const [sel, setSel] = useState<RosterMember | null>(null)
  const [review, setReview] = useState<{ id: string; note: string } | null>(null)
  const [noteFor, setNoteFor] = useState({ memberId: 'me', kind: 'PT', notes: '' })
  const trainer = TRAINER_BY_ID[trainerId]

  const members = useMemo(() => roster.filter((m) => m.trainerId === trainerId), [roster, trainerId])
  const memberIds = new Set(members.map((m) => m.id))
  const pending = plans.filter((p) => p.review === 'pending' && memberIds.has(p.memberId))
  const flagged = trainerId === profile.trainerId ? chat.filter((m) => m.role === 'user' && m.flags?.length) : []
  const mySessions = sessions.filter((s) => s.trainerId === trainerId).slice().reverse()
  const nameOf = (id: string) => roster.find((m) => m.id === id)?.name ?? id

  return (
    <div>
      <PageHead eyebrow="Trainer desk" title={trainer.name}>
        <select className="select" style={{ width: 270 }} value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
          {TRAINERS.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.speciality}</option>)}
        </select>
      </PageHead>

      <div className="grid g4 mb">
        <div className="card kpi"><span className="eyebrow">Assigned members</span><span className="v">{members.length}</span><span className="d muted">{members.filter((m) => daysBetween(m.lastVisit, today()) > 13).length} inactive 14+ days</span></div>
        <div className="card kpi"><span className="eyebrow">Plans to review</span><span className="v" style={{ color: pending.length ? 'var(--warn)' : undefined }}>{pending.length}</span><span className="d muted">AI drafts need sign-off</span></div>
        <div className="card kpi"><span className="eyebrow">Safety flags</span><span className="v" style={{ color: flagged.length ? 'var(--danger)' : undefined }}>{flagged.length}</span><span className="d muted">from coach chat</span></div>
        <div className="card kpi"><span className="eyebrow">Rating</span><span className="v">{trainer.rating}</span><span className="d muted">{trainer.years} yrs coaching</span></div>
      </div>

      <div className="grid g12">
        <div className="card span-7">
          <div className="card-head"><div className="card-title"><ClipboardList /> AI plans awaiting review</div></div>
          {pending.length ? pending.map((p) => (
            <div key={p.id} style={{ borderBottom: '1px solid var(--line)', padding: '12px 0' }}>
              <div className="row between wrap">
                <div><b>{nameOf(p.memberId)}</b> <span className="faint">· {p.title}</span></div>
                <span className="small faint">{p.provider} · {fmtDate(p.createdAt)}</span>
              </div>
              <div style={{ margin: '8px 0', maxHeight: 180, overflow: 'auto', color: 'var(--text-2)', fontSize: 13 }}><Rich text={p.content} /></div>
              <div className="row wrap">
                <button className="btn primary sm" onClick={() => { update((s) => { const x = s.aiPlans.find((y) => y.id === p.id)!; x.review = 'approved'; x.reviewer = trainer.name; x.note = x.note || 'Approved as written.' }); toast('Plan approved') }}><Check /> Approve</button>
                <button className="btn sm" onClick={() => {
                  update((s) => {
                    const x = s.aiPlans.find((y) => y.id === p.id)!
                    x.review = 'approved'; x.reviewer = trainer.name; x.note = x.note || 'Approved and added to the plan library.'
                    ;(s.library ??= []).push({
                      id: uid('lib'), kind: p.kind, title: p.title, summary: `Approved by ${trainer.name} from an AI draft.`, goals: [roster.find((m) => m.id === p.memberId)?.goal ?? 'general'],
                      level: 'beginner', content: p.content, tags: ['ai draft', 'approved'], authorId: trainer.id, source: 'ai-approved', createdAt: today(), uses: 1, active: true,
                    })
                  })
                  toast('Approved and saved to the plan library')
                }}><BookPlus /> Approve + save to library</button>
                <button className="btn sm" onClick={() => setReview({ id: p.id, note: '' })}><Pencil /> Request changes</button>
              </div>
            </div>
          )) : <div className="empty">Nothing waiting. Drafts from members land here.</div>}
        </div>

        <div className="card span-5">
          <div className="card-head"><div className="card-title"><MessageSquareWarning /> Flagged by safety layer</div></div>
          {flagged.length ? flagged.slice(-6).reverse().map((m, n) => (
            <div key={n} className="list-item" style={{ alignItems: 'flex-start' }}>
              <ShieldAlert size={18} style={{ color: 'var(--danger)', flex: 'none', marginTop: 2 }} />
              <div className="grow">
                <div className="small"><b>{profile.name}</b> · {fmtDate(m.ts.slice(0, 10))}</div>
                <div style={{ margin: '3px 0' }}>“{m.text}”</div>
                <div className="row wrap" style={{ gap: 4 }}>{(m.flags as RedFlag[]).map((f) => <span key={f} className="tag bad">{FLAG_LABEL[f]}</span>)}</div>
              </div>
            </div>
          )) : <div className="empty">No red-flag questions. Chest pain, fainting, pregnancy, medication, injury, under-18 and disordered-eating cues appear here.</div>}
        </div>

        <StoryReview trainerName={trainer.name} />
        <StaffInbox staffId={trainerId} />

        <div className="card flush span-12">
          <div className="card-head" style={{ padding: '16px 18px 0' }}><div className="card-title"><Users /> My members</div>{members.length > 60 && <span className="small faint">60 most recent of {members.length}</span>}</div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Member</th><th>Goal</th><th>Plan</th><th>Programme</th><th className="r">Visits · 30d</th><th className="r">Weight</th><th>Last visit</th><th /></tr></thead>
              <tbody>
                {[...members].sort((a, b) => (a.id === 'me' ? -1 : b.id === 'me' ? 1 : b.lastVisit.localeCompare(a.lastVisit))).slice(0, 60).map((m) => {
                  const idle = daysBetween(m.lastVisit, today())
                  const dw = m.currentWeight - m.startWeight
                  return (
                    <tr key={m.id}>
                      <td><span className="row"><span className="avatar">{initials(m.name)}</span><b style={{ fontWeight: 600 }}>{m.name}</b></span></td>
                      <td>{GOAL_LABEL[m.goal]}</td>
                      <td className="muted">{PLAN_BY_ID[m.planId].name}</td>
                      <td className="muted">{m.id === 'me' ? PROG_BY_ID[profile.programmeId]?.name : PROG_BY_ID[m.programmeId ?? '']?.name ?? '—'}</td>
                      <td className="r">{m.visits30}</td>
                      <td className="r">{m.currentWeight} kg <span className={(m.goal === 'weight_gain' ? dw > 0 : dw < 0) ? 'up' : 'down'}>{dw > 0 ? '+' : ''}{dw.toFixed(1)}</span></td>
                      <td>{idle > 13 ? <span className="tag bad">{idle}d ago</span> : <span className="muted">{idle === 0 ? 'Today' : `${idle}d ago`}</span>}</td>
                      <td className="r"><button className="btn ghost sm" onClick={() => setSel(m)}>Assign</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card span-5">
          <div className="card-title mb"><NotebookPen /> Log a session</div>
          <div className="stack">
            <select className="select" value={noteFor.memberId} onChange={(e) => setNoteFor({ ...noteFor, memberId: e.target.value })}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <select className="select" value={noteFor.kind} onChange={(e) => setNoteFor({ ...noteFor, kind: e.target.value })}><option>PT</option><option>Assessment</option><option>Diet check-in</option><option>Injury follow-up</option></select>
            <textarea className="textarea" placeholder="What you worked on, cues, next steps" value={noteFor.notes} onChange={(e) => setNoteFor({ ...noteFor, notes: e.target.value })} />
            <button className="btn primary" disabled={!noteFor.notes.trim()} onClick={() => {
              update((s) => { s.sessions.push({ id: uid('s'), trainerId, memberId: noteFor.memberId, date: today(), kind: noteFor.kind, notes: noteFor.notes.trim() }) })
              setNoteFor({ ...noteFor, notes: '' }); toast('Session logged')
            }}>Save note</button>
          </div>
        </div>
        <div className="card span-7">
          <div className="card-title mb">Session log</div>
          {mySessions.length ? mySessions.map((s) => (
            <div key={s.id} className="list-item" style={{ alignItems: 'flex-start' }}>
              <div style={{ width: 70 }} className="small faint">{fmtDate(s.date)}</div>
              <div className="grow"><div><b>{nameOf(s.memberId)}</b> <span className="tag">{s.kind}</span></div><div className="muted small" style={{ marginTop: 3 }}>{s.notes}</div></div>
            </div>
          )) : <div className="empty">No sessions logged yet.</div>}
        </div>
        <div className="card span-12">
          <div className="card-title mb"><Radio /> My live classes this week</div>
          {classes.filter((c) => c.trainerId === trainerId && c.mode && c.mode !== 'studio').length ? classes.filter((c) => c.trainerId === trainerId && c.mode && c.mode !== 'studio').sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time)).map((c) => (
            <div key={c.id} className="list-item">
              <div style={{ width: 90 }} className="small faint">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][c.weekday]} · {c.time}</div>
              <div className="grow"><b>{c.title}</b> <span className="tag live">{c.mode === 'online' ? 'Online' : 'Hybrid'}</span></div>
              <div className="small muted" style={{ width: 110 }}>{c.booked.length}/{c.capacity} booked</div>
              <Link className="btn sm primary" to={`/live/${c.id}?host=1`}><Video /> Host</Link>
            </div>
          )) : <div className="empty">No online or hybrid classes for this trainer this week.</div>}
        </div>
        <div className="card span-12">
          <div className="card-title mb"><Camera /> Camera form checks</div>
          {formLog.length ? formLog.map((f) => (
            <div key={f.id} className="list-item">
              <div style={{ width: 70 }} className="small faint">{fmtDate(f.date)}</div>
              <div className="grow"><b>{profile.name}</b> · {FORM_BY_ID[f.exercise]?.label ?? f.exercise}</div>
              <div className="small" style={{ width: 150 }}>{f.exercise === 'plank' ? `${f.holdS}s good-form hold` : `${f.goodReps}/${f.reps} clean reps${f.avgTempoS ? ` · ${f.avgTempoS}s` : ''}`}</div>
              <div className="small muted" style={{ flex: 1.4 }}>{f.topFault ? FAULT_CUES[f.topFault] : 'No recurring fault'}</div>
            </div>
          )) : <div className="empty">Members' saved form-check sessions show here.</div>}
        </div>
      </div>

      <Modal open={!!review} onClose={() => setReview(null)} title="Request changes">
        <textarea className="textarea" placeholder="e.g. Drop the deadlifts until the back is checked. Swap rice at dinner for 2 jolada rotti." value={review?.note ?? ''} onChange={(e) => setReview(review && { ...review, note: e.target.value })} />
        <button className="btn primary block mt" disabled={!review?.note.trim()} onClick={() => {
          update((s) => { const x = s.aiPlans.find((y) => y.id === review!.id)!; x.review = 'changes'; x.reviewer = trainer.name; x.note = review!.note })
          setReview(null); toast('Sent back to member')
        }}>Send</button>
      </Modal>

      <AssignModal member={sel} onClose={() => setSel(null)} />
    </div>
  )
}

function AssignModal({ member, onClose }: { member: RosterMember | null; onClose: () => void }) {
  const profile = useStore((s) => s.profile)
  const isMe = member?.id === 'me'
  const [prog, setProg] = useState('')
  const [kcal, setKcal] = useState(2000)
  const [protein, setProtein] = useState(120)
  if (!member) return null
  const currentProg = isMe ? profile.programmeId : member.programmeId ?? ''
  return (
    <Modal open onClose={onClose} title={member.name}>
      <div className="grid g2 mb">
        <div className="kpi"><span className="faint small">Start → now</span><span className="v" style={{ fontSize: 26 }}>{member.startWeight} → {member.currentWeight}</span></div>
        <div className="kpi"><span className="faint small">Plan expires</span><span className="v" style={{ fontSize: 26 }}>{fmtDate(member.expires)}</span></div>
      </div>
      <label className="field"><span className="label">Workout programme</span>
        <select className="select" value={prog || currentProg} onChange={(e) => setProg(e.target.value)}>
          <option value="">— none —</option>
          {PROGRAMMES.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.level} · {p.perWeek}×/week</option>)}
        </select>
      </label>
      <div className="grid g2 mt">
        <label className="field"><span className="label">Daily kcal</span><input className="input" type="number" step={50} value={isMe && !prog ? profile.targetKcal : kcal} onChange={(e) => setKcal(+e.target.value)} /></label>
        <label className="field"><span className="label">Protein (g)</span><input className="input" type="number" value={isMe && !prog ? profile.targetProtein : protein} onChange={(e) => setProtein(+e.target.value)} /></label>
      </div>
      <button className="btn primary block mt" onClick={() => {
        update((s) => {
          const r = s.roster.find((x) => x.id === member.id)!
          r.programmeId = prog || currentProg
          r.targetKcal = kcal
          r.targetProtein = protein
          if (isMe) { s.profile.programmeId = prog || currentProg; s.profile.targetKcal = kcal; s.profile.targetProtein = protein }
        })
        toast(`Assigned to ${member.name.split(' ')[0]}`); onClose()
      }}>Assign workout & diet</button>
    </Modal>
  )
}

/** Phase 6: member success stories wait here for a trainer's approval before they're published. */
function StoryReview({ trainerName }: { trainerName: string }) {
  const all = useStore((s) => s.stories)
  const stories = useMemo(() => (all ?? []).filter((x) => x.status === 'pending'), [all])
  const [note, setNote] = useState<Record<string, string>>({})
  if (!stories.length) return null
  const decide = (id: string, ok: boolean) => {
    update((s) => {
      const x = s.stories!.find((y) => y.id === id)!
      x.status = ok ? 'approved' : 'rejected'
      x.reviewer = trainerName
      x.reviewNote = note[id]?.trim() || undefined
      if (x.memberId === 'me') pushInbox(s, { kind: 'challenge', title: ok ? 'Your story is live' : 'Your story needs a change', body: ok ? 'Thank you for inspiring other members.' : x.reviewNote ?? 'Your trainer sent it back.', link: '/community' })
    })
    toast(ok ? 'Story published' : 'Sent back to the member')
  }
  return (
    <div className="card span-12">
      <div className="card-head"><div className="card-title"><Camera /> Success stories to approve</div><span className="tag warn">{stories.length}</span></div>
      {stories.map((st) => (
        <div key={st.id} className="list-item" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 6, flex: 'none' }}>
            {st.consent.photos ? <><img src={st.beforeImg} alt="Before" style={{ width: 56, height: 70, objectFit: 'cover', borderRadius: 6 }} /><img src={st.afterImg} alt="After" style={{ width: 56, height: 70, objectFit: 'cover', borderRadius: 6 }} /></> : <span className="tag">Photos private</span>}
          </div>
          <div className="grow" style={{ minWidth: 220 }}>
            <b>{st.name}</b> <span className="small faint">· {st.goal} · {st.weeks} weeks · {st.beforeKg} → {st.afterKg} kg</span>
            <p style={{ margin: '6px 0' }}>“{st.quote}”</p>
            <div className="small faint">Consent: quote {st.consent.quote ? '✓' : '✗'} · photos {st.consent.photos ? '✓' : '✗'} · {fmtDate(st.consent.at.slice(0, 10))}. Check for medical claims before publishing.</div>
            <div className="row wrap mt-s">
              <input className="input" style={{ maxWidth: 280, height: 30 }} placeholder="Note to member (optional)" value={note[st.id] ?? ''} onChange={(e) => setNote({ ...note, [st.id]: e.target.value })} />
              <button className="btn primary sm" onClick={() => decide(st.id, true)}><Check /> Approve & publish</button>
              <button className="btn sm" onClick={() => decide(st.id, false)}><Pencil /> Send back</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
