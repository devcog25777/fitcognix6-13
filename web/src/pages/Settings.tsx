import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Cpu, Database, Download, FileText, RotateCcw, ShieldCheck, Trash2, UserRound } from 'lucide-react'
import { getState, resetDemo, update, useStore, usePhotos } from '../lib/store'
import { LANG_LABEL, useT, type TKey } from '../lib/i18n'
import { Modal, PageHead, Seg, Switch, toast } from '../components/ui'
import { CONSENT_KEYS } from '../lib/community'
import { downloadText, fmtDate, today } from '../lib/util'
import type { ConsentKey, Lang } from '../lib/types'

export default function Settings() {
  const t = useT()
  const nav = useNavigate()
  const s = useStore((x) => x)
  const [p, setP] = useState({ name: s.profile.name, phone: s.profile.phone, targetKcal: s.profile.targetKcal, targetProtein: s.profile.targetProtein, waterGoal: s.profile.waterGoal })
  return (
    <div>
      <PageHead eyebrow="Account" title={t('nav.settings')} />
      <div className="grid g12">
        <div className="card span-7">
          <div className="card-title mb"><UserRound /> Profile & targets</div>
          <div className="grid g2">
            <label className="field"><span className="label">{t('onb.name')}</span><input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
            <label className="field"><span className="label">{t('onb.phone')}</span><input className="input" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} /></label>
            <label className="field"><span className="label">Daily calories</span><input className="input" type="number" step={50} value={p.targetKcal} onChange={(e) => setP({ ...p, targetKcal: +e.target.value })} /></label>
            <label className="field"><span className="label">Daily protein (g)</span><input className="input" type="number" value={p.targetProtein} onChange={(e) => setP({ ...p, targetProtein: +e.target.value })} /></label>
            <label className="field"><span className="label">Water goal (glasses)</span><input className="input" type="number" min={4} max={16} value={p.waterGoal} onChange={(e) => setP({ ...p, waterGoal: +e.target.value })} /></label>
          </div>
          <button className="btn primary mt" onClick={() => { update((x) => { Object.assign(x.profile, p) }); toast('Saved') }}>{t('common.save')}</button>
        </div>
        <div className="card span-5">
          <div className="card-title mb">App</div>
          <div className="stack">
            <div className="row between"><span>{t('common.language')}</span><Seg<Lang> value={s.lang} onChange={(l) => update((x) => { x.lang = l })} options={(Object.keys(LANG_LABEL) as Lang[]).map((l) => ({ v: l, label: LANG_LABEL[l] }))} /></div>
            <div className="row between"><span>{t('common.theme')}</span><Seg value={s.theme} onChange={(v) => update((x) => { x.theme = v })} options={[{ v: 'dark', label: 'Dark' }, { v: 'light', label: 'Light' }]} /></div>
          </div>
          <div className="divider" />
          <Link to="/settings/ai" className="row between" style={{ padding: '6px 0' }}><span className="row"><Cpu size={18} /> AI providers & failover</span><ArrowRight size={16} /></Link>
        </div>
        <PrivacyCentre />
        <div className="card span-5">
          <div className="card-title mb"><Database /> Demo data</div>
          <div className="stack">
            <button className="btn" onClick={() => { update((x) => { x.profile.onboarded = false }); nav('/welcome') }}>Run onboarding as a new member</button>
            <button className="btn danger" onClick={() => { if (confirm('Reset all demo data on this device?')) { resetDemo(); toast('Demo data restored') } }}><RotateCcw /> Reset demo data</button>
          </div>
        </div>
      </div>
    </div>
  )
}

const CONSENT_INFO: Record<ConsentKey, string> = {
  health: 'Health questionnaire, measurements and device sync (steps, sleep, resting heart rate). Withdrawing deletes device data.',
  photos: 'Progress photos and before/after photos in success stories you choose to share. Withdrawing takes your story photos down.',
  ai: 'Sending your questions and the minimum context to the AI coach provider. Off = no AI coach, plan drafts or food-photo logging.',
  marketing: 'Offers, discounts and studio promotions on WhatsApp, push and in-app. Service messages still reach you.',
}

