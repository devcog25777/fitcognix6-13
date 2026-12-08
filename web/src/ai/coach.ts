import { FOOD_BY_ID } from '../data/foods'
import { PROG_BY_ID } from '../data/programmes'
import type { Lang, State } from '../lib/types'
import { addDays, bmi, iso, sum } from '../lib/util'
import { getConfig } from './config'
import { AllProvidersFailed, complete, type Attempt, type ChatMessage } from './router'
import { systemPrompt } from './safety'
import type { Task } from './providers'

export function memberContext(s: State) {
  const p = s.profile
  const latest = s.body[s.body.length - 1]
  return [
    `Name: ${p.name.split(' ')[0]}, ${p.age}, ${p.gender}, ${p.heightCm} cm, ${latest?.weightKg ?? p.weightKg} kg (BMI ${bmi(latest?.weightKg ?? p.weightKg, p.heightCm).toFixed(1)}).`,
    `Goal: ${p.goal.replace('_', ' ')}. Level: ${p.level}. Diet: ${p.diet}. Targets: ${p.targetKcal} kcal, ${p.targetProtein} g protein.`,
    `Programme: ${PROG_BY_ID[p.programmeId]?.name ?? 'none'}. Health questionnaire flagged: ${p.doctorFlag ? 'YES — keep advice conservative' : 'no'}.`,
  ].join('\n')
}

export interface WeekStats {
  sessions: number
  prevSessions: number
  minutes: number
  volumeKg: number
  prevVolumeKg: number
  avgKcal: number
  avgProtein: number
  loggedDays: number
  waterAvg: number
  weightNow: number
  weightPrev: number
  waistNow?: number
  waistPrev?: number
}

export function weekStats(s: State): WeekStats {
  const now = new Date()
  const from = iso(addDays(now, -6))
  const prevFrom = iso(addDays(now, -13))
  const inRange = (d: string, a: string, b: string) => d >= a && d <= b
  const t = iso(now)
  const prevTo = iso(addDays(now, -7))
  const vol = (logs: State['workouts']) => sum(logs.flatMap((w) => w.entries.flatMap((e) => e.sets.map((st) => st.kg * st.reps))))
  const cur = s.workouts.filter((w) => inRange(w.date, from, t))
  const prev = s.workouts.filter((w) => inRange(w.date, prevFrom, prevTo))
  const days = Array.from({ length: 7 }, (_, n) => iso(addDays(now, -n)))
  const perDay = days.map((d) => s.meals.filter((m) => m.date === d))
  const logged = perDay.filter((x) => x.length > 0)
  const kcal = logged.map((ms) => sum(ms.map((m) => (FOOD_BY_ID[m.foodId]?.kcal ?? 0) * m.qty)))
  const prot = logged.map((ms) => sum(ms.map((m) => (FOOD_BY_ID[m.foodId]?.p ?? 0) * m.qty)))
  const b = s.body
  return {
    sessions: cur.length,
    prevSessions: prev.length,
    minutes: sum(cur.map((w) => w.minutes)),
    volumeKg: Math.round(vol(cur)),
    prevVolumeKg: Math.round(vol(prev)),
    avgKcal: logged.length ? Math.round(sum(kcal) / logged.length) : 0,
    avgProtein: logged.length ? Math.round(sum(prot) / logged.length) : 0,
    loggedDays: logged.length,
    waterAvg: Math.round((sum(days.map((d) => s.water[d] ?? 0)) / 7) * 10) / 10,
    weightNow: b[b.length - 1]?.weightKg ?? s.profile.weightKg,
    weightPrev: b[b.length - 2]?.weightKg ?? s.profile.weightKg,
    waistNow: b[b.length - 1]?.waistCm,
    waistPrev: b[b.length - 2]?.waistCm,
  }
}

const OFFLINE: Record<Lang, { head: string; train: string; food: string; sleep: string; other: string }> = {
  en: {
    head: 'Offline coach (no AI provider reachable right now) —',
    train: 'Stick to your programme: add one rep or 2.5 kg when every set is clean. Leave 1–2 reps in the tank on compounds.',
    food: 'Build each plate around protein first — eggs, chicken, fish, paneer, dal or curd — then jowar/ragi or rice, then vegetables. Aim for your protein target daily.',
    sleep: 'Recovery: 7–8 hours of sleep, 8–10k steps on rest days, and 2.5–3 L of water.',
    other: 'Ask again in a minute, or add a free Gemini or Groq key in Settings → AI providers for full answers.',
  },
  hi: {
    head: 'ऑफ़लाइन कोच (अभी कोई AI प्रोवाइडर उपलब्ध नहीं) —',
    train: 'अपने प्रोग्राम पर टिके रहें: जब हर सेट साफ़ हो, तब एक रेप या 2.5 किग्रा बढ़ाएँ।',
    food: 'हर थाली में पहले प्रोटीन रखें — अंडा, चिकन, मछली, पनीर, दाल या दही — फिर ज्वार/रागी या चावल, फिर सब्ज़ी।',
    sleep: 'रिकवरी: 7–8 घंटे नींद, आराम के दिन 8–10 हज़ार कदम, 2.5–3 लीटर पानी।',
    other: 'एक मिनट बाद फिर पूछें, या सेटिंग्स → AI प्रोवाइडर में मुफ़्त Gemini या Groq की जोड़ें।',
  },
  kn: {
    head: 'ಆಫ್‌ಲೈನ್ ಕೋಚ್ (ಈಗ ಯಾವುದೇ AI ಪೂರೈಕೆದಾರರು ಲಭ್ಯವಿಲ್ಲ) —',
    train: 'ನಿಮ್ಮ ಕಾರ್ಯಕ್ರಮವನ್ನು ಪಾಲಿಸಿ: ಎಲ್ಲಾ ಸೆಟ್‌ಗಳು ಸರಿಯಾಗಿದ್ದಾಗ ಒಂದು ರೆಪ್ ಅಥವಾ 2.5 ಕೆ.ಜಿ ಹೆಚ್ಚಿಸಿ.',
    food: 'ಪ್ರತಿ ತಟ್ಟೆಯಲ್ಲಿ ಮೊದಲು ಪ್ರೋಟೀನ್ — ಮೊಟ್ಟೆ, ಕೋಳಿ, ಮೀನು, ಪನೀರ್, ಬೇಳೆ ಅಥವಾ ಮೊಸರು — ನಂತರ ಜೋಳ/ರಾಗಿ ಅಥವಾ ಅನ್ನ, ನಂತರ ತರಕಾರಿ.',
    sleep: 'ಚೇತರಿಕೆ: 7–8 ಗಂಟೆ ನಿದ್ರೆ, ವಿಶ್ರಾಂತಿ ದಿನ 8–10 ಸಾವಿರ ಹೆಜ್ಜೆ, 2.5–3 ಲೀಟರ್ ನೀರು.',
    other: 'ಒಂದು ನಿಮಿಷದ ನಂತರ ಮತ್ತೆ ಕೇಳಿ, ಅಥವಾ ಸೆಟ್ಟಿಂಗ್‌ಗಳು → AI ಪೂರೈಕೆದಾರರಲ್ಲಿ ಉಚಿತ Gemini ಅಥವಾ Groq ಕೀ ಸೇರಿಸಿ.',
  },
}

