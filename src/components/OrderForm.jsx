import React, { useState, useEffect } from 'react'

import { geocodeAddress } from '../utils/geocode'
import { readScopedJson, writeScopedJson } from '../utils/tenantStorage'

const STORAGE_KEY_CUSTOMERS = 'sved_customers'
const STORAGE_KEY_ORDERS = 'sved_orders'

function buildOrderState(initial){
  const now = new Date().toISOString().slice(0,16)
  return {
    id: initial?.id || ('o' + Date.now()),
    client: '',
    title: '',
    address: '',
    start: now,
    end: now,
    allDay: false,
    reminder: 'none',
    color: 'green',
    phone: '',
    email: '',
    priority: 'normal',
    category: '',
    assignedTo: '',
    vehicle: '',
    trackingCode: '',
    estimatedHours: '',
    info: '',
    pdfLink: '',
    trackingLink: '',
    websiteLink: '',
    platLink: '',
    jordLink: '',
    status: 'live',
    billingProvider: 'none',
    billingStatus: 'not_invoiced',
    billingReference: '',
    bookkeepingProvider: 'fortnox',
    fortnoxStatus: 'draft',
    fortnoxInvoiceNo: '',
    fortnoxVoucherNo: '',
    allowComments: true,
    ...(initial || {})
  }
}