/** DPDP-style privacy centre: per-purpose consent, data download, account deletion. */
function PrivacyCentre() {
  const t = useT()
  const nav = useNavigate()
  const consents = useStore((x) => x.consents)
  const profile = useStore((x) => x.profile)
  const photos = usePhotos()
  const [del, setDel] = useState(false)
  const [typed, setTyped] = useState('')

  const set = (k: ConsentKey, v: boolean) => {
    update((x) => {
      x.consents![k] = { granted: v, at: new Date().toISOString() }
      if (k === 'health') { x.healthConsent = v; if (!v) x.wearables = [] }
      if (k === 'photos' && !v) x.stories?.forEach((st) => { if (st.memberId === 'me') st.consent.photos = false })
      if (k === 'marketing' && !v) x.inbox = x.inbox?.filter((n) => n.kind !== 'broadcast' || n.read)
    })
    toast(v ? 'Consent recorded' : k === 'health' ? 'Consent withdrawn — device data deleted' : 'Consent withdrawn')
  }

  const exportData = () => {
    const s = getState()
    const mine = {
      exportedAt: new Date().toISOString(),
      notice: 'Your FitCognix data (DPDP Act 2023, right to access). Demo export from this device.',
      profile: s.profile, consents: s.consents, membership: s.membership, payments: s.payments,
      workouts: s.workouts, meals: s.meals, water: s.water, body: s.body, readiness: s.readiness, wearables: s.wearables, formSessions: s.formSessions,
      classesBooked: s.classes.filter((c) => c.booked.includes('me') || c.waitlist.includes('me')).map((c) => ({ id: c.id, title: c.title, weekday: c.weekday, time: c.time })),
      challenges: s.challenges.filter((c) => c.joinedOn), events: (s.events ?? []).filter((e) => e.going.includes('me') || e.waitlist.includes('me')).map((e) => ({ id: e.id, title: e.title, date: e.date })),
      stories: (s.stories ?? []).filter((x) => x.memberId === 'me'), messages: (s.threads ?? []).filter((x) => x.memberId === 'me'), coachChat: s.chat,
      aiPlans: s.aiPlans.filter((p) => p.memberId === 'me'), dietitianPlans: (s.dietPlans ?? []).filter((p) => p.memberId === 'me'), notifications: s.inbox, referral: s.referral,
      progressPhotos: photos.map((p) => ({ date: p.date, label: p.label, image: p.dataUrl })),
    }
    downloadText(`fitcognix-my-data-${today()}.json`, JSON.stringify(mine, null, 2), 'application/json')
    toast('Your data is downloading')
  }

  return (
    <div className="card span-7">
      <div className="card-title mb"><ShieldCheck /> {t('priv.title')}</div>
      <p className="muted small" style={{ marginTop: 0 }}>Choose what FitCognix may use your data for. You can change these any time; each change is recorded with the date. In this demo everything stays in this browser.</p>
      {CONSENT_KEYS.map((k) => (
        <div key={k} className="row between" style={{ padding: '10px 0', borderBottom: '1px solid var(--line)', alignItems: 'flex-start', gap: 16 }}>
          <span className="grow"><b style={{ fontWeight: 600 }}>{t(`priv.${k}` as TKey)}</b><span className="small faint" style={{ display: 'block' }}>{CONSENT_INFO[k]}{consents ? ` · ${consents[k].granted ? 'On' : 'Off'} since ${fmtDate(consents[k].at.slice(0, 10))}` : ''}</span></span>
          <Switch on={!!consents?.[k].granted} onChange={(v) => set(k, v)} label={t(`priv.${k}` as TKey)} />
        </div>
      ))}
      {profile.minor && profile.guardian && <div className="note mt"><ShieldCheck /><div>Guardian consent from <b>{profile.guardian.name}</b> ({profile.guardian.phone}) on {fmtDate(profile.guardian.consentAt.slice(0, 10))}. {t('onb.minorNote')}</div></div>}
      {profile.doctorFlag && <div className="note warn mt"><ShieldCheck />Your health questionnaire asked us to check with a doctor first. Your trainer can see this.</div>}
      <div className="row wrap mt">
        <button className="btn" onClick={exportData}><Download /> {t('priv.download')}</button>
        <button className="btn danger" onClick={() => { setTyped(''); setDel(true) }}><Trash2 /> {t('priv.delete')}</button>
      </div>
      <div className="row wrap mt small">
        <Link to="/privacy" className="row" style={{ gap: 6 }}><FileText size={14} /> {t('nav.privacy')}</Link>
        <Link to="/terms" className="row" style={{ gap: 6 }}><FileText size={14} /> {t('nav.terms')}</Link>
        <span className="faint">Grievance officer: privacy@fitcognix.in</span>
      </div>
      <Modal open={del} onClose={() => setDel(false)} title={t('priv.delete')}>
        <p>This deletes your profile, logs, measurements, photos, messages and plans. Your membership ends without a refund for unused days, and you’ll be signed out.</p>
        <p className="small muted">GST invoices are kept for 8 years because the law requires it, with your name and phone only. Everything else is erased or anonymised within 30 days.</p>
        <label className="field"><span className="label">Type DELETE to confirm</span><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></label>
        <div className="row mt">
          <button className="btn grow" onClick={() => setDel(false)}>{t('common.cancel')}</button>
          <button className="btn danger grow" disabled={typed.trim().toUpperCase() !== 'DELETE'} onClick={() => {
            resetDemo()
            update((x) => { x.profile.onboarded = false })
            setDel(false)
            nav('/welcome')
            toast('Account deleted')
          }}><Trash2 /> {t('priv.delete')}</button>
        </div>
      </Modal>
    </div>
  )
}
