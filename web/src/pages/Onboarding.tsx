import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { guardianValid } from '../lib/community'
import { createConsents } from '../data/community'
import { Activity, ArrowLeft, ArrowRight, Dumbbell, Flame, HeartPulse, Scale, ShieldAlert, Check, TrendingUp } from 'lucide-react'
import { useStore, update } from '../lib/store'
import { LANG_LABEL, useT, type TKey } from '../lib/i18n'
import type { Diet } from '../data/foods'
import type { Goal, Level } from '../data/programmes'
import type { Gender, Lang } from '../lib/types'
import { bmr } from '../lib/util'

const GOALS: { g: Goal; icon: typeof Flame }[] = [
  { g: 'fat_loss', icon: Flame },
  { g: 'weight_gain', icon: Scale },
  { g: 'strength', icon: Dumbbell },
  { g: 'bodybuilding', icon: Activity },
  { g: 'transformation', icon: TrendingUp },
  { g: 'general', icon: HeartPulse },
]
const PARQ = ['heart', 'chest', 'dizzy', 'joint', 'bp', 'diabetes', 'pregnant', 'other'] as const

const PROGRAMME_FOR: Record<Goal, Record<Level, string>> = {
  fat_loss: { beginner: 'foundation-3', intermediate: 'shred-4', advanced: 'recomp-advanced' },
  weight_gain: { beginner: 'foundation-3', intermediate: 'mass-5', advanced: 'mass-5' },
  strength: { beginner: 'foundation-3', intermediate: 'strength-531', advanced: 'strength-531' },
  bodybuilding: { beginner: 'foundation-3', intermediate: 'mass-5', advanced: 'recomp-advanced' },
  transformation: { beginner: 'foundation-3', intermediate: 'shred-4', advanced: 'recomp-advanced' },
  general: { beginner: 'home-hiit', intermediate: 'foundation-3', advanced: 'shred-4' },
}

