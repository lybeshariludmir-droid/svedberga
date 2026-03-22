import React, { useEffect, useMemo, useState } from 'react'
import {
  quoteStatusLabel,
  readQuotes,
  writeQuotes
} from '../utils/quotesStore'
import { readEmailSettings, sendEmail, writeEmailSettings } from '../utils/emailDelivery'
import { buildQuoteEmailContent } from '../utils/quoteMail'

const STORAGE_KEY_ORDERS = 'sved_orders'

function statusBadgeColor(status){
  const s = String(status || '').toLowerCase()
  if(s === 'approved') return '#1b8f4b'
  if(s === 'sent') return '#1f78d1'
  if(s === 'refused') return '#c6382c'
  if(s === 'cancelled') return '#7b8b9b'
  if(s === 'converted') return '#6a4bcf'
  return '#7b8b9b'
}

export default function QuotesManager({ embedded = true, clientNameFilter = '' }){
  const [quotes, setQuotes] = useState(() => readQuotes())
  const [selectedId, setSelectedId] = useState(null)
  const [search, setSearch] = useState('')
  const [emailSettings, setEmailSettings] = useState(() => readEmailSettings())
  const [showEmailSettings, setShowEmailSettings] = useState(false)

  useEffect(() => {
    writeQuotes(quotes)
  }, [quotes])

  useEffect(() => {
    function refresh(){
      setQuotes(readQuotes())
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener('sved-quotes-updated', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('sved-quotes-updated', refresh)
    }
  }, [])

  const filtered = useMemo(() => {
    const term = search.toLowerCase().trim()
    return quotes.filter(q => {
      if(clientNameFilter && String(q.clientName || '').toLowerCase() !== String(clientNameFilter).toLowerCase()) return false
      if(!term) return true
      return [q.quoteNo, q.clientName, q.email, q.title, q.status].some(x => String(x || '').toLowerCase().includes(term))
    })
  }, [quotes, search, clientNameFilter])

  const selected = filtered.find(q => q.id === selectedId) || filtered[0] || null

  function patchQuote(id, patch){
    setQuotes(prev => prev.map(q => q.id === id ? { ...q, ...patch } : q))
  }

  function deleteQuote(id){
    if(!window.confirm('Delete this quote?')) return
    setQuotes(prev => prev.filter(q => q.id !== id))
  }

  function sendQuoteMail(quote){
    const content = buildQuoteEmailContent(quote)
    sendEmail({
      to: quote.email || '',
      subject: content.subject,
      text: content.text
    }).then(() => {
      alert('Quote email triggered successfully')
    }).catch(() => {
      alert('Failed to send quote email')
    })
  }

  function saveEmailSettings(){
    const saved = writeEmailSettings(emailSettings)
    setEmailSettings(saved)
    setShowEmailSettings(false)
  }

  function cancelOffer(quote){
    if(!window.confirm('Cancel this offer?')) return
    patchQuote(quote.id, { status: 'cancelled', decidedAt: new Date().toISOString(), decisionSource: 'admin-cancel' })
  }

  function convertToOrder(quote){
    if(String(quote.status || '').toLowerCase() !== 'approved'){
      alert('Only approved quotes can be converted to order')
      return
    }

    const order = {
      id: 'o' + Date.now(),
      orderNo: quote.quoteNo ? `ORD-${quote.quoteNo}` : '',
      title: quote.title || `Order - ${quote.clientName || ''}`,
      client: quote.clientName || '',
      email: quote.email || '',
      start: new Date().toISOString().slice(0, 16),
      end: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 16),
      status: 'live',
      color: 'green',
      billingStatus: 'not_invoiced',
      quoteId: quote.id,
      quoteNo: quote.quoteNo || ''
    }

    try{
      const raw = localStorage.getItem(STORAGE_KEY_ORDERS)
      const list = raw ? JSON.parse(raw) : []
      const safe = Array.isArray(list) ? list : []
      safe.push(order)
      localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(safe))
      patchQuote(quote.id, { status: 'converted', convertedToOrderId: order.id })
      alert('Quote converted to order')
    }catch(_e){
      alert('Failed to convert quote to order')
    }
  }

  return (
    <div className="orders-manager" style={embedded ? {padding:'10px 0 0 0'} : undefined}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
        <h3 style={{margin:0}}>Quotes</h3>
        <div style={{display:'flex',alignItems:'center',gap:10}}>
          <div style={{fontSize:12,color:'#5f7690'}}>Total: {filtered.length}</div>
          <button className="secondary" onClick={() => setShowEmailSettings(true)}>Email Settings</button>
        </div>
      </div>

      {showEmailSettings && (
        <div className="modal" onClick={() => setShowEmailSettings(false)}>
          <div className="modal-content" style={{maxWidth:560}} onClick={e => e.stopPropagation()}>
            <h3>Email Connection</h3>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
              <input placeholder="Sender name" value={emailSettings.senderName || ''} onChange={e => setEmailSettings(prev => ({ ...prev, senderName: e.target.value }))} />
              <input placeholder="Sender email" value={emailSettings.senderEmail || ''} onChange={e => setEmailSettings(prev => ({ ...prev, senderEmail: e.target.value }))} />
              <select value={emailSettings.deliveryMode || 'mailto'} onChange={e => setEmailSettings(prev => ({ ...prev, deliveryMode: e.target.value }))}>
                <option value="mailto">Mail app (default)</option>
                <option value="webhook">Direct via Webhook</option>
              </select>
              <input placeholder="Webhook URL (if using direct mode)" value={emailSettings.webhookUrl || ''} onChange={e => setEmailSettings(prev => ({ ...prev, webhookUrl: e.target.value }))} />
              <input placeholder="Webhook auth token (optional)" value={emailSettings.webhookAuthToken || ''} onChange={e => setEmailSettings(prev => ({ ...prev, webhookAuthToken: e.target.value }))} style={{gridColumn:'1 / -1'}} />
            </div>
            <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:10}}>
              <button className="secondary" onClick={() => setShowEmailSettings(false)}>Cancel</button>
              <button className="primary" onClick={saveEmailSettings}>Save</button>
            </div>
          </div>
        </div>
      )}

      <div style={{display:'flex',gap:8,marginBottom:8}}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search quote/client/email/status"
          style={{flex:1}}
        />
      </div>

      <div style={{display:'grid',gridTemplateColumns:selected ? '1.35fr 1fr' : '1fr',gap:10}}>
        <div className="erp-table-wrap" style={{overflow:'auto'}}>
          <table className="erp-orders-table">
            <thead>
              <tr>
                <th>Quote #</th>
                <th>Client</th>
                <th>Amount</th>
                <th>Valid until</th>
                <th>Status</th>
                <th style={{width:120}}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(q => (
                <tr key={q.id} className={selected?.id === q.id ? 'selected' : ''} onClick={() => setSelectedId(q.id)}>
                  <td>{q.quoteNo || q.id}</td>
                  <td>{q.clientName || '-'}</td>
                  <td>{q.amount || '-'}</td>
                  <td>{q.validUntil || '-'}</td>
                  <td>
                    <span className="erp-status-pill" style={{background:statusBadgeColor(q.status)}}>{quoteStatusLabel(q.status)}</span>
                  </td>
                  <td>
                    <div className="erp-actions" onClick={e => e.stopPropagation()}>
                      <button title="Send" onClick={() => sendQuoteMail(q)}>✉</button>
                      <button title="Convert" onClick={() => convertToOrder(q)}>📦</button>
                      <button title="Delete" onClick={() => deleteQuote(q.id)}>🗑</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <div className="route-opt-empty">No quotes yet.</div>}
        </div>

        {selected && (
          <div style={{background:'#f9f9f9',border:'1px solid #ddd',borderRadius:6,padding:12}}>
            <h4 style={{marginTop:0}}>Quote Details</h4>
            <div><strong>Quote #:</strong> {selected.quoteNo || selected.id}</div>
            <div><strong>Client:</strong> {selected.clientName || '-'}</div>
            <div><strong>Email:</strong> {selected.email || '-'}</div>
            <div><strong>Amount:</strong> {selected.amount || '-'}</div>
            <div><strong>Status:</strong> {quoteStatusLabel(selected.status)}</div>
            <div><strong>Created:</strong> {selected.createdAt ? new Date(selected.createdAt).toLocaleString() : '-'}</div>
            <div><strong>Valid until:</strong> {selected.validUntil || '-'}</div>
            <div><strong>Decision at:</strong> {selected.decidedAt ? new Date(selected.decidedAt).toLocaleString() : '-'}</div>
            <div><strong>Source:</strong> {selected.decisionSource || '-'}</div>
            <div><strong>Refusal reason:</strong> {selected.refusalReason || '-'}</div>
            <div><strong>Converted order:</strong> {selected.convertedToOrderId || '-'}</div>

            <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:10}}>
              <button className="secondary" onClick={() => sendQuoteMail(selected)}>Send</button>
              <button className="secondary" onClick={() => patchQuote(selected.id, { status:'approved', decidedAt:new Date().toISOString(), decisionSource:'admin-manual' })}>Godkand</button>
              <button className="secondary" onClick={() => patchQuote(selected.id, { status:'refused', decidedAt:new Date().toISOString(), decisionSource:'admin-manual' })}>Refuse</button>
              <button className="secondary" onClick={() => cancelOffer(selected)}>Cancel Offer</button>
              <button className="primary" onClick={() => convertToOrder(selected)}>Convert to Order</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
