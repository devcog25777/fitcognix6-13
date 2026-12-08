import { useMemo, useState } from 'react'
import { Archive, BookOpenCheck, Dumbbell, Eye, Pencil, Plus, Search, Send, Sparkles, UtensilsCrossed } from 'lucide-react'
import { useStore, update } from '../lib/store'
import { Modal, PageHead, Seg, toast } from '../components/ui'
import { Rich } from '../components/Rich'
import { TRAINERS, TRAINER_BY_ID } from '../data/seed'
import type { PlanTemplate } from '../data/library'
import type { Goal, Level } from '../data/programmes'
import type { Diet } from '../data/foods'
import { fmtDate, today, uid } from '../lib/util'

export const GOAL_LABEL: Record<Goal, string> = { fat_loss: 'Fat loss', weight_gain: 'Weight gain', strength: 'Strength', bodybuilding: 'Bodybuilding', transformation: 'Transformation', general: 'General fitness' }
const DIET_LABEL: Record<Diet, string> = { vegan: 'Vegan', veg: 'Veg', egg: 'Egg', nonveg: 'Non-veg' }
const LEVELS: Level[] = ['beginner', 'intermediate', 'advanced']

type Kind = 'all' | 'workout' | 'diet'

/** Assigns a library plan to a member: the member gets an already-approved plan signed by the author. */
export function assignTemplate(t: PlanTemplate, memberId: string, byTrainerId: string) {
  update((s) => {
    s.aiPlans.push({
      id: uid('ap'), kind: t.kind, memberId, title: t.title, content: t.content, createdAt: today(),
      provider: 'Plan library', review: 'approved', reviewer: TRAINER_BY_ID[byTrainerId]?.name ?? 'FitCognix trainer',
      note: `Assigned from the plan library (${TRAINER_BY_ID[t.authorId]?.name ?? 'FitCognix'}).`, templateId: t.id,
    })
    const x = s.library?.find((y) => y.id === t.id)
    if (x) x.uses += 1
  })
}