export default function Onboarding() {
  const t = useT()
  const nav = useNavigate()
  const lang = useStore((s) => s.lang)
  const existing = useStore((s) => s.profile)
  const [step, setStep] = useState(0)
  const [f, setF] = useState({
    name: existing.onboarded ? '' : existing.name, phone: '', age: 28, gender: 'female' as Gender, heightCm: 162, weightKg: 64,
    diet: 'veg' as Diet, level: 'beginner' as Level, goal: 'general' as Goal, parq: {} as Record<string, boolean>,
    guardianName: '', guardianPhone: '', guardianConsent: false,
  })
  const minor = f.age < 18
  const guardianOk = guardianValid(f.age, { name: f.guardianName, phone: f.guardianPhone, consent: f.guardianConsent })
  const flagged = Object.values(f.parq).some(Boolean)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))

  const finish = () => {
    const maintenance = bmr(f.gender, f.weightKg, f.heightCm, f.age) * 1.45
    const adj = f.goal === 'fat_loss' ? -450 : f.goal === 'weight_gain' || f.goal === 'bodybuilding' ? 350 : f.goal === 'transformation' ? -250 : 0
    const floor = f.gender === 'female' ? 1300 : 1600
    update((s) => {
      s.profile = {
        ...s.profile,
        name: f.name.trim() || 'Member', phone: f.phone, age: f.age, gender: f.gender, heightCm: f.heightCm, weightKg: f.weightKg,
        diet: f.diet, level: f.level, goal: f.goal, parq: f.parq, doctorFlag: flagged, onboarded: true,
        minor, guardian: minor ? { name: f.guardianName.trim(), phone: f.guardianPhone.trim(), consentAt: new Date().toISOString() } : undefined,
        programmeId: PROGRAMME_FOR[f.goal][f.level],
        targetKcal: Math.max(floor, Math.round((maintenance + adj) / 50) * 50),
        targetProtein: Math.round(f.weightKg * (f.goal === 'general' ? 1.4 : 1.8)),
      }
      s.body = [{ date: new Date().toISOString().slice(0, 10), weightKg: f.weightKg }]
      s.workouts = []
      s.meals = []
      s.checkins = []
      s.consents = createConsents({ healthConsent: false })
      s.inbox = []
      s.threads = (s.threads ?? []).filter((x) => x.memberId !== 'me')
      s.dietPlans = (s.dietPlans ?? []).filter((x) => x.memberId !== 'me')
      s.stories = (s.stories ?? []).filter((x) => x.memberId !== 'me')
      s.challenges = s.challenges.map((c) => ({ ...c, joinedOn: undefined, doneDays: 0, lastCheck: undefined, log: [] }))
      s.aiPlans = s.aiPlans.filter((p) => p.memberId !== 'me')
    })
    nav('/')
  }

  const steps = [t('onb.step1'), t('onb.step2'), t('onb.step3'), t('onb.step4')]
  const canNext = step !== 0 || (f.name.trim().length > 1 && guardianOk)

  return (
    <div className="onb">
      <aside className="onb-side">
        <div className="row"><div className="brand-mark" style={{ background: 'var(--volt-ink)', color: 'var(--volt)' }}>F</div><div className="brand-name">FitCognix</div></div>
        <div>
          <div className="display">{t('onb.welcome')}</div>
          <p style={{ marginTop: 16, fontSize: 16, fontWeight: 500, maxWidth: 380 }}>{t('onb.tagline')}</p>
        </div>
        <div className="small" style={{ fontWeight: 600 }}>Vidyanagar · Gokul Road · Saptapur</div>
      </aside>

      <main className="onb-main">
        <div className="steps">{steps.map((s, n) => <i key={s} className={n <= step ? 'on' : ''} />)}</div>
        <div className="eyebrow">{step + 1} / 4</div>
        <h1 className="h1" style={{ margin: '6px 0 24px' }}>{steps[step]}</h1>

        {step === 0 && (
          <div className="grid g2">
            <label className="field" style={{ gridColumn: '1 / -1' }}><span className="label">{t('onb.name')}</span><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Akshata Bellad" autoFocus /></label>
            <label className="field"><span className="label">{t('onb.phone')}</span><input className="input" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+91 98450 12345" /></label>
            <label className="field"><span className="label">{t('onb.age')}</span><input className="input" type="number" min={12} max={90} value={f.age} onChange={(e) => set('age', +e.target.value)} /></label>
            <label className="field"><span className="label">{t('onb.height')}</span><input className="input" type="number" value={f.heightCm} onChange={(e) => set('heightCm', +e.target.value)} /></label>
            <label className="field"><span className="label">{t('onb.weight')}</span><input className="input" type="number" step="0.1" value={f.weightKg} onChange={(e) => set('weightKg', +e.target.value)} /></label>
            <div className="field"><span className="label">{t('onb.gender')}</span>
              <div className="row">{(['female', 'male', 'other'] as Gender[]).map((g) => <button key={g} className={`chip ${f.gender === g ? 'on' : ''}`} onClick={() => set('gender', g)}>{t(`onb.${g}` as TKey)}</button>)}</div>
            </div>
            <div className="field"><span className="label">{t('onb.diet')}</span>
              <div className="row wrap">{([['veg', 'common.veg'], ['egg', 'common.egg'], ['nonveg', 'common.nonveg'], ['vegan', 'common.vegan']] as [Diet, TKey][]).map(([d, k]) => <button key={d} className={`chip ${f.diet === d ? 'on' : ''}`} onClick={() => set('diet', d)}>{t(k)}</button>)}</div>
            </div>
            {minor && (
              <div className="card" style={{ gridColumn: '1 / -1', borderColor: 'var(--warn)' }}>
                <div className="card-title mb"><ShieldAlert /> {t('onb.guardian')}</div>
                <p className="small muted" style={{ marginTop: 0 }}>Members under 18 need a parent’s or guardian’s consent and train only with a coach present. {t('onb.minorNote')}</p>
                <div className="grid g2">
                  <label className="field"><span className="label">{t('onb.guardianName')}</span><input className="input" value={f.guardianName} onChange={(e) => set('guardianName', e.target.value)} placeholder="Sunita Bellad" /></label>
                  <label className="field"><span className="label">{t('onb.guardianPhone')}</span><input className="input" inputMode="tel" value={f.guardianPhone} onChange={(e) => set('guardianPhone', e.target.value)} placeholder="+91 98450 12345" /></label>
                </div>
                <label className="consent-row mt-s"><input type="checkbox" checked={f.guardianConsent} onChange={(e) => set('guardianConsent', e.target.checked)} /><span>{t('onb.guardianConsent')}</span></label>
                {!guardianOk && <div className="small faint">Guardian name, a 10-digit phone number and the consent tick are needed to continue.</div>}
              </div>
            )}
          </div>
        )}

        {step === 1 && (
          <>
            <p className="muted mb">{t('onb.goalQ')}</p>
            <div className="goal-grid">
              {GOALS.map(({ g, icon: Icon }) => (
                <button key={g} className={`goal-opt ${f.goal === g ? 'on' : ''}`} onClick={() => set('goal', g)}>
                  <Icon strokeWidth={1.7} />
                  <span className="h3">{t(`goal.${g}` as TKey)}</span>
                </button>
              ))}
            </div>
            <div className="label mt">{t('onb.level')}</div>
            <div className="row">{(['beginner', 'intermediate', 'advanced'] as Level[]).map((l) => <button key={l} className={`chip ${f.level === l ? 'on' : ''}`} onClick={() => set('level', l)}>{t(`onb.${l}` as TKey)}</button>)}</div>
          </>
        )}

        {step === 2 && (
          <>
            <p className="muted">{t('onb.healthQ')}</p>
            <div className="mt">
              {PARQ.map((q) => (
                <div className="q-row" key={q}>
                  <span>{t(`parq.${q}` as TKey)}</span>
                  <div className="seg">
                    <button className={f.parq[q] === false ? 'on' : ''} onClick={() => set('parq', { ...f.parq, [q]: false })}>{t('onb.no')}</button>
                    <button className={f.parq[q] ? 'on' : ''} onClick={() => set('parq', { ...f.parq, [q]: true })}>{t('onb.yes')}</button>
                  </div>
                </div>
              ))}
            </div>
            {flagged && <div className="note bad mt"><ShieldAlert /><div>{t('onb.doctor')}</div></div>}
          </>
        )}

        {step === 3 && (
          <div className="stack">
            {(Object.keys(LANG_LABEL) as Lang[]).map((l) => (
              <button key={l} className={`goal-opt ${lang === l ? 'on' : ''}`} style={{ flexDirection: 'row', alignItems: 'center' }} onClick={() => update((s) => { s.lang = l })}>
                <span className="num" style={{ fontSize: 28, width: 46 }}>{l.toUpperCase()}</span>
                <span className="h3">{LANG_LABEL[l]}</span>
                {lang === l && <Check style={{ marginLeft: "auto" }} />}
              </button>
            ))}
          </div>
        )}

        {step === 3 && <p className="small faint mt">{t('onb.agree')} <Link to="/terms" style={{ textDecoration: 'underline' }}>{t('nav.terms')}</Link> · <Link to="/privacy" style={{ textDecoration: 'underline' }}>{t('nav.privacy')}</Link></p>}
        <div className="row between" style={{ marginTop: 32 }}>
          <button className="btn ghost" disabled={step === 0} onClick={() => setStep(step - 1)}><ArrowLeft /> {t('common.back')}</button>
          {step < 3
            ? <button className="btn primary lg" disabled={!canNext} onClick={() => setStep(step + 1)}>{t('common.continue')} <ArrowRight /></button>
            : <button className="btn primary lg" onClick={finish}>{t('onb.finish')} <ArrowRight /></button>}
        </div>
      </main>
    </div>
  )
}
