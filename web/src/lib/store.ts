import { useSyncExternalStore } from 'react'
import { createSeed, withLiveModes } from '../data/seed'
import { LIBRARY } from '../data/library'
import { createCoupons, createFranchise, createReferral, hydrateTransfers } from '../data/franchise'
import { createBroadcasts, createConsents, createDietPlans, createEvents, createInbox, createStories, createThreads, SCAN_WEEKS } from '../data/community'
import type { Photo, State } from './types'

const KEY = 'fitcognix:state'
const PHOTO_KEY = 'fitcognix:photos'

/** Phase 5 (multi-branch) and coupon / referral data arrive in older saves without a reset. */
function withPhase5(s: State): State {
  if (!s.franchise) {
    s.franchise = createFranchise()
    hydrateTransfers(s.franchise, s.roster)
  }
  if (!s.coupons) s.coupons = createCoupons()
  if (!s.referral) s.referral = createReferral()
  return withPhase6(s)
}

/** Phase 6 (community, messaging, notifications, privacy, dietitian) arrives in older saves without a reset. */
function withPhase6(s: State): State {
  if (!s.stories) {
    s.stories = createStories()
    // older saves: give Rahul's seeded monthly scans muscle mass and visceral fat
    if (s.profile.id === 'me' && s.body.length === 11 && !s.body.some((b) => b.muscleKg)) {
      s.body = s.body.map((b, n) => (SCAN_WEEKS[n] ? { ...b, ...SCAN_WEEKS[n] } : b))
    }
  }
  if (!s.events) s.events = createEvents()
  if (!s.threads) s.threads = createThreads()
  if (!s.inbox) s.inbox = createInbox()
  if (!s.broadcasts) s.broadcasts = createBroadcasts()
  if (!s.consents) s.consents = createConsents(s)
  if (!s.dietPlans) s.dietPlans = createDietPlans()
  s.challenges = s.challenges.map((c) => (c.templateId ? c : { ...c, templateId: c.id }))
  return s
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as State
      if (s.version === 4) {
        // Phase 3 additions arrive in older saves without a reset.
        if (!s.library) s.library = structuredClone(LIBRARY)
        // Phase 4: live video classes
        if (!s.classes.some((c) => c.mode)) s.classes = withLiveModes(s.classes)
        return withPhase5(s)
      }
    }
  } catch {
    /* corrupted state falls through to a fresh seed */
  }
  const seed = withPhase5(createSeed())
  localStorage.setItem(KEY, JSON.stringify(seed))
  return seed
}

let state: State = load()
const listeners = new Set<() => void>()

export function getState() {
  return state
}

export function update(fn: (draft: State) => void) {
  const next = structuredClone(state)
  fn(next)
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    console.warn('FitCognix: localStorage is full')
  }
  listeners.forEach((l) => l())
}

export function resetDemo() {
  state = withPhase5(createSeed())
  localStorage.setItem(KEY, JSON.stringify(state))
  localStorage.removeItem(PHOTO_KEY)
  photos = []
  listeners.forEach((l) => l())
  photoListeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state))
}

let photos: Photo[] = JSON.parse(localStorage.getItem(PHOTO_KEY) || '[]')
const photoListeners = new Set<() => void>()
export function usePhotos() {
  return useSyncExternalStore(
    (l) => { photoListeners.add(l); return () => photoListeners.delete(l) },
    () => photos,
  )
}
export function setPhotos(next: Photo[]) {
  try {
    localStorage.setItem(PHOTO_KEY, JSON.stringify(next))
    photos = next
    photoListeners.forEach((l) => l())
    return true
  } catch {
    return false
  }
}
