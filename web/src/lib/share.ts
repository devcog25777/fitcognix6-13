// Phase 6: share cards. Draws a 1080×1080 card on a canvas, then shares it with the Web Share API
// (with the image where the browser supports file sharing), falling back to a WhatsApp link + PNG download.

export interface ShareCard {
  eyebrow: string
  big: string
  unit?: string
  line: string
  sub?: string
  name: string
}

const APP_URL = 'https://devcog25777.github.io/fitcognix6-13/'

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = w } else cur = next
  }
  if (cur) lines.push(cur)
  return lines
}

export function drawShareCard(c: ShareCard, canvas: HTMLCanvasElement = document.createElement('canvas')) {
  const S = 1080
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  // background
  ctx.fillStyle = '#0b0b0c'
  ctx.fillRect(0, 0, S, S)
  const g = ctx.createRadialGradient(S * 0.85, S * 0.1, 40, S * 0.85, S * 0.1, S * 0.9)
  g.addColorStop(0, 'rgba(212,255,58,0.28)')
  g.addColorStop(1, 'rgba(212,255,58,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  // grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'
  ctx.lineWidth = 2
  for (let x = 90; x < S; x += 90) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke() }
  // brand
  ctx.fillStyle = '#d4ff3a'
  ctx.fillRect(80, 80, 72, 72)
  ctx.fillStyle = '#0d0f04'
  ctx.font = '700 54px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillText('F', 101, 118)
  ctx.fillStyle = '#f2f1ec'
  ctx.font = '700 46px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'
  ctx.fillText('FITCOGNIX', 176, 118)
  // eyebrow
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#a9a8a1'
  ctx.font = '600 34px Inter, Arial, sans-serif'
  ctx.fillText(c.eyebrow.toUpperCase(), 80, 330)
  // big number
  ctx.fillStyle = '#d4ff3a'
  ctx.font = '700 300px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'
  ctx.fillText(c.big, 70, 610)
  if (c.unit) {
    const w = ctx.measureText(c.big).width
    ctx.font = '700 90px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'
    ctx.fillText(c.unit, 90 + w, 610)
  }
  // line
  ctx.fillStyle = '#f2f1ec'
  ctx.font = '600 56px Inter, Arial, sans-serif'
  wrap(ctx, c.line, S - 160).slice(0, 2).forEach((l, i) => ctx.fillText(l, 80, 720 + i * 68))
  if (c.sub) {
    ctx.fillStyle = '#a9a8a1'
    ctx.font = '500 36px Inter, Arial, sans-serif'
    wrap(ctx, c.sub, S - 160).slice(0, 2).forEach((l, i) => ctx.fillText(l, 80, 870 + i * 46))
  }
  // footer
  ctx.fillStyle = '#26262a'
  ctx.fillRect(80, 960, S - 160, 2)
  ctx.fillStyle = '#f2f1ec'
  ctx.font = '600 32px Inter, Arial, sans-serif'
  ctx.fillText(c.name, 80, 1012)
  ctx.fillStyle = '#a9a8a1'
  ctx.textAlign = 'right'
  ctx.fillText('Hubballi · Dharwad', S - 80, 1012)
  ctx.textAlign = 'left'
  return canvas
}

export const shareText = (c: ShareCard) => `${c.eyebrow}: ${c.big}${c.unit ?? ''} — ${c.line}. Training with FitCognix, Hubballi–Dharwad. ${APP_URL}`
export const whatsappLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`

export async function cardBlob(c: ShareCard): Promise<Blob | null> {
  const canvas = drawShareCard(c)
  return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'))
}

export type ShareOutcome = 'shared' | 'shared-text' | 'cancelled' | 'fallback'

/** Web Share with the image when possible; otherwise returns 'fallback' so the UI offers WhatsApp + download. */
export async function shareCard(c: ShareCard): Promise<ShareOutcome> {
  const text = shareText(c)
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  try {
    const blob = await cardBlob(c)
    if (blob && nav.share && nav.canShare) {
      const file = new File([blob], 'fitcognix.png', { type: 'image/png' })
      if (nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], text, title: 'FitCognix' })
        return 'shared'
      }
    }
    if (nav.share) {
      await nav.share({ text, title: 'FitCognix', url: APP_URL })
      return 'shared-text'
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'cancelled'
  }
  return 'fallback'
}

export async function downloadCard(c: ShareCard) {
  const blob = await cardBlob(c)
  if (!blob) return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'fitcognix-share.png'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
