import type { Diet } from '../data/foods'
import type { Goal, Level } from '../data/programmes'

export type Lang = 'en' | 'hi' | 'kn'
/** `admin` is the studio owner (sees every branch); `manager` runs one branch (Phase 5); `dietitian` reads food logs and writes diet plans (Phase 6). */
export type Role = 'member' | 'trainer' | 'dietitian' | 'manager' | 'admin'
export type Gender = 'male' | 'female' | 'other'
export type MealSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner'

export interface Profile {
  id: string
  name: string
  phone: string
  gender: Gender
  age: number
  heightCm: number
  weightKg: number
  goal: Goal
  level: Level
  diet: Diet
  parq: Record<string, boolean>
  doctorFlag: boolean
  onboarded: boolean
  memberCode: string
  branchId: string
  joined: string
  programmeId: string
  trainerId: string
  targetKcal: number
  targetProtein: number
  waterGoal: number
  /** Phase 6: under-18 members need a guardian's consent; AI diet plans are trainer-approved only. */
  minor?: boolean
  guardian?: Guardian
}

export interface Guardian { name: string; phone: string; consentAt: string }

export interface SetEntry { reps: number; kg: number }
export interface WorkoutLog {
  id: string
  date: string
  programmeId: string
  dayName: string
  minutes: number
  entries: { ex: string; sets: SetEntry[] }[]
}

export interface MealLog { id: string; date: string; slot: MealSlot; foodId: string; qty: number }

export interface BodyEntry {
  date: string
  weightKg: number
  waistCm?: number
  neckCm?: number
  hipCm?: number
  chestCm?: number
  armCm?: number
  thighCm?: number
  /** Phase 6, from a body-composition scan — optional, only when measured */
  muscleKg?: number
  /** Visceral fat rating (scan scale, 1–59; 1–12 healthy) — optional, only when measured */
  visceralFat?: number
}

export interface Photo { id: string; date: string; label: string; dataUrl: string }

export type ClassType = 'Yoga' | 'Zumba' | 'Dance' | 'Karate' | 'Kickboxing' | 'CrossFit' | 'HIIT' | 'Cardio' | 'PT'
export interface ClassSession {
  id: string
  type: ClassType
  title: string
  trainerId: string
  weekday: number
  time: string
  minutes: number
  capacity: number
  booked: string[]
  waitlist: string[]
  room: string
  /** studio | online | hybrid — online/hybrid classes have a live video room (Phase 4) */
  mode?: import('./live').ClassMode
}

export interface Trainer { id: string; name: string; speciality: string; branchId: string; rating: number; years: number }
export interface Branch { id: string; name: string; city: string }

export interface Plan { id: string; name: string; months: number; price: number; kind: 'membership' | 'pt'; sessions?: number; perks: string[] }
export interface Payment { id: string; date: string; planId: string; amount: number; method: string; ref: string; status: 'paid' | 'failed'; invoiceNo: string; listPrice?: number; discount?: number; coupon?: string; branchId?: string }
export interface Membership { planId: string; start: string; end: string; status: 'active' | 'frozen' | 'expired'; frozenFrom?: string; frozenDays?: number; ptLeft: number; extendedDays?: number }

export interface RosterMember {
  id: string
  name: string
  phone: string
  gender: Gender
  goal: Goal
  planId: string
  joined: string
  expires: string
  lastVisit: string
  visits30: number
  trainerId: string
  branchId: string
  due: number
  startWeight: number
  currentWeight: number
  programmeId?: string
  targetKcal?: number
  targetProtein?: number
}

export interface AIPlan {
  id: string
  kind: 'workout' | 'diet'
  memberId: string
  title: string
  content: string
  createdAt: string
  provider: string
  review: 'pending' | 'approved' | 'changes'
  /** Set when the plan was assigned from the plan library */
  templateId?: string
  reviewer?: string
  note?: string
}

export interface ChatMsg { role: 'user' | 'assistant'; text: string; ts: string; provider?: string; flags?: string[] }
export interface SessionNote { id: string; trainerId: string; memberId: string; date: string; kind: string; notes: string }
export interface Challenge { id: string; days: number; title: string; metric: string; joinedOn?: string; doneDays: number; lastCheck?: string; /** Phase 6: template it came from and the dates checked off */ templateId?: string; log?: string[] }

export interface ReadinessCheckin { date: string; sleepH: number; soreness: number; energy: number; stress: number }
export interface ProgressReport { id: string; date: string; provider: string; text: string; score: number; shared?: boolean }