export default function OrderForm({ order: initial = null, onSave, onClose }){
  function normalizeCategories(raw){
    if(!Array.isArray(raw)) return []
    return raw
      .map((item) => {
        if(item && typeof item === 'object') return String(item.name || item.text || '').trim()
        return String(item || '').trim()
      })
      .filter(Boolean)
  }

  const [order, setOrder] = useState(() => buildOrderState(initial))
  const [saving, setSaving] = useState(false)
  const [isGeocoding, setIsGeocoding] = useState(false)
  const [lastGeocodedAddress, setLastGeocodedAddress] = useState('')
  const [categories, setCategories] = useState(() => {
    try{
      const parsed = readScopedJson('sved_category_template', [])
      return normalizeCategories(parsed)
    }catch(_e){
      return []
    }
  })
  const [customers, setCustomers] = useState([])

  useEffect(()=> {
    setOrder(buildOrderState(initial))
  }, [initial])

  useEffect(() => {
    function refreshCategories(){
      try{
        const parsed = readScopedJson('sved_category_template', [])
        setCategories(normalizeCategories(parsed))
      }catch(_e){
        setCategories([])
      }
    }
    window.addEventListener('storage', refreshCategories)
    window.addEventListener('focus', refreshCategories)
    return () => {
      window.removeEventListener('storage', refreshCategories)
      window.removeEventListener('focus', refreshCategories)
    }
  }, [])

  useEffect(() => {
    if(!order.category && categories.length > 0){
      setOrder(prev => ({ ...prev, category: categories[0] }))
    }
  }, [categories, order.category])

  useEffect(() => {
    function loadCustomers(){
      try{
        const cList = readScopedJson(STORAGE_KEY_CUSTOMERS, [])
        const customerObjects = Array.isArray(cList) ? cList : []

        const orderList = readScopedJson(STORAGE_KEY_ORDERS, [])
        const orderCustomers = (Array.isArray(orderList) ? orderList : [])
          .map(o => ({ name: String(o.client || '').trim(), address: String(o.address || '').trim(), email: String(o.email || '').trim(), phone: String(o.phone || '').trim() }))
          .filter(x => x.name)

        const merged = [...customerObjects, ...orderCustomers]
        const seen = new Set()
        const unique = merged.filter(c => {
          const key = String(c?.name || '').trim().toLowerCase()
          if(!key || seen.has(key)) return false
          seen.add(key)
          return true
        })
        setCustomers(unique)
      }catch(_e){
        setCustomers([])
      }
    }

    loadCustomers()
    window.addEventListener('focus', loadCustomers)
    window.addEventListener('storage', loadCustomers)
    return () => {
      window.removeEventListener('focus', loadCustomers)
      window.removeEventListener('storage', loadCustomers)
    }
  }, [])

  function change(key, val){ setOrder(prev => ({...prev, [key]: val})) }

  function pickExistingClient(name){
    const found = customers.find(c => String(c.name || '').trim() === name)
    if(!found) return
    setOrder(prev => ({
      ...prev,
      client: found.name || prev.client,
      title: prev.title || found.name || prev.title,
      address: prev.address || found.address || '',
      email: prev.email || found.email || '',
      phone: prev.phone || found.phone || ''
    }))
  }

  function addClientInline(){
    const name = window.prompt('Client name')
    if(name === null) return
    const trimmed = name.trim()
    if(!trimmed) return
    const email = window.prompt('Client email (optional)', '')
    if(email === null) return
    const phone = window.prompt('Client phone (optional)', '')
    if(phone === null) return
    const address = window.prompt('Client address (optional)', '')
    if(address === null) return

    const newCustomer = {
      id: Date.now(),
      name: trimmed,
      email: String(email || '').trim(),
      phone: String(phone || '').trim(),
      address: String(address || '').trim(),
      orders: 0,
      totalSpent: 0,
      lastOrder: new Date().toISOString().split('T')[0]
    }

    try{
      const list = readScopedJson(STORAGE_KEY_CUSTOMERS, [])
      const safe = Array.isArray(list) ? list : []
      const exists = safe.find(c => String(c?.name || '').trim().toLowerCase() === trimmed.toLowerCase())
      const next = exists ? safe : [...safe, newCustomer]
      writeScopedJson(STORAGE_KEY_CUSTOMERS, next)
      setCustomers(next)
    }catch(_e){
      setCustomers(prev => [...prev, newCustomer])
    }

    setOrder(prev => ({
      ...prev,
      client: newCustomer.name,
      title: prev.title || newCustomer.name,
      address: prev.address || newCustomer.address,
      email: prev.email || newCustomer.email,
      phone: prev.phone || newCustomer.phone
    }))
  }

  useEffect(() => {
    const address = (order.address || '').trim()
    if(address.length < 6) return
    if(address === lastGeocodedAddress) return

    const timer = setTimeout(async () => {
      setIsGeocoding(true)
      try{
        const g = await geocodeAddress(address)
        if(g){
          setOrder(prev => ({ ...prev, lat: Number(g.lat), lon: Number(g.lon) }))
          setLastGeocodedAddress(address)
        }
      }catch(_e){}
      setIsGeocoding(false)
    }, 700)

    return () => clearTimeout(timer)
  }, [order.address, lastGeocodedAddress])

  async function save(e){
    e?.preventDefault()
    if(saving) return

    const title = (order.title || '').trim()
    const client = (order.client || '').trim()
    if(!title && !client){
      alert('Shkruani të paktën emrin e klientit ose titullin')
      return
    }

    const payload = {
      ...order,
      title: title || client,
      client: client || title,
      billingProvider: String(order.billingProvider || 'none').toLowerCase(),
      billingStatus: String(order.billingStatus || 'not_invoiced').toLowerCase(),
      billingReference: String(order.billingReference || '').trim(),
      bookkeepingProvider: 'fortnox',
      fortnoxStatus: String(order.fortnoxStatus || 'draft').toLowerCase(),
      fortnoxInvoiceNo: String(order.fortnoxInvoiceNo || '').trim(),
      fortnoxVoucherNo: String(order.fortnoxVoucherNo || '').trim(),
      pdfLink: (order.pdfLink || order.platLink || '').trim(),
      trackingLink: (order.trackingLink || order.jordLink || '').trim(),
      websiteLink: (order.websiteLink || '').trim(),
      platLink: (order.pdfLink || order.platLink || '').trim(),
      jordLink: (order.trackingLink || order.jordLink || '').trim()
    }

    const hasLat = Number.isFinite(Number(payload.lat))
    const hasLon = Number.isFinite(Number(payload.lon))
    const addressChanged = !!initial?.address && !!payload.address && initial.address.trim() !== payload.address.trim()

    setSaving(true)
    try{
      if(payload.address && (!hasLat || !hasLon || addressChanged)){
        try{
          const g = await geocodeAddress(payload.address)
          if(g){
            payload.lat = Number(g.lat)
            payload.lon = Number(g.lon)
          }
        }catch(_e){}
      }
      if(payload.lat !== undefined) payload.lat = Number(payload.lat)
      if(payload.lon !== undefined) payload.lon = Number(payload.lon)
      onSave(payload)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal">
      <div className="modal-content order-form">
        <div className="order-form-header" style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          <h3>{initial ? 'Edit Order' : 'Add Order'}</h3>
          <button onClick={onClose}>Close</button>
        </div>

        <form onSubmit={save} style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginTop:12}}>
          <select value="" onChange={e => pickExistingClient(e.target.value)}>
            <option value="">Select existing client...</option>
            {customers.map((c, idx) => <option key={`${c.name}-${idx}`} value={c.name}>{c.name}</option>)}
          </select>
          <button type="button" className="secondary" onClick={addClientInline}>Add client</button>

          <input placeholder="Client" value={order.client} onChange={e=>change('client', e.target.value)} />
          <input placeholder="Title" value={order.title} onChange={e=>change('title', e.target.value)} />
          <div className="row">
            <label>Color tag</label>
            <select value={order.color} onChange={e=>change('color', e.target.value)} style={{flex:1}}>
              <option value="green">Green</option>
              <option value="orange">Orange</option>
              <option value="red">Red</option>
              <option value="blue">Blue</option>
              <option value="purple">Purple</option>
              <option value="grey">Grey</option>
            </select>
            <span className={`color-tag color-${order.color}`}></span>
          </div>

          <div style={{display:'flex',alignItems:'center',gap:6}}>
            <label><input type="checkbox" checked={order.allDay} onChange={e=>change('allDay', e.target.checked)} /> All-day</label>
            <button type="button" onClick={()=>setOrder(prev=>({...prev,start:'',end:''}))}>Clear times</button>
          </div>

          <div>
            <input type="datetime-local" value={order.start} onChange={e=>change('start', e.target.value)} style={{width:'100%'}} />
            <input type="datetime-local" value={order.end} onChange={e=>change('end', e.target.value)} style={{width:'100%',marginTop:4}} />
          </div>

          <select value={order.reminder} onChange={e=>change('reminder', e.target.value)} className="order-reminder-small">
            <option value="none">No reminder</option>
            <option value="1d">1 day before</option>
            <option value="1h">1 hour before</option>
          </select>

          <select value={order.priority} onChange={e=>change('priority', e.target.value)}>
            <option value="low">Priority: Low</option>
            <option value="normal">Priority: Normal</option>
            <option value="high">Priority: High</option>
            <option value="urgent">Priority: Urgent</option>
          </select>

          <select value={order.billingProvider || 'none'} onChange={e=>change('billingProvider', e.target.value)}>
            <option value="none">Billing: None</option>
            <option value="qliro">Billing: Qliro</option>
            <option value="svea">Billing: Svea</option>
            <option value="klarna">Billing: Klarna</option>
            <option value="manual">Billing: Manual Invoice</option>
          </select>

          <select value={order.billingStatus || 'not_invoiced'} onChange={e=>change('billingStatus', e.target.value)}>
            <option value="not_invoiced">Billing status: Not invoiced</option>
            <option value="pending">Billing status: Pending</option>
            <option value="sent">Billing status: Sent</option>
            <option value="paid">Billing status: Paid</option>
            <option value="failed">Billing status: Failed</option>
          </select>

          <input placeholder="Billing reference (invoice # / external id)" value={order.billingReference || ''} onChange={e=>change('billingReference', e.target.value)} />

          <select value={order.fortnoxStatus || 'draft'} onChange={e=>change('fortnoxStatus', e.target.value)}>
            <option value="draft">Fortnox: Draft</option>
            <option value="queued">Fortnox: Queued</option>
            <option value="synced">Fortnox: Synced</option>
            <option value="booked">Fortnox: Booked</option>
            <option value="error">Fortnox: Error</option>
          </select>

          <input placeholder="Fortnox Invoice #" value={order.fortnoxInvoiceNo || ''} onChange={e=>change('fortnoxInvoiceNo', e.target.value)} />
          <input placeholder="Fortnox Voucher #" value={order.fortnoxVoucherNo || ''} onChange={e=>change('fortnoxVoucherNo', e.target.value)} />

          <select value={order.category || ''} onChange={e=>change('category', e.target.value)}>
            {categories.map((cat, idx) => (
              <option key={`${cat}-${idx}`} value={cat}>{`Category: ${cat}`}</option>
            ))}
          </select>

          <input placeholder="Address/Location" value={order.address} onChange={e=>change('address', e.target.value)} />

          <input placeholder="Assigned worker/team" value={order.assignedTo} onChange={e=>change('assignedTo', e.target.value)} />

          <div style={{display:'flex',gap:8,alignItems:'center'}}>
            <div style={{fontSize:12,alignSelf:'center'}}>{Number.isFinite(Number(order.lat)) && Number.isFinite(Number(order.lon)) ? `Lat:${Number(order.lat).toFixed(5)} Lon:${Number(order.lon).toFixed(5)}` : ''}</div>
            {isGeocoding && <div style={{fontSize:12,color:'#2f6d3a'}}>Duke geokoduar adresën...</div>}
          </div>

          <input placeholder="Phone" value={order.phone} onChange={e=>change('phone', e.target.value)} />
          <input placeholder="Email" value={order.email} onChange={e=>change('email', e.target.value)} />

          <input placeholder="PDF Link" value={order.pdfLink || order.platLink || ''} onChange={e=>{ change('pdfLink', e.target.value); change('platLink', e.target.value) }} />
          <input placeholder="Tracking Link" value={order.trackingLink || order.jordLink || ''} onChange={e=>{ change('trackingLink', e.target.value); change('jordLink', e.target.value) }} />
          <input placeholder="Website / Reference Link" value={order.websiteLink || ''} onChange={e=>change('websiteLink', e.target.value)} />
          <textarea placeholder="Notes" value={order.info} onChange={e=>change('info', e.target.value)} style={{gridColumn:'1 / -1'}} />

          <div style={{gridColumn:'1 / -1',display:'flex',justifyContent:'flex-end',gap:8}}>
            <button type="button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
