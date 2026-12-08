/**
 * Food photo logging: prompt, parsing and food-database matching for the vision chain.
 * Pure functions (no Nest, no network) so they are unit-tested directly.
 *
 * Every number that comes back is an approximate estimate from a photo. Items matched to the
 * FitCognix food database use the database's values per serving × the estimated servings; items
 * that are not in the database keep the model's own estimate, sanity-checked.
 */
import type { Lang } from '../ai/safety'

export interface PhotoFood {
  id: string
  name: string
  nameHi?: string | null
  nameKn?: string | null
  serving: string
  kcal: number
  protein: number
  carbs: number
  fat: number
}

export interface RawItem {
  name?: unknown
  foodId?: unknown
  servings?: unknown
  portion?: unknown
  grams?: unknown
  kcal?: unknown
  protein?: unknown
  carbs?: unknown
  fat?: unknown
  confidence?: unknown
}

export type Confidence = 'high' | 'medium' | 'low'

export interface PhotoItem {
  /** What the model called it (English). */
  name: string
  /** Display name: the database name (localised when available) or the model's name. */
  displayName: string
  /** Food database id when matched, otherwise null (logged as a custom item). */
  foodId: string | null
  matched: boolean
  /** How the match was made: the model picked a database id, a name match, or none. */
  matchedBy: 'model' | 'name' | null
  /** Servings of the database item (its `serving` unit); 1 for custom items. */
  servings: number
  /** Database serving unit, e.g. "1 medium", or the model's portion description. */
  serving: string
  /** Estimated portion as described by the model, e.g. "1 medium dosa (~150 g)". */
  portion: string
  grams: number | null
  kcal: number
  protein: number
  carbs: number
  fat: number
  /** 0–1 */
  confidence: number
  confidenceLevel: Confidence
  estimate: true
  label: string
}

export const ESTIMATE_LABEL: Record<Lang, string> = {
  en: 'Approximate estimate',
  hi: 'अनुमानित मान',
  kn: 'ಅಂದಾಜು ಮೌಲ್ಯ',
}

export const PHOTO_DISCLAIMER: Record<Lang, string> = {
  en: 'Estimated from a photo — portions, oil and ghee are hard to see, so treat these numbers as approximate. Check each item before you log it. This is not medical or dietary advice.',
  hi: 'फ़ोटो से अनुमान — मात्रा, तेल और घी फ़ोटो में ठीक से नहीं दिखते, इसलिए इन संख्याओं को अनुमान ही मानें। लॉग करने से पहले हर आइटम जाँच लें। यह चिकित्सा या आहार संबंधी सलाह नहीं है।',
  kn: 'ಫೋಟೋದಿಂದ ಅಂದಾಜು — ಪ್ರಮಾಣ, ಎಣ್ಣೆ ಮತ್ತು ತುಪ್ಪ ಫೋಟೋದಲ್ಲಿ ಸರಿಯಾಗಿ ಕಾಣುವುದಿಲ್ಲ, ಆದ್ದರಿಂದ ಈ ಸಂಖ್ಯೆಗಳನ್ನು ಅಂದಾಜು ಎಂದೇ ಪರಿಗಣಿಸಿ. ಲಾಗ್ ಮಾಡುವ ಮೊದಲು ಪ್ರತಿಯೊಂದನ್ನು ಪರಿಶೀಲಿಸಿ. ಇದು ವೈದ್ಯಕೀಯ ಅಥವಾ ಆಹಾರ ಸಲಹೆ ಅಲ್ಲ.',
}

export const NO_FOOD: Record<Lang, string> = {
  en: 'No food found in this photo. Try a closer, well-lit shot of the plate.',
  hi: 'इस फ़ोटो में खाना नहीं मिला। प्लेट की पास से, अच्छी रोशनी में फ़ोटो लें।',
  kn: 'ಈ ಫೋಟೋದಲ್ಲಿ ಆಹಾರ ಕಂಡುಬಂದಿಲ್ಲ. ತಟ್ಟೆಯ ಹತ್ತಿರದ, ಬೆಳಕಿರುವ ಫೋಟೋ ತೆಗೆಯಿರಿ.',
}

