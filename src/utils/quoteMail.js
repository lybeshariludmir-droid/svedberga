import { buildQuoteDecisionLinks } from './quotesStore'
import { readBranding } from './branding'

function formatMoney(value, currency = 'SEK'){
  const n = Number(value)
  if(!Number.isFinite(n)) return String(value || '-')
  return `${n.toFixed(2)} ${currency}`
}

export function buildQuoteEmailContent(quote){
  const branding = readBranding()
  const links = buildQuoteDecisionLinks(quote)
  const lines = Array.isArray(quote.lineItems) ? quote.lineItems : []
  const hasRows = lines.length > 0

  const rowsText = hasRows
    ? lines.map((row, idx) => {
        const qty = Number(row.qty || 0)
        const unitPrice = Number(row.unitPrice || 0)
        const total = qty * unitPrice
        return `${idx + 1}. ${row.name || 'Item'} | Qty: ${qty} | Unit: ${formatMoney(unitPrice, quote.currency || 'SEK')} | Total: ${formatMoney(total, quote.currency || 'SEK')}`
      }).join('\n')
    : 'No rows provided'

  const notes = String(quote.comments || '').trim()
  const imageLines = Array.isArray(quote.imageUrls) ? quote.imageUrls.filter(Boolean) : []

  const subject = `Quote ${quote.quoteNo || quote.id} - ${quote.clientName || ''}`.trim()
  const text = [
    `Hello ${quote.clientName || ''},`,
    '',
    `Quote: ${quote.title || 'Service quote'}`,
    `Amount: ${formatMoney(quote.amount, quote.currency || 'SEK')}`,
    `Valid until: ${quote.validUntil || '-'}`,
    '',
    'Quote lines:',
    rowsText,
    '',
    notes ? `Comments:\n${notes}` : 'Comments: -',
    '',
    imageLines.length > 0 ? `Illustration links:\n${imageLines.join('\n')}` : 'Illustration links: -',
    '',
    `Godkand: ${links.approve}`,
    `Refuzo: ${links.refuse}`,
    '',
    'You can click only once. Link is valid for 7 days.',
    '',
    branding.emailFooter
  ].join('\n')

  return { subject, text, links }
}
