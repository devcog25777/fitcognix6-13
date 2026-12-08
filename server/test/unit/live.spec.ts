import { joinUrl, liveAccess, liveConfig, liveRoomName, liveWindow } from '../../src/classes/live'
import * as web from '../../../web/src/lib/live'

describe('live classes', () => {
  const start = new Date('2026-12-09T13:00:00Z')
  it('opens 15 min early and closes 15 min after the end', () => {
    expect(liveWindow(start, 60, new Date('2026-12-09T12:44:00Z')).state).toBe('early')
    expect(liveWindow(start, 60, new Date('2026-12-09T12:45:00Z')).state).toBe('open')
    expect(liveWindow(start, 60, new Date('2026-12-09T14:15:00Z')).state).toBe('open')
    expect(liveWindow(start, 60, new Date('2026-12-09T14:16:00Z')).state).toBe('ended')
  })
  it('room names are stable, unguessable and secret-dependent', () => {
    const a = liveRoomName('sess1', 'k1')
    expect(a).toBe(liveRoomName('sess1', 'k1'))
    expect(a).not.toBe(liveRoomName('sess2', 'k1'))
    expect(a).not.toBe(liveRoomName('sess1', 'k2'))
    expect(a).toMatch(/^FitCognix-[A-Za-z0-9]{20}$/)
  })
  it('defaults to free meet.jit.si and switches by env', () => {
    expect(liveConfig({}).domain).toBe('meet.jit.si')
    expect(liveConfig({ LIVE_DOMAIN: 'https://meet.fitcognix.in/' }).domain).toBe('meet.fitcognix.in')
  })
  it('join links mute members, keep recording off and match the web builder', () => {
    const u = joinUrl('meet.jit.si', 'FitCognix-abc', { displayName: 'Asha R', host: false, subject: 'Power Vinyasa' })
    expect(u.startsWith('https://meet.jit.si/FitCognix-abc#')).toBe(true)
    expect(u).toContain('config.startWithAudioMuted=true')
    expect(u).toContain('config.fileRecordingsEnabled=false')
    expect(u).toContain('config.liveStreamingEnabled=false')
    expect(u).toContain(`userInfo.displayName=${encodeURIComponent('"Asha R"')}`)
    expect(web.joinUrl('meet.jit.si', 'FitCognix-abc', { displayName: 'Asha R', host: false, subject: 'Power Vinyasa' })).toBe(u)
    expect(web.liveWindow(start, 45, new Date('2026-12-09T13:30:00Z'))).toEqual(liveWindow(start, 45, new Date('2026-12-09T13:30:00Z')))
  })
  it('only booked members and the class trainer or branch admins get in', () => {
    const base = { mode: 'online', cancelled: false, isClassTrainer: false, isStaffInBranch: false, bookingStatus: null as string | null }
    expect(liveAccess({ ...base, bookingStatus: 'BOOKED' })).toEqual({ ok: true, role: 'participant' })
    expect(liveAccess({ ...base, bookingStatus: 'ATTENDED' })).toEqual({ ok: true, role: 'participant' })
    expect(liveAccess({ ...base, isClassTrainer: true })).toEqual({ ok: true, role: 'host' })
    expect(liveAccess({ ...base, isStaffInBranch: true })).toEqual({ ok: true, role: 'host' })
    expect(liveAccess({ ...base, bookingStatus: 'WAITLISTED' }).ok).toBe(false)
    expect(liveAccess({ ...base, bookingStatus: 'CANCELLED' }).ok).toBe(false)
    expect(liveAccess({ ...base, mode: 'studio', bookingStatus: 'BOOKED' }).ok).toBe(false)
    expect(liveAccess({ ...base, cancelled: true, isClassTrainer: true }).ok).toBe(false)
  })
})
