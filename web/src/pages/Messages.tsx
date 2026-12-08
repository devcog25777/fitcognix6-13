import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { PageHead } from '../components/ui'
import { ensureThread, staffName, staffTitle, ThreadView } from '../components/Thread'
import { unreadFor } from '../lib/community'
import { DIETITIANS } from '../data/community'
import { useT } from '../lib/i18n'
import { initials } from '../lib/util'

/** Member side: one thread with the assigned trainer and one with the studio dietitian. */
export default function Messages() {
  const t = useT()
  const profile = useStore((s) => s.profile)
  const threads = useStore((s) => s.threads ?? [])
  const staff = [profile.trainerId, DIETITIANS[0].id]
  const [sel, setSel] = useState(staff[0])
  useEffect(() => { staff.forEach((id) => ensureThread('me', id)) }, [profile.trainerId]) // eslint-disable-line react-hooks/exhaustive-deps
  const current = threads.find((x) => x.memberId === 'me' && x.staffId === sel)

  return (
    <div>
      <PageHead eyebrow="Your coaches" title={t('nav.messages')} />
      <div className="grid g12">
        <div className="card span-4 thread-list">
          {staff.map((id) => {
            const th = threads.find((x) => x.memberId === 'me' && x.staffId === id)
            const n = th ? unreadFor(th.messages, 'member') : 0
            return (
              <button key={id} className={`thread-row ${sel === id ? 'on' : ''}`} onClick={() => setSel(id)}>
                <span className="avatar">{initials(staffName(id))}</span>
                <span className="grow" style={{ minWidth: 0 }}><b style={{ fontWeight: n ? 700 : 600 }}>{staffName(id)}</b><span className="small faint" style={{ display: 'block' }}>{staffTitle(id)}</span></span>
                {n > 0 && <span className="count-badge">{n}</span>}
              </button>
            )
          })}
          <p className="small faint" style={{ padding: '10px 8px 0', margin: 0 }}>In this demo, switch to the Trainer or Dietitian role in the top bar to reply.</p>
        </div>
        <div className="card span-8">
          {current ? <ThreadView thread={current} side="member" title={staffName(sel)} subtitle={staffTitle(sel)} /> : <div className="empty">…</div>}
        </div>
      </div>
    </div>
  )
}