export default function Library() {
  const stored = useStore((s) => s.library)
  const library = useMemo(() => stored ?? [], [stored])
  const role = useStore((s) => s.role)
  const [kind, setKind] = useState<Kind>('all')
  const [goal, setGoal] = useState<Goal | ''>('')
  const [level, setLevel] = useState<Level | ''>('')
  const [q, setQ] = useState('')
  const [view, setView] = useState<PlanTemplate | null>(null)
  const [assign, setAssign] = useState<PlanTemplate | null>(null)
  const [edit, setEdit] = useState<PlanTemplate | 'new' | null>(null)

  const rows = useMemo(() => library
    .filter((t) => t.active)
    .filter((t) => kind === 'all' || t.kind === kind)
    .filter((t) => !goal || t.goals.includes(goal))
    .filter((t) => !level || t.level === level)
    .filter((t) => !q || `${t.title} ${t.summary} ${t.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.uses - a.uses), [library, kind, goal, level, q])

  const workouts = library.filter((t) => t.active && t.kind === 'workout').length
  const diets = library.filter((t) => t.active && t.kind === 'diet').length

  return (
    <div>
      <PageHead eyebrow={`Trainer-approved · ${workouts} workout · ${diets} diet`} title="Plan library">
        <button className="btn primary" onClick={() => setEdit('new')}><Plus /> New plan</button>
      </PageHead>

      <div className="row wrap mb" style={{ gap: 10 }}>
        <Seg value={kind} onChange={setKind} options={[{ v: 'all', label: 'All' }, { v: 'workout', label: 'Workout' }, { v: 'diet', label: 'Diet' }]} />
        <select className="select" style={{ width: 170 }} value={goal} onChange={(e) => setGoal(e.target.value as Goal | '')}>
          <option value="">Any goal</option>
          {Object.entries(GOAL_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select className="select" style={{ width: 150 }} value={level} onChange={(e) => setLevel(e.target.value as Level | '')}>
          <option value="">Any level</option>
          {LEVELS.map((l) => <option key={l} value={l} style={{ textTransform: 'capitalize' }}>{l}</option>)}
        </select>
        <div className="row grow" style={{ minWidth: 200, position: 'relative' }}>
          <Search size={16} style={{ position: 'absolute', left: 10, color: 'var(--text-3)' }} />
          <input className="input" style={{ paddingLeft: 32 }} placeholder="Search plans, tags…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="grid g12">
        {rows.map((t) => (
          <section key={t.id} className="card span-4 stack" style={{ gap: 10 }}>
            <div className="row between">
              <span className="tag volt">{t.kind === 'workout' ? <Dumbbell /> : <UtensilsCrossed />}{t.kind}</span>
              {t.source === 'ai-approved' && <span className="tag"><Sparkles /> From AI draft</span>}
            </div>
            <div className="h3">{t.title}</div>
            <div className="small muted" style={{ minHeight: 38 }}>{t.summary}</div>
            <div className="row wrap" style={{ gap: 5 }}>
              <span className="tag" style={{ textTransform: 'capitalize' }}>{t.level}</span>
              {t.daysPerWeek && <span className="tag">{t.daysPerWeek}×/week</span>}
              {t.kcal && <span className="tag">{t.kcal.toLocaleString('en-IN')} kcal</span>}
              {t.diet && <span className="tag">{DIET_LABEL[t.diet]}</span>}
              {t.goals.slice(0, 2).map((g) => <span key={g} className="tag ok">{GOAL_LABEL[g]}</span>)}
            </div>
            <div className="small faint">{TRAINER_BY_ID[t.authorId]?.name ?? 'FitCognix'} · used {t.uses}×</div>
            <div className="row" style={{ gap: 6, marginTop: 'auto' }}>
              <button className="btn primary sm" onClick={() => setAssign(t)}><Send /> Assign</button>
              <button className="btn sm" onClick={() => setView(t)}><Eye /> View</button>
              {role !== 'member' && <button className="btn ghost sm" onClick={() => setEdit(t)} aria-label="Edit"><Pencil /></button>}
            </div>
          </section>
        ))}
        {!rows.length && <div className="card span-12 empty">No plans match. Clear a filter or add a new plan.</div>}
      </div>

      <div className="note mt small"><BookOpenCheck />Every plan here was written or approved by a FitCognix trainer. Assigning one gives the member an approved plan straight away; AI drafts still go through review first.</div>

      <Modal open={!!view} onClose={() => setView(null)} title={view?.title ?? ''} wide>
        {view && (
          <>
            <div className="small faint mb">{TRAINER_BY_ID[view.authorId]?.name} · added {fmtDate(view.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })} · {view.tags.join(' · ')}</div>
            <div style={{ maxHeight: '58vh', overflow: 'auto' }}><Rich text={view.content} /></div>
            <button className="btn primary block mt" onClick={() => { setAssign(view); setView(null) }}><Send /> Assign to a member</button>
          </>
        )}
      </Modal>
      <AssignModal t={assign} onClose={() => setAssign(null)} />
      <EditModal t={edit} onClose={() => setEdit(null)} />
    </div>
  )
}

function AssignModal({ t, onClose }: { t: PlanTemplate | null; onClose: () => void }) {
  const roster = useStore((s) => s.roster)
  const [memberId, setMemberId] = useState('me')
  const [trainerId, setTrainerId] = useState('t-kiran')
  if (!t) return null
  const fits = (g: string) => t.goals.includes(g as Goal)
  const sorted = [...roster].sort((a, b) => Number(fits(b.goal)) - Number(fits(a.goal)) || a.name.localeCompare(b.name))
  return (
    <Modal open onClose={onClose} title={`Assign · ${t.title}`}>
      <label className="field"><span className="label">Member</span>
        <select className="select" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
          {sorted.map((m) => <option key={m.id} value={m.id}>{m.name} · {GOAL_LABEL[m.goal]}{fits(m.goal) ? ' ✓' : ''}</option>)}
        </select>
      </label>
      <label className="field mt"><span className="label">Assigned by</span>
        <select className="select" value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
          {TRAINERS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      {!fits(roster.find((m) => m.id === memberId)?.goal ?? '') && <div className="note warn mt small">This plan is tagged for {t.goals.map((g) => GOAL_LABEL[g].toLowerCase()).join(', ')} — check it suits this member's goal.</div>}
      <button className="btn primary block mt" onClick={() => {
        assignTemplate(t, memberId, trainerId)
        toast(`Assigned to ${roster.find((m) => m.id === memberId)?.name.split(' ')[0] ?? 'member'}`)
        onClose()
      }}><Send /> Assign approved plan</button>
    </Modal>
  )
}

function EditModal({ t, onClose }: { t: PlanTemplate | 'new' | null; onClose: () => void }) {
  const blank: PlanTemplate = { id: '', kind: 'workout', title: '', summary: '', goals: ['general'], level: 'beginner', content: '', tags: [], authorId: 't-kiran', source: 'trainer', createdAt: today(), uses: 0, active: true }
  const [d, setD] = useState<PlanTemplate>(t && t !== 'new' ? t : blank)
  const [key, setKey] = useState(t)
  if (key !== t) { setKey(t); setD(t && t !== 'new' ? t : blank) }
  if (!t) return null
  const ok = d.title.trim().length >= 4 && d.content.trim().length >= 40 && d.goals.length > 0
  const save = () => {
    update((s) => {
      s.library ??= []
      if (t === 'new') s.library.push({ ...d, id: uid('lib'), createdAt: today() })
      else { const i = s.library.findIndex((x) => x.id === d.id); if (i >= 0) s.library[i] = d }
    })
    toast(t === 'new' ? 'Added to the library' : 'Plan updated'); onClose()
  }
  return (
    <Modal open onClose={onClose} title={t === 'new' ? 'New library plan' : 'Edit plan'} wide>
      <div className="grid g2">
        <label className="field"><span className="label">Type</span>
          <Seg value={d.kind} onChange={(v) => setD({ ...d, kind: v })} options={[{ v: 'workout', label: 'Workout' }, { v: 'diet', label: 'Diet' }]} /></label>
        <label className="field"><span className="label">Author</span>
          <select className="select" value={d.authorId} onChange={(e) => setD({ ...d, authorId: e.target.value })}>{TRAINERS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      </div>
      <label className="field mt"><span className="label">Title</span><input className="input" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="e.g. Kickboxing conditioning · 3 days" /></label>
      <label className="field mt"><span className="label">One-line summary</span><input className="input" value={d.summary} onChange={(e) => setD({ ...d, summary: e.target.value })} /></label>
      <div className="field mt"><span className="label">Goals</span>
        <div className="row wrap" style={{ gap: 6 }}>{(Object.keys(GOAL_LABEL) as Goal[]).map((g) => (
          <button key={g} className={`chip ${d.goals.includes(g) ? 'on' : ''}`} style={d.goals.includes(g) ? { borderColor: 'var(--accent)', color: 'var(--accent-text)', background: 'var(--accent-soft)' } : undefined}
            onClick={() => setD({ ...d, goals: d.goals.includes(g) ? d.goals.filter((x) => x !== g) : [...d.goals, g] })}>{GOAL_LABEL[g]}</button>
        ))}</div></div>
      <div className="grid g3 mt">
        <label className="field"><span className="label">Level</span><select className="select" value={d.level} onChange={(e) => setD({ ...d, level: e.target.value as Level })}>{LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}</select></label>
        {d.kind === 'workout'
          ? <label className="field"><span className="label">Days / week</span><input className="input" type="number" min={1} max={7} value={d.daysPerWeek ?? 3} onChange={(e) => setD({ ...d, daysPerWeek: +e.target.value })} /></label>
          : <label className="field"><span className="label">kcal / day</span><input className="input" type="number" step={50} value={d.kcal ?? 2000} onChange={(e) => setD({ ...d, kcal: +e.target.value })} /></label>}
        {d.kind === 'diet'
          ? <label className="field"><span className="label">Diet</span><select className="select" value={d.diet ?? 'veg'} onChange={(e) => setD({ ...d, diet: e.target.value as Diet })}>{Object.entries(DIET_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          : <label className="field"><span className="label">Tags (comma)</span><input className="input" value={d.tags.join(', ')} onChange={(e) => setD({ ...d, tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></label>}
      </div>
      <label className="field mt"><span className="label">Plan</span><textarea className="textarea" style={{ minHeight: 220 }} value={d.content} onChange={(e) => setD({ ...d, content: e.target.value })} placeholder={'Day 1 — Upper\nBench press — 4×6–8 — 120s\n…'} /></label>
      {d.kcal != null && d.kind === 'diet' && d.kcal < 1200 && <div className="note bad mt small">Plans under 1,200 kcal need a doctor or registered dietitian. The library won't save them.</div>}
      <div className="row mt" style={{ gap: 8 }}>
        <button className="btn primary grow" disabled={!ok || (d.kind === 'diet' && (d.kcal ?? 2000) < 1200)} onClick={save}>{t === 'new' ? 'Add to library' : 'Save changes'}</button>
        {t !== 'new' && <button className="btn danger" onClick={() => { update((s) => { const x = s.library?.find((y) => y.id === d.id); if (x) x.active = false }); toast('Archived'); onClose() }}><Archive /> Archive</button>}
      </div>
    </Modal>
  )
}
