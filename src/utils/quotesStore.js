import { readScopedJson, writeScopedJson } from './tenantStorage'

const STORAGE_KEY_QUOTES = 'sved_quotes'

function nowIso(){
  return new Date().toISOString()
}

function addDaysIso(baseIso, days){
  const d = new Date(baseIso || nowIso())
  d.setDate(d.getDate() + days)
  return d.toISOString()
}

function isExpired(quote){
  if(!quote?.expiresAt) return false
  return new Date(quote.expiresAt).getTime() < Date.now()
}

function normalizeQuote(quote){
  const q = { ...quote }
  q.status = String(q.status || 'draft').toLowerCase()

  if(q.status === 'sent' && isExpired(q)){
    q.status = 'refused'
    q.decidedAt = q.decidedAt || nowIso()
    q.decisionSource = q.decisionSource || 'system-expired'
  }

  return q
}

export function readQuotes(){
  try{
    const parsed = readScopedJson(STORAGE_KEY_QUOTES, [])
    const list = Array.isArray(parsed) ? parsed.map(normalizeQuote) : []
    writeScopedJson(STORAGE_KEY_QUOTES, list)
    return list
  }catch(_e){
    return []
  }
}

export function writeQuotes(quotes){
  const list = (Array.isArray(quotes) ? quotes : []).map(normalizeQuote)
  writeScopedJson(STORAGE_KEY_QUOTES, list)
  return list
}

export function createQuoteFromCustomer(customer, amount){
  const createdAt = nowIso()
  const sentAt = createdAt
  const expiresAt = addDaysIso(sentAt, 7)
  const token = `qt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

  return {
    id: 'q' + Date.now(),
    quoteNo: 'Q-' + Date.now().toString().slice(-6),
    title: `Quote for ${customer.name}`,
    clientName: customer.name,
    email: customer.email,
    amount,
    createdAt,
    validUntil: expiresAt.split('T')[0],
    sentAt,
    expiresAt,
    decisionToken: token,
    status: 'sent',
    decidedAt: null,
    decisionSource: null,
    refusalReason: '',
    convertedToOrderId: null
  }
}

export function buildQuoteDecisionLinks(quote){
  const base = `${window.location.origin}${window.location.pathname}`
  const id = encodeURIComponent(quote.id)
  const token = encodeURIComponent(quote.decisionToken || '')
  return {
    approve: `${base}?quoteId=${id}&quoteToken=${token}&quoteAction=approve`,
    refuse: `${base}?quoteId=${id}&quoteToken=${token}&quoteAction=refuse`
  }
}

export function applyQuoteDecisionFromLink({ quoteId, quoteToken, quoteAction, refusalReason = '' }){
  const action = String(quoteAction || '').toLowerCase()
  if(!quoteId || !quoteToken || !['approve', 'refuse'].includes(action)){
    return { ok: false, reason: 'invalid_link' }
  }

  const quotes = readQuotes()
  const idx = quotes.findIndex(q => q.id === quoteId)
  if(idx < 0) return { ok: false, reason: 'not_found' }

  const quote = quotes[idx]
  if(String(quote.decisionToken || '') !== String(quoteToken || '')){
    return { ok: false, reason: 'invalid_token' }
  }

  if(quote.status !== 'sent'){
    return { ok: false, reason: 'already_final', quote }
  }

  if(isExpired(quote)){
    const expired = {
      ...quote,
      status: 'refused',
      decidedAt: quote.decidedAt || nowIso(),
      decisionSource: 'system-expired'
    }
    quotes[idx] = expired
    writeQuotes(quotes)
    return { ok: false, reason: 'expired', quote: expired }
  }

  const updated = {
    ...quote,
    status: action === 'approve' ? 'approved' : 'refused',
    decidedAt: nowIso(),
    decisionSource: 'client-link',
    refusalReason: action === 'refuse' ? String(refusalReason || '').trim() : ''
  }

  quotes[idx] = updated
  writeQuotes(quotes)
  return { ok: true, quote: updated }
}

export function quoteStatusLabel(status){
  const s = String(status || '').toLowerCase()
  if(s === 'draft') return 'Draft'
  if(s === 'sent') return 'Sent'
  if(s === 'approved') return 'Godkand'
  if(s === 'refused') return 'Refused'
  if(s === 'cancelled') return 'Cancelled'
  if(s === 'converted') return 'Converted to Order'
  return status || 'Unknown'
}