/** Instructions for the vision model. The food list lets it pick database ids and servings directly. */
export function buildPhotoPrompt(foods: PhotoFood[], note?: string): string {
  const list = foods.map((f) => `${f.id} | ${f.name} | ${f.serving}`).join('\n')
  return [
    'Identify the foods and drinks in this photo of a meal. The member is in Karnataka, India, so expect South and North Indian home and restaurant food.',
    'For each distinct item estimate the portion actually on the plate.',
    'If the item is in the FitCognix food list below, set "foodId" to its id and "servings" to how many of that list serving are on the plate (0.25 steps). Otherwise set "foodId" to null and estimate the nutrition yourself.',
    'Always fill kcal, protein, carbs and fat (grams) for the portion on the plate, and a "confidence" from 0 to 1 for how sure you are of the dish and the portion.',
    'Only describe the food. Do not give health, medical or diet advice, and do not comment on the person.',
    'Reply with JSON only, no prose, in exactly this shape:',
    '{"items":[{"name":"Masala dosa","foodId":"masala-dosa","servings":1,"portion":"1 medium dosa (~150 g)","grams":150,"kcal":287,"protein":6,"carbs":41,"fat":11,"confidence":0.8}]}',
    'If there is no food in the photo, reply {"items":[]}.',
    note ? `The member says: "${note.replace(/"/g, "'").slice(0, 200)}"` : '',
    '',
    'FitCognix food list (id | name | serving):',
    list,
  ].filter((l) => l !== '').join('\n')
}

/** Pulls the JSON object out of a model reply (handles ```json fences and chatter around it). */
export function parsePhotoReply(text: string): RawItem[] {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim()
  const candidates: string[] = []
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1))
  const aStart = cleaned.indexOf('[')
  const aEnd = cleaned.lastIndexOf(']')
  if (aStart >= 0 && aEnd > aStart) candidates.push(cleaned.slice(aStart, aEnd + 1))
  for (const c of candidates) {
    try {
      const v = JSON.parse(c) as unknown
      if (Array.isArray(v)) return v.filter(isObj) as RawItem[]
      if (isObj(v)) {
        const items = (v as { items?: unknown; foods?: unknown }).items ?? (v as { foods?: unknown }).foods
        if (Array.isArray(items)) return items.filter(isObj) as RawItem[]
      }
    } catch {
      /* try the next candidate */
    }
  }
  throw new Error('The vision model did not return the expected JSON')
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN
  return Number.isFinite(n) ? n : null
}
const r1 = (n: number) => Math.round(n * 10) / 10
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const quarter = (n: number) => clamp(Math.round(n * 4) / 4, 0.25, 20)

/** Common names and spellings the models use → words in the database names. */
const ALIASES: Record<string, string> = {
  roti: 'chapati', chapathi: 'chapati', phulka: 'chapati', fulka: 'chapati', paratha: 'paratha', parotta: 'paratha',
  dahi: 'curd', yogurt: 'curd', yoghurt: 'curd', majjige: 'buttermilk', chaas: 'buttermilk',
  dal: 'dal', daal: 'dal', dhal: 'dal', sambhar: 'sambar', saaru: 'rasam',
  rice: 'rice', chawal: 'rice', anna: 'rice', biriyani: 'biryani', briyani: 'biryani',
  chutni: 'chutney', vadai: 'vada', wada: 'vada', bonda: 'vada', idly: 'idli', dosai: 'dosa', dose: 'dosa',
  jolada: 'jowar', jowari: 'jowar', avalakki: 'poha', chitranna: 'lemon', chana: 'chole', chickpea: 'chole', chickpeas: 'chole',
  kheer: 'payasa', payasam: 'payasa', tea: 'chai', omelet: 'omelette', omlette: 'omelette', bhindi: 'bhindi', okra: 'bhindi',
}
const STOP = new Set(['with', 'and', 'the', 'a', 'of', 'in', 'style', 'plain', 'fresh', 'homemade', 'home', 'made', 'indian', 'south', 'north', 'bowl', 'plate', 'piece', 'pieces', 'cup'])

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[()/,.&+-]/g, ' ')
    .split(/\s+/)
    .map((t) => (t.length > 3 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t))
    .map((t) => ALIASES[t] ?? t)
    .filter((t) => t.length > 1 && !STOP.has(t))
}

