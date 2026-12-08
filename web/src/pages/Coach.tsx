import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUp, ClipboardCheck, Cpu, Loader2, Mic, MicOff, ShieldAlert, Trash2, Volume2, VolumeX } from 'lucide-react'
import { getState, useStore, update } from '../lib/store'
import { SPEECH_LOCALE, useT } from '../lib/i18n'
import { PageHead, Seg, toast } from '../components/ui'
import { AiConsentOff, aiConsented, analysisPrompt, ask, dietPlanPrompt, weekStats, workoutPlanPrompt, type AskResult } from '../ai/coach'
import { aiDietAllowed, dietPlanVisible } from '../lib/community'
import { detectRedFlags, FLAG_LABEL, safetyNote, type RedFlag } from '../ai/safety'
import { PROVIDER_BY_ID } from '../ai/providers'
import { fmtDate, today, uid } from '../lib/util'
import type { ChatMessage } from '../ai/router'
import { Rich } from '../components/Rich'
import type { Lang } from '../lib/types'

type Tab = 'chat' | 'plans' | 'review'

const STATUS_WORD: Record<string, string> = { auth: 'key rejected', no_credits: 'out of credits', rate_limited: 'rate-limited', error: 'error', unreachable: 'unreachable' }

const scriptLang = (text: string, fallback: Lang): Lang => (/[\u0C80-\u0CFF]/.test(text) ? 'kn' : /[\u0900-\u097F]/.test(text) ? 'hi' : fallback)

const SUGGEST: Record<string, string[]> = {
  en: ['What should I eat before a 6 am workout?', 'My knees hurt on squats, what can I change?', 'High-protein veg dinner under 500 kcal', 'How do I break a weight-loss plateau?'],
  hi: ['सुबह 6 बजे वर्कआउट से पहले क्या खाऊँ?', 'शाकाहारी हाई-प्रोटीन डिनर बताइए', 'वज़न कम होना रुक गया है, क्या करूँ?'],
  kn: ['ಬೆಳಿಗ್ಗೆ 6ಕ್ಕೆ ವ್ಯಾಯಾಮಕ್ಕೆ ಮೊದಲು ಏನು ತಿನ್ನಬೇಕು?', 'ಹೆಚ್ಚು ಪ್ರೋಟೀನ್ ಇರುವ ಸಸ್ಯಾಹಾರಿ ಊಟ ಹೇಳಿ', 'ತೂಕ ಇಳಿಕೆ ನಿಂತಿದೆ, ಏನು ಮಾಡಲಿ?'],
}

function Trace({ r }: { r: Pick<AskResult, 'attempts' | 'provider' | 'model' | 'offline'> }) {
  const failed = r.attempts.filter((a) => !a.ok)
  return (
    <div className="msg-meta">
      <Cpu size={12} />
      {failed.map((a) => <span key={a.provider} title={a.error} style={{ textDecoration: 'line-through' }}>{PROVIDER_BY_ID[a.provider]?.name} · {STATUS_WORD[a.status] ?? a.status}</span>)}
      <span>{r.provider}{r.model && r.model !== 'rules' ? ` · ${r.model}` : ''}</span>
    </div>
  )
}

function useSpeech(lang: string, onText: (t: string) => void) {
  const [listening, setListening] = useState(false)
  const recRef = useRef<any>(null)
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  const start = () => {
    if (!SR) { toast('Voice input is not supported in this browser'); return }
    const rec = new SR()
    rec.lang = lang
    rec.interimResults = false
    rec.onresult = (e: any) => onText(e.results[0][0].transcript)
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    recRef.current = rec
    rec.start()
    setListening(true)
  }
  const stop = () => { recRef.current?.stop(); setListening(false) }
  return { listening, start, stop, supported: !!SR }
}

function speak(text: string, lang: string) {
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, ''))
  u.lang = lang
  const v = window.speechSynthesis.getVoices().find((x) => x.lang === lang) ?? window.speechSynthesis.getVoices().find((x) => x.lang.startsWith(lang.slice(0, 2)))
  if (v) u.voice = v
  window.speechSynthesis.speak(u)
}

