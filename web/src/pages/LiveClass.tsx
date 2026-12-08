import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Clock, Mic, MicOff, Radio, ShieldCheck, Users, Video } from 'lucide-react'
import { PageHead } from '../components/ui'
import { useStore } from '../lib/store'
import { TRAINER_BY_ID } from '../data/seed'
import { LIVE_DOMAIN, MODE_LABEL, demoRoomName, joinUrl, liveWindow } from '../lib/live'
import { addDays, iso, weekdayIdx } from '../lib/util'

/** Start of this week's occurrence of a weekly slot, on the device clock. */
function occurrence(weekday: number, time: string) {
  const monday = addDays(new Date(), -weekdayIdx())
  const d = addDays(monday, weekday)
  const [h, m] = time.split(':').map(Number)
  d.setHours(h, m, 0, 0)
  return { start: d, weekStart: iso(monday) }
}
const hm = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })

export default function LiveClass() {
  const { id = '' } = useParams()
  const [qs] = useSearchParams()
  const host = qs.get('host') === '1'
  const cls = useStore((s) => s.classes.find((c) => c.id === id))
  const profile = useStore((s) => s.profile)
  const [now, setNow] = useState(() => new Date())
  const [joined, setJoined] = useState(false)
  const [demoOverride, setDemoOverride] = useState(false)
  const [embedFailed, setEmbedFailed] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const api = useRef<any>(null)
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t) }, [])

  const occ = useMemo(() => (cls ? occurrence(cls.weekday, cls.time) : null), [cls])
  const win = cls && occ ? liveWindow(occ.start, cls.minutes, now) : null
  const room = cls && occ ? demoRoomName(cls.id, occ.weekStart) : ''
  const trainer = cls ? TRAINER_BY_ID[cls.trainerId] : null
  const seat = !!cls && (host || cls.booked.includes('me'))
  const name = host ? `${trainer?.name ?? 'Coach'} (coach)` : profile.name
  const url = cls ? joinUrl(LIVE_DOMAIN, room, { displayName: name, host, subject: cls.title }) : ''

  useEffect(() => {
    if (!joined || !box.current || !cls) return
    let disposed = false
    const s = document.createElement('script')
    s.src = `https://${LIVE_DOMAIN}/external_api.js`
    s.async = true
    s.onload = () => {
      if (disposed || !box.current) return
      const J = (window as any).JitsiMeetExternalAPI
      if (!J) { setEmbedFailed(true); return }
      api.current = new J(LIVE_DOMAIN, {
        roomName: room, parentNode: box.current, width: '100%', height: '100%',
        userInfo: { displayName: name },
        configOverwrite: { subject: cls.title, startWithAudioMuted: !host, prejoinConfig: { enabled: true }, fileRecordingsEnabled: false, liveStreamingEnabled: false, transcription: { enabled: false } },
        interfaceConfigOverwrite: { SHOW_JITSI_WATERMARK: false },
      })
      api.current.addListener('readyToClose', () => setJoined(false))
    }
    s.onerror = () => setEmbedFailed(true)
    document.body.appendChild(s)
    return () => { disposed = true; api.current?.dispose?.(); api.current = null; s.remove() }
  }, [joined, room, name, host, cls])

  if (!cls || !occ || !win) return <div className="empty">Class not found. <Link to="/classes">Back to classes</Link></div>
  const mode = cls.mode ?? 'studio'
  const open = win.state === 'open' || demoOverride

  return (
    <div>
      <PageHead eyebrow={`${MODE_LABEL[mode]} · ${host ? 'You are hosting' : 'Live class'}`} title={cls.title}>
        <Link className="btn ghost" to={host ? '/trainer' : '/classes'}><ArrowLeft /> Back</Link>
      </PageHead>
      <div className="grid g12">
        <div className="span-8">
          <div className="live-stage" ref={box}>
            {!joined && (
              <div className="live-cover">
                <Radio size={34} />
                {mode === 'studio' ? <div>This class is studio-only.</div>
                  : !seat ? <div>Book the class to get the live link.</div>
                  : win.state === 'ended' && !demoOverride ? <div>This class has ended.</div>
                  : !open ? (
                    <div className="stack" style={{ alignItems: 'center' }}>
                      <div>The room opens at <b>{hm(win.opensAt)}</b>, 15 minutes before class.</div>
                      <button className="btn ghost sm" onClick={() => setDemoOverride(true)}>Demo: open the room now</button>
                    </div>
                  ) : (
                    <div className="stack" style={{ alignItems: 'center' }}>
                      <div>{host ? 'Members can join from 15 minutes before start.' : 'You join with your mic muted. Camera is up to you.'}</div>
                      <button className="btn primary lg" onClick={() => setJoined(true)}><Video /> {host ? 'Start the class' : 'Join live class'}</button>
                    </div>
                  )}
              </div>
            )}
          </div>
          {joined && embedFailed && <div className="note warn mt">The video room could not load here. <a href={url} target="_blank" rel="noreferrer">Open it in a new tab</a>.</div>}
          {joined && <div className="row mt"><button className="btn" onClick={() => setJoined(false)}>Leave</button><a className="btn ghost" href={url} target="_blank" rel="noreferrer">Open in new tab</a></div>}
        </div>
        <div className="span-4 stack">
          <div className="card stack">
            <div className="card-title">Class</div>
            <div className="row muted"><Clock size={16} /> {hm(occ.start)} · {cls.minutes} min · room open {hm(win.opensAt)}–{hm(win.closesAt)}</div>
            <div className="row muted"><Users size={16} /> {trainer?.name} · {cls.booked.length}/{cls.capacity} booked{mode === 'hybrid' ? ` · also in ${cls.room}` : ''}</div>
            <div className="row muted">{host ? <Mic size={16} /> : <MicOff size={16} />} {host ? 'You start unmuted as host.' : 'Mic muted on join; unmute to talk to the coach.'}</div>
          </div>
          <div className="note"><ShieldCheck /><div><b>Private room.</b> The link is only given to booked members and the coach, and only during the class window. Recording and streaming are off. Joining marks your attendance.</div></div>
          <div className="note"><Video /><div>Video by Jitsi Meet (free, open source). Studios can switch to their own Jitsi server with one setting (<code>LIVE_DOMAIN</code>).</div></div>
          <div className="note warn"><ShieldCheck /><div>Exercise at your own pace and stop if anything hurts. Clear space around you before class starts.</div></div>
        </div>
      </div>
    </div>
  )
}
