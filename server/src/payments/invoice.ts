import { pdfDocument } from '../common/pdf'
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface Inv {
  invoiceNo: string | null; date: Date | null; seller: { name: string; gstin: string | null; address: string; branch: string }
  buyer: { name: string; phone: string | null; email: string | null; memberCode: string }; item: { name: string } | null
  sac: string; placeOfSupply: string; listPrice: number; discount: number; coupon: string | null
  taxable: number; cgst: number; sgst: number; igst: number; total: number; method: string | null; ref: string | null
}

/** Printable tax invoice (A4). Prices are GST-inclusive; SAC 999723 (health and fitness centre services). */
export function invoiceHtml(i: Inv) {
  const date = i.date ? new Date(i.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : ''
  const rows = [
    ['Taxable value', inr(i.taxable)],
    ...(i.igst ? [['IGST 18%', inr(i.igst)]] : [['CGST 9%', inr(i.cgst)], ['SGST 9%', inr(i.sgst)]]),
  ]
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Invoice ${esc(i.invoiceNo)}</title>
<style>body{font:14px/1.45 system-ui,sans-serif;color:#111;max-width:760px;margin:32px auto;padding:0 20px}h1{font-size:22px;margin:0}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{padding:8px;border-bottom:1px solid #ddd;text-align:left}td.r,th.r{text-align:right}.muted{color:#666}.grid{display:flex;justify-content:space-between;gap:24px;margin-top:20px}.tot td{font-weight:700;border-top:2px solid #111}@media print{button{display:none}}</style></head>
<body><div class="grid"><div><h1>Tax invoice</h1><div class="muted">${esc(i.invoiceNo)} · ${esc(date)}</div></div><div style="text-align:right"><strong>${esc(i.seller.name)}</strong><br>${esc(i.seller.address)}<br>GSTIN ${esc(i.seller.gstin ?? '—')}</div></div>
<div class="grid"><div><div class="muted">Billed to</div><strong>${esc(i.buyer.name)}</strong><br>Member ${esc(i.buyer.memberCode)}<br>${esc(i.buyer.phone ?? i.buyer.email ?? '')}</div><div style="text-align:right"><div class="muted">Place of supply</div>${esc(i.placeOfSupply)}</div></div>
<table><thead><tr><th>Description</th><th>SAC</th><th class="r">Amount</th></tr></thead><tbody>
<tr><td>${esc(i.item?.name ?? 'Membership')} — ${esc(i.seller.branch)}</td><td>${esc(i.sac)}</td><td class="r">${inr(i.listPrice)}</td></tr>
${i.discount ? `<tr><td>Discount${i.coupon ? ` (${esc(i.coupon)})` : ''}</td><td></td><td class="r">−${inr(i.discount)}</td></tr>` : ''}
${rows.map(([k, v]) => `<tr><td class="muted">${k}</td><td></td><td class="r muted">${v}</td></tr>`).join('')}
<tr class="tot"><td>Total (GST inclusive)</td><td></td><td class="r">${inr(i.total)}</td></tr></tbody></table>
<p class="muted">Paid via ${esc(i.method ?? 'online')} · Ref ${esc(i.ref ?? '—')}. This is a computer-generated invoice.</p>
<button onclick="print()">Print / Save PDF</button></body></html>`
}

/** The same GST invoice as a PDF file (Helvetica; ₹ printed as Rs.). */
export function invoicePdf(i: Inv) {
  const date = i.date ? new Date(i.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : ''
  const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const rows = [
    { d: `${i.item?.name ?? 'Membership'} - ${i.seller.branch}`, sac: i.sac, amt: money(i.listPrice) },
    ...(i.discount ? [{ d: `Discount${i.coupon ? ` (${i.coupon})` : ''}`, sac: '', amt: `-${money(i.discount)}` }] : []),
    { d: 'Taxable value', sac: '', amt: money(i.taxable) },
    ...(i.igst ? [{ d: 'IGST 18%', sac: '', amt: money(i.igst) }] : [{ d: 'CGST 9%', sac: '', amt: money(i.cgst) }, { d: 'SGST 9%', sac: '', amt: money(i.sgst) }]),
  ]
  return pdfDocument({
    title: 'Tax invoice', subtitle: `${i.invoiceNo ?? ''} - ${date}`,
    meta: [i.seller.name, i.seller.address, `GSTIN ${i.seller.gstin ?? '-'}`],
    lines: [['Billed to', `${i.buyer.name} - member ${i.buyer.memberCode}`], ['Contact', i.buyer.phone ?? i.buyer.email ?? '-'], ['Place of supply', i.placeOfSupply]],
    tables: [{ columns: [{ key: 'd', label: 'Description', width: 6 }, { key: 'sac', label: 'SAC', width: 1.5 }, { key: 'amt', label: 'Amount (Rs.)', width: 2, align: 'right' }], rows, totals: { d: 'Total (GST inclusive)', sac: '', amt: money(i.total) } }],
    footer: `Paid via ${i.method ?? 'online'} - ref ${i.ref ?? '-'}. Computer-generated invoice; no signature required.`,
  })
}