function Chat() {
  const t = useT()
  const chat = useStore((s) => s.chat)
  const lang = useStore((s) => s.lang)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [voice, setVoice] = useState(false)
  const [traces, setTraces] = useState<Record<number, AskResult>>({})
  const logRef = useRef<HTMLDivElement>(null)
  const sp = useSpeech(SPEECH_LOCALE[lang], (txt) => setInput(txt))

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' }) }, [chat.length, busy])

  const send = async (text = input) => {
    const q = text.trim()
    if (!q || busy) return
    setInput('')
    const flags = detectRedFlags(q)
    update((s) => { s.chat.push({ role: 'user', text: q, ts: new Date().toISOString(), flags }) })
    setBusy(true)
    try {
      const history: ChatMessage[] = getState().chat.slice(-10).map((m) => ({ role: m.role, content: m.text }))
      const r = await ask('chat', getState(), history, { maxTokens: 700 })
      const note = safetyNote(flags, scriptLang(q, lang))
      const idx = getState().chat.length
      setTraces((x) => ({ ...x, [idx]: r }))
      const text = r.offline && note ? '—' : r.text
      update((s) => { s.chat.push({ role: 'assistant', text, ts: new Date().toISOString(), provider: `${r.provider}${r.offline ? '' : ' · ' + r.model}`, flags: note ? flags : undefined }) })
      if (voice) speak(r.text, SPEECH_LOCALE[lang])
    } catch (e) {
      update((s) => { s.chat.push({ role: 'assistant', text: e instanceof AiConsentOff ? e.message : `Could not reach any AI provider. ${(e as Error).message}`, ts: new Date().toISOString(), provider: 'error' }) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card chat">
      <div className="row between" style={{ paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
        <span className="small faint">{t('coach.disclaimer')}</span>
        <div className="row" style={{ gap: 4 }}>
          <button className="btn ghost sm icon" title="Read replies aloud" aria-pressed={voice} onClick={() => setVoice(!voice)}>{voice ? <Volume2 /> : <VolumeX />}</button>
          <button className="btn ghost sm icon" title="Clear chat" onClick={() => update((s) => { s.chat = [] })}><Trash2 /></button>
        </div>
      </div>
      <div className="chat-log" ref={logRef}>
        {!chat.length && (
          <div className="stack" style={{ margin: 'auto 0', alignItems: 'flex-start' }}>
            <div className="display" style={{ fontSize: 40 }}>Ask your coach</div>
            <p className="muted" style={{ maxWidth: 480 }}>Answers use your goal, programme, food log and the studio’s rules. Your trainer sees flagged questions.</p>
            <div className="row wrap mt-s" style={{ gap: 6 }}>{(SUGGEST[lang] ?? SUGGEST.en).map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div>
          </div>
        )}
        {chat.map((m, n) => {
          const prevUser = m.role === 'assistant' ? chat[n - 1]?.text ?? '' : ''
          const note = m.role === 'assistant' && m.flags?.length ? safetyNote(m.flags as RedFlag[], scriptLang(prevUser, lang)) : null
          return (
            <div key={n} style={{ display: 'flex', flexDirection: 'column', alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
              {note && (
                <div className="note bad" style={{ maxWidth: '78%', marginBottom: 6 }}>
                  <ShieldAlert /><div><div className="small" style={{ fontWeight: 700, marginBottom: 2 }}>{(m.flags as RedFlag[]).map((f) => FLAG_LABEL[f]).join(' · ')}</div>{note}</div>
                </div>
              )}
              {!(note && m.text === '—') && <div className={`msg ${m.role === 'user' ? 'user' : 'bot'}`}>{m.role === 'user' ? m.text : <Rich text={m.text} />}</div>}
              {m.role === 'assistant' && (traces[n] ? <Trace r={traces[n]} /> : m.provider && <div className="msg-meta"><Cpu size={12} />{m.provider}</div>)}
            </div>
          )
        })}
        {busy && <div className="msg bot row"><Loader2 className="spin" size={16} /> thinking…</div>}
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send() }}>
        <button type="button" className={`btn icon ${sp.listening ? 'primary' : ''}`} onClick={sp.listening ? sp.stop : sp.start} title={sp.supported ? 'Speak' : 'Voice not supported here'} aria-label="Voice input">
          {sp.listening ? <MicOff /> : <Mic />}
        </button>
        <input className="input grow" value={input} onChange={(e) => setInput(e.target.value)} placeholder={sp.listening ? t('coach.listening') : t('coach.placeholder')} />
        <button className="btn primary icon" disabled={busy || !input.trim()} aria-label={t('common.send')}><ArrowUp /></button>
      </form>
    </div>
  )
}

function Plans() {
  const t = useT()
  const profile = useStore((s) => s.profile)
  const plans = useStore((s) => s.aiPlans)
  const [kind, setKind] = useState<'workout' | 'diet'>('workout')
  const [w, setW] = useState({ days: 4, minutes: 60, equipment: 'full gym', focus: '' })
  const [d, setD] = useState({ kcal: profile.targetKcal, protein: profile.targetProtein, diet: profile.diet === 'nonveg' ? 'non-veg' : profile.diet === 'egg' ? 'eggetarian' : profile.diet === 'vegan' ? 'vegan' : 'vegetarian', budget: '₹250' })
  const [busy, setBusy] = useState(false)
  const mine = plans.filter((p) => p.memberId === 'me' && (p.kind !== 'diet' || dietPlanVisible(profile, p))).slice().reverse()
  const dietBlocked = kind === 'diet' && !aiDietAllowed(profile)

  const run = async () => {
    if (dietBlocked) return
    setBusy(true)
    try {
      const s = getState()
      const prompt = kind === 'workout' ? workoutPlanPrompt(s, w.days, w.minutes, w.equipment, w.focus) : dietPlanPrompt(s, d.kcal, d.protein, d.diet, d.budget)
      const r = await ask('plan', s, [{ role: 'user', content: prompt }], { maxTokens: 1500 })
      update((x) => {
        x.aiPlans.push({
          id: uid('ap'), kind, memberId: 'me', createdAt: today(), provider: `${r.provider}${r.offline ? '' : ' · ' + r.model}`, review: 'pending', content: r.text,
          title: kind === 'workout' ? `${w.days}-day plan · ${w.minutes} min · ${w.equipment}` : `Diet plan · ${d.kcal} kcal · ${d.diet}`,
        })
      })
      toast('Draft saved · waiting for trainer review')
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid g12">
      <div className="card span-4" style={{ alignSelf: 'start' }}>
        <Seg value={kind} onChange={setKind} options={[{ v: 'workout', label: 'Workout plan' }, { v: 'diet', label: 'Diet plan' }]} />
        {kind === 'workout' ? (
          <div className="stack mt">
            <label className="field"><span className="label">Days per week</span><input className="input" type="number" min={2} max={6} value={w.days} onChange={(e) => setW({ ...w, days: +e.target.value })} /></label>
            <label className="field"><span className="label">Minutes per session</span><input className="input" type="number" min={20} max={120} step={5} value={w.minutes} onChange={(e) => setW({ ...w, minutes: +e.target.value })} /></label>
            <label className="field"><span className="label">Equipment</span>
              <select className="select" value={w.equipment} onChange={(e) => setW({ ...w, equipment: e.target.value })}><option>full gym</option><option>dumbbells only</option><option>home, no equipment</option><option>resistance bands</option></select></label>
            <label className="field"><span className="label">Extra focus (optional)</span><input className="input" placeholder="e.g. glutes, posture, cricket season" value={w.focus} onChange={(e) => setW({ ...w, focus: e.target.value })} /></label>
          </div>
        ) : (
          <div className="stack mt">
            <label className="field"><span className="label">Calories</span><input className="input" type="number" step={50} value={d.kcal} onChange={(e) => setD({ ...d, kcal: Math.max(1200, +e.target.value) })} /></label>
            <label className="field"><span className="label">Protein (g)</span><input className="input" type="number" value={d.protein} onChange={(e) => setD({ ...d, protein: +e.target.value })} /></label>
            <label className="field"><span className="label">Food preference</span>
              <select className="select" value={d.diet} onChange={(e) => setD({ ...d, diet: e.target.value })}><option>vegetarian</option><option>eggetarian</option><option>non-veg</option><option>vegan</option><option>Jain (no root vegetables)</option></select></label>
            <label className="field"><span className="label">Daily budget</span><input className="input" value={d.budget} onChange={(e) => setD({ ...d, budget: e.target.value })} /></label>
          </div>
        )}
        {dietBlocked && <div className="note warn mt"><ShieldAlert /><div>{t('onb.minorNote')}</div></div>}
        <button className="btn primary block lg mt" disabled={busy || dietBlocked} onClick={run}>{busy ? <><Loader2 className="spin" /> Writing draft…</> : 'Generate draft'}</button>
        <p className="small faint mt-s">Every AI plan is a draft until {profile.trainerId === 't-kiran' ? 'Kiran' : 'your trainer'} approves it.</p>
      </div>
      <div className="span-8 stack">
        {mine.map((p) => (
          <div key={p.id} className="card">
            <div className="row between wrap">
              <div><span className="tag">{p.kind}</span> <span className="h3" style={{ marginLeft: 6 }}>{p.title}</span></div>
              <span className={`tag ${p.review === 'approved' ? 'ok' : p.review === 'changes' ? 'bad' : 'warn'}`}>Reviewed by trainer: {p.review === 'approved' ? `approved · ${p.reviewer}` : p.review === 'changes' ? 'changes requested' : 'pending'}</span>
            </div>
            <div style={{ margin: '12px 0 0', lineHeight: 1.55, maxHeight: 360, overflow: 'auto' }}><Rich text={p.content} /></div>
            {p.note && <div className="note mt"><ClipboardCheck /><div><b>{p.reviewer}:</b> {p.note}</div></div>}
            <div className="msg-meta"><Cpu size={12} />{p.provider} · {fmtDate(p.createdAt)}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Review() {
  const state = useStore((s) => s)
  const stats = useMemo(() => weekStats(state), [state])
  const [res, setRes] = useState<AskResult | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      setRes(await ask('plan', getState(), [{ role: 'user', content: analysisPrompt(stats, state.profile.targetKcal, state.profile.targetProtein) }], { maxTokens: 600 }))
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const delta = (a: number, b: number, unit = '', invert = false) => {
    const d = Math.round((a - b) * 10) / 10
    const good = invert ? d < 0 : d > 0
    return <span className={`d ${d === 0 ? 'muted' : good ? 'up' : 'down'}`}>{d > 0 ? '+' : ''}{d}{unit} vs last week</span>
  }
  return (
    <div className="grid g12">
      <div className="span-12 grid g4">
        <div className="card kpi"><span className="eyebrow">Sessions</span><span className="v">{stats.sessions}</span>{delta(stats.sessions, stats.prevSessions)}</div>
        <div className="card kpi"><span className="eyebrow">Volume</span><span className="v">{(stats.volumeKg / 1000).toFixed(1)}<small className="faint" style={{ fontSize: 16 }}> t</small></span>{delta(stats.volumeKg / 1000, stats.prevVolumeKg / 1000, ' t')}</div>
        <div className="card kpi"><span className="eyebrow">Avg intake</span><span className="v">{stats.avgKcal}<small className="faint" style={{ fontSize: 16 }}> kcal</small></span><span className="d muted">{stats.avgProtein} g protein · {stats.loggedDays}/7 days logged</span></div>
        <div className="card kpi"><span className="eyebrow">Weight</span><span className="v">{stats.weightNow}<small className="faint" style={{ fontSize: 16 }}> kg</small></span>{delta(stats.weightNow, stats.weightPrev, ' kg', state.profile.goal !== 'weight_gain')}</div>
      </div>
      <div className="card span-12">
        <div className="card-head"><div className="card-title">Weekly analysis</div><button className="btn primary" disabled={busy} onClick={run}>{busy ? <><Loader2 className="spin" /> Analysing…</> : res ? 'Run again' : 'Analyse my week'}</button></div>
        {res ? (<><div style={{ lineHeight: 1.6 }}><Rich text={res.text} /></div><Trace r={res} /></>) : <p className="muted">Reads your last 7 days of sessions, food, water and measurements and writes a short coach review.</p>}
      </div>
    </div>
  )
}

export default function Coach() {
  const t = useT()
  const [tab, setTab] = useState<Tab>('chat')
  const aiOn = useStore((s) => aiConsented(s))
  return (
    <div>
      <PageHead eyebrow="EN · हिन्दी · ಕನ್ನಡ" title="Coach">
        <Seg<Tab> value={tab} onChange={setTab} options={[{ v: 'chat', label: 'Chat' }, { v: 'plans', label: 'Plan generator' }, { v: 'review', label: 'Weekly review' }]} />
        <Link to="/settings/ai" className="btn ghost sm"><Cpu /> Providers</Link>
      </PageHead>
      {!aiOn && <div className="note warn mb"><ShieldAlert /><div>{t('priv.aiOff')} <Link to="/settings" style={{ textDecoration: 'underline' }}>Change</Link> · You can still message your trainer in <Link to="/messages" style={{ textDecoration: 'underline' }}>Messages</Link>.</div></div>}
      {tab === 'chat' && <Chat />}
      {tab === 'plans' && <Plans />}
      {tab === 'review' && <Review />}
    </div>
  )
}