/** Best database match for a dish name, or null when nothing is close enough. */
export function matchFood(name: string, foods: PhotoFood[]): PhotoFood | null {
  const q = new Set(tokens(name))
  if (!q.size) return null
  let best: { f: PhotoFood; score: number } | null = null
  for (const f of foods) {
    const ft = new Set([...tokens(f.name), ...tokens(f.id)])
    let hit = 0
    for (const t of q) if (ft.has(t)) hit++
    if (!hit) continue
    // Share of the query found in the food, weighted against long food names that only share one word.
    const score = hit / q.size - 0.05 * Math.max(0, ft.size - hit)
    if (!best || score > best.score) best = { f, score }
  }
  return best && best.score >= 0.5 ? best.f : null
}

const level = (c: number): Confidence => (c >= 0.75 ? 'high' : c >= 0.5 ? 'medium' : 'low')

/** Turns raw model items into checked, database-matched estimates. */
export function normaliseItems(raw: RawItem[], foods: PhotoFood[], lang: Lang): PhotoItem[] {
  const byId = new Map(foods.map((f) => [f.id, f]))
  const out: PhotoItem[] = []
  for (const it of raw.slice(0, 12)) {
    const name = typeof it.name === 'string' ? it.name.trim().slice(0, 80) : ''
    const wanted = typeof it.foodId === 'string' ? byId.get(it.foodId.trim()) : undefined
    const nameMatch = !wanted && name ? matchFood(name, foods) : null
    const f = wanted ?? nameMatch
    if (!name && !f) continue
    const grams = num(it.grams)
    const portion = typeof it.portion === 'string' ? it.portion.trim().slice(0, 80) : ''
    let confidence = clamp(num(it.confidence) ?? 0.5, 0, 1)
    if (f) {
      const servings = quarter(num(it.servings) ?? 1)
      if (!wanted) confidence = Math.min(confidence, 0.7) // matched on name only
      const local = lang === 'hi' ? f.nameHi : lang === 'kn' ? f.nameKn : null
      out.push({
        name: name || f.name, displayName: local || f.name, foodId: f.id, matched: true, matchedBy: wanted ? 'model' : 'name',
        servings, serving: f.serving, portion: portion || `${servings} × ${f.serving}`, grams: grams && grams > 0 ? Math.round(grams) : null,
        kcal: Math.round(f.kcal * servings), protein: r1(f.protein * servings), carbs: r1(f.carbs * servings), fat: r1(f.fat * servings),
        confidence: r1(confidence * 10) / 10, confidenceLevel: level(confidence), estimate: true, label: ESTIMATE_LABEL[lang],
      })
      continue
    }
    // Not in the database: keep the model's numbers, within sane limits for one plate item.
    const protein = clamp(num(it.protein) ?? 0, 0, 150)
    const carbs = clamp(num(it.carbs) ?? 0, 0, 300)
    const fat = clamp(num(it.fat) ?? 0, 0, 150)
    const fromMacros = protein * 4 + carbs * 4 + fat * 9
    let kcal = clamp(num(it.kcal) ?? fromMacros, 0, 2500)
    // If kcal and the macros disagree by a lot, trust the macros (the kcal is usually the guess).
    if (fromMacros > 0 && Math.abs(kcal - fromMacros) / fromMacros > 0.35) kcal = fromMacros
    confidence = Math.min(confidence, 0.6)
    out.push({
      name, displayName: name, foodId: null, matched: false, matchedBy: null, servings: 1, serving: portion || '1 portion', portion: portion || '1 portion',
      grams: grams && grams > 0 ? Math.round(grams) : null, kcal: Math.round(kcal), protein: r1(protein), carbs: r1(carbs), fat: r1(fat),
      confidence: r1(confidence * 10) / 10, confidenceLevel: level(confidence), estimate: true, label: ESTIMATE_LABEL[lang],
    })
  }
  return out
}

export function sumItems(items: PhotoItem[]) {
  const t = items.reduce((a, i) => ({ kcal: a.kcal + i.kcal, protein: a.protein + i.protein, carbs: a.carbs + i.carbs, fat: a.fat + i.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 })
  return { kcal: Math.round(t.kcal), protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat) }
}

export const IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

/** Sniffs the real type from the first bytes so a renamed file can't slip through. */
export function sniffImage(buf: Buffer): string | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp'
  return null
}
