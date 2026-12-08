import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BellRing, Settings2 } from 'lucide-react'
import { update, useStore } from '../lib/store'
import { PageHead, Seg } from '../components/ui'
import { InboxRow, openInbox } from '../components/Bell'
import { useT } from '../lib/i18n'

export default function Inbox() {
  const t = useT()
  const nav = useNavigate()
  const inbox = useStore((s) => s.inbox ?? [])
  const marketing = useStore((s) => s.consents?.marketing.granted ?? false)
  const [f, setF] = useState<'all' | 'unread'>('all')
  const list = f === 'unread' ? inbox.filter((n) => !n.read) : inbox
  const unread = inbox.filter((n) => !n.read).length
  return (
    <div>
      <PageHead eyebrow={`${unread} ${t('msg.unread')}`} title={t('inbox.title')}>
        <Seg value={f} onChange={setF} options={[{ v: 'all', label: 'All' }, { v: 'unread', label: 'Unread' }]} />
        <button className="btn" disabled={!unread} onClick={() => update((s) => { s.inbox?.forEach((n) => { n.read = true }) })}>{t('inbox.markAll')}</button>
      </PageHead>
      <div className="grid g12">
        <div className="card span-8">
          {list.length ? list.map((n) => <InboxRow key={n.id} n={n} onOpen={(x) => openInbox(x, nav)} />) : <div className="empty">{t('inbox.empty')}</div>}
        </div>
        <div className="card span-4">
          <div className="card-title mb"><BellRing /> How we reach you</div>
          <p className="small muted">Class changes, renewals, messages from your coaches and studio news arrive here, as a push notification on the phone app, and on WhatsApp if you opted in.</p>
          <p className="small muted">Offers and promotions: <b>{marketing ? 'on' : 'off'}</b>. Service messages (bookings, renewals, safety) always reach you.</p>
          <Link to="/settings" className="btn sm mt-s"><Settings2 /> Privacy centre</Link>
        </div>
      </div>
    </div>
  )
}