export interface State {
  version: number
  role: Role
  lang: Lang
  theme: 'dark' | 'light'
  profile: Profile
  workouts: WorkoutLog[]
  meals: MealLog[]
  water: Record<string, number>
  body: BodyEntry[]
  classes: ClassSession[]
  membership: Membership
  payments: Payment[]
  roster: RosterMember[]
  aiPlans: AIPlan[]
  chat: ChatMsg[]
  sessions: SessionNote[]
  challenges: Challenge[]
  checkins: string[]
  branchId: string
  /** Daily readiness check-ins (Phase 3). Optional so v4 saves keep working. */
  readiness?: ReadinessCheckin[]
  /** AI-written progress reports (Phase 3). */
  reports?: ProgressReport[]
  /** Trainer-approved plan library (Phase 3). Seeded from data/library.ts when missing. */
  library?: import('../data/library').PlanTemplate[]
  /** Consent to process health data (DPDP). Device sync only runs while this is true. */
  healthConsent?: boolean
  /** Camera form-check sessions (Phase 4) */
  formSessions?: FormSessionLog[]
  /** Daily device data (Health Connect / Apple Health / file import) */
  wearables?: import('./wearables').WearableDay[]
  /** Phase 5: branches, staff, payroll, transfers, franchise onboarding. Seeded when missing. */
  franchise?: import('../data/franchise').FranchiseState
  /** Discount coupons (admin-managed; applied at checkout) */
  coupons?: Coupon[]
  /** Member referral programme */
  referral?: Referral
  /** Phase 6: community, messaging, notifications, privacy, dietitian */
  stories?: SuccessStory[]
  events?: GroupEvent[]
  threads?: Thread[]
  inbox?: InboxItem[]
  broadcasts?: Broadcast[]
  consents?: Consents
  dietPlans?: DietitianPlan[]
}

// ---------- Phase 6 ----------
export type ConsentKey = 'health' | 'photos' | 'ai' | 'marketing'
export type Consents = Record<ConsentKey, { granted: boolean; at: string }>

export interface SuccessStory {
  id: string
  memberId: string
  name: string
  branchId: string
  goal: string
  weeks: number
  beforeKg: number
  afterKg: number
  quote: string
  beforeImg?: string
  afterImg?: string
  /** Member consents, recorded when they submit */
  consent: { photos: boolean; quote: boolean; at: string }
  status: 'pending' | 'approved' | 'rejected'
  reviewer?: string
  reviewNote?: string
  createdAt: string
  cheers: number
}

export type EventKind = 'run' | 'trek' | 'yoga' | 'cycle' | 'social'
export interface GroupEvent {
  id: string
  kind: EventKind
  title: string
  date: string
  time: string
  place: string
  mapQuery: string
  branchId: string
  hostId: string
  capacity: number
  going: string[]
  waitlist: string[]
  level: string
  notes: string
}

export interface ThreadMsg { id: string; from: 'member' | 'staff'; text: string; ts: string; read: boolean; flags?: string[] }
/** One conversation per member–staff pair (trainer or dietitian). */
export interface Thread { id: string; memberId: string; staffId: string; messages: ThreadMsg[] }

export type InboxKind = 'broadcast' | 'message' | 'class' | 'renewal' | 'challenge' | 'plan' | 'event'
export interface InboxItem { id: string; ts: string; kind: InboxKind; title: string; body: string; link?: string; read: boolean }

export type Segment = 'all' | 'branch' | 'expiring7' | 'inactive14' | 'classBookers'
export type NotifyChannel = 'push' | 'whatsapp' | 'inapp'
export interface Broadcast {
  id: string
  title: string
  body: string
  segment: Segment
  branchId: string
  channels: NotifyChannel[]
  promo: boolean
  createdAt: string
  createdBy: string
  scheduledFor?: string
  status: 'scheduled' | 'sent' | 'cancelled'
  sentAt?: string
  audience: number
  delivered?: Partial<Record<NotifyChannel, number>>
  opened?: number
}

export interface DietitianPlan {
  id: string
  memberId: string
  dietitianId: string
  title: string
  kcal: number
  protein: number
  content: string
  createdAt: string
  active: boolean
}

export interface Coupon { code: string; kind: 'percent' | 'flat'; value: number; validTill: string; maxUses: number; used: number; plans: string[]; active: boolean; branchId?: string }
export interface ReferralInvite { id: string; name: string; phone: string; date: string; status: 'invited' | 'joined' | 'rewarded' }
export interface Referral { code: string; rewardDays: number; invites: ReferralInvite[] }

export interface FormSessionLog {
  id: string
  date: string
  exercise: import('./formEngine').FormExerciseId
  reps: number
  goodReps: number
  avgTempoS: number | null
  holdS: number
  topFault: string | null
}
