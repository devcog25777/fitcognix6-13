import { useEffect, useState } from 'react'
import { Download, MessageCircle, Share2 } from 'lucide-react'
import { Modal, toast } from './ui'
import { downloadCard, drawShareCard, shareCard, shareText, whatsappLink, type ShareCard } from '../lib/share'
import { useT } from '../lib/i18n'

/** Share button: preview of the generated card, Web Share (with image when supported), WhatsApp link and PNG download. */
export function ShareButton({ card, label, className = 'btn sm' }: { card: ShareCard; label?: string; className?: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}><Share2 /> {label ?? t('com.share')}</button>
      {open && <ShareModal card={card} onClose={() => setOpen(false)} />}
    </>
  )
}

function ShareModal({ card, onClose }: { card: ShareCard; onClose: () => void }) {
  const t = useT()
  const [src, setSrc] = useState('')
  const [fallback, setFallback] = useState(false)
  useEffect(() => { setSrc(drawShareCard(card).toDataURL('image/png')) }, [card])
  const share = async () => {
    const r = await shareCard(card)
    if (r === 'shared' || r === 'shared-text') { toast('Shared'); onClose() }
    else if (r === 'fallback') { setFallback(true); toast('Sharing isn’t supported here — use WhatsApp or download') }
  }
  return (
    <Modal open onClose={onClose} title={t('com.share')}>
      {src ? <img src={src} alt="Share card preview" style={{ width: '100%', borderRadius: 8, border: '1px solid var(--line)', display: 'block' }} /> : <div className="empty">…</div>}
      <div className="row wrap mt">
        <button className="btn primary grow" onClick={share}><Share2 /> {t('com.share')}</button>
        <a className={`btn grow ${fallback ? 'primary' : ''}`} href={whatsappLink(shareText(card))} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a>
        <button className="btn" onClick={() => downloadCard(card)} aria-label="Download image"><Download /></button>
      </div>
      <p className="small faint mt-s">Only what you see on the card is shared. No photos or health data leave the app.</p>
    </Modal>
  )
}