function offlineAnswer(lang: Lang, question: string) {
  const o = OFFLINE[lang]
  const q = question.toLowerCase()
  const parts = [o.head]
  if (/eat|food|diet|protein|meal|kcal|calor|खाना|डाइट|ಆಹಾರ|ಊಟ/.test(q)) parts.push(o.food)
  else if (/sleep|rest|sore|recover|नींद|ನಿದ್ರೆ/.test(q)) parts.push(o.sleep)
  else parts.push(o.train)
  parts.push(o.other)
  return parts.join('\n\n')
}

export interface AskResult { text: string; provider: string; model: string; attempts: Attempt[]; offline: boolean }

/** Thrown when the member has withdrawn AI-processing consent (Phase 6 privacy centre). */
export class AiConsentOff extends Error {
  constructor() { super('AI processing is switched off in Settings → Privacy centre.') }
}
export const aiConsented = (s: State) => s.consents?.ai.granted !== false

export async function ask(task: Task, s: State, messages: ChatMessage[], opts: { maxTokens?: number; temperature?: number } = {}): Promise<AskResult> {
  if (!aiConsented(s)) throw new AiConsentOff()
  const sys: ChatMessage = { role: 'system', content: systemPrompt(s.lang, memberContext(s)) }
  try {
    const r = await complete({ task, messages: [sys, ...messages], ...opts })
    return { text: r.text, provider: r.providerName, model: r.model, attempts: r.attempts, offline: false }
  } catch (e) {
    const attempts = e instanceof AllProvidersFailed ? e.attempts : []
    if (!getConfig().offlineFallback || task === 'vision') throw e
    const last = messages[messages.length - 1]
    const q = typeof last?.content === 'string' ? last.content : ''
    return { text: offlineAnswer(s.lang, q), provider: 'Offline coach', model: 'rules', attempts, offline: true }
  }
}

export function workoutPlanPrompt(s: State, days: number, minutes: number, equipment: string, focus: string) {
  const p = s.profile
  return `Write a ${days}-day-per-week training plan for me for the next 4 weeks. Sessions of about ${minutes} minutes. Equipment: ${equipment}. Extra focus: ${focus || 'none'}. My goal is ${p.goal.replace('_', ' ')} and I am ${p.level}.
Format: for each day a heading line "Day N — <focus>", then 4–6 lines "Exercise — sets×reps — rest". End with 3 short progression rules. Plain text, no markdown tables.`
}

export function dietPlanPrompt(_s: State, kcal: number, protein: number, diet: string, budget: string) {
  return `Write a one-day Indian meal plan I can repeat with swaps: ${kcal} kcal, at least ${protein} g protein, ${diet}. Budget: ${budget} per day. Use foods easy to find in Hubballi–Dharwad (jowar roti, ragi, idli, dal, sprouts, curd, paneer${diet === 'non-veg' ? ', eggs, chicken, fish' : diet === 'eggetarian' ? ', eggs' : ''}).
Format: Breakfast / Mid-morning / Lunch / Evening / Dinner, each with portions in cups, pieces or grams and approx kcal + protein. Then a line "Swaps:" with 4 swaps. Then a short grocery list for 7 days with quantities. Plain text.`
}

export function analysisPrompt(w: WeekStats, targetKcal: number, targetProtein: number) {
  return `Here is my last 7 days from the FitCognix app. Analyse it like a coach: what went well, what to fix, and 3 specific actions for next week. Max 150 words, bullet points.
- Training sessions: ${w.sessions} (previous week ${w.prevSessions}), ${w.minutes} minutes total
- Training volume: ${w.volumeKg} kg (previous week ${w.prevVolumeKg} kg)
- Food logged on ${w.loggedDays}/7 days; average ${w.avgKcal} kcal (target ${targetKcal}), ${w.avgProtein} g protein (target ${targetProtein})
- Water: ${w.waterAvg} glasses/day average
- Weight: ${w.weightPrev} → ${w.weightNow} kg${w.waistNow ? `; waist ${w.waistPrev} → ${w.waistNow} cm` : ''}`
}
