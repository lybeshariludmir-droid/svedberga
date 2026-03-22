import React, { useEffect, useState } from 'react'
import { geocodeAddress } from '../utils/geocode'
import QuotesManager from './QuotesManager'
import { createQuoteFromCustomer, readQuotes, writeQuotes } from '../utils/quotesStore'
import { sendEmail } from '../utils/emailDelivery'
import { buildQuoteEmailContent } from '../utils/quoteMail'
import { readScopedJson, writeScopedJson } from '../utils/tenantStorage'
import { readBranding } from '../utils/branding'

const STORAGE_KEY_ORDERS = 'sved_orders'
const STORAGE_KEY_CUSTOMERS = 'sved_customers'

const defaultCustomers = [
  { id: 1, name: 'Anders Bergstrom', phone: '070-123 45 67', email: 'anders@email.com', address: 'Vagenvagen 44, Stockholm', orders: 5, totalSpent: 2400, lastOrder: '2026-02-28' },
  { id: 2, name: 'Maria Svensson', phone: '070-987 65 43', email: 'maria@email.com', address: 'Storgatan 23, Uppsala', orders: 4, totalSpent: 1800, lastOrder: '2026-03-01' },
  { id: 3, name: 'Johan Karlsson', phone: '070-456 78 90', email: 'johan@email.com', address: 'Parkvagen 12, Goteborg', orders: 3, totalSpent: 1200, lastOrder: '2026-02-25' },
  { id: 4, name: 'Sara Lindstrom', phone: '070-234 56 78', email: 'sara@email.com', address: 'Villavagen 78, Malmo', orders: 6, totalSpent: 2800, lastOrder: '2026-03-02' }
]

const QUOTE_COMMENT_TEMPLATES = [
  'Installation included according to scope.',
  'Delivery and on-site setup included.',
  'Warranty: 12 months on labor and parts.',
  'Payment terms: 30 days net.',
  'Lead time: 5-10 business days after approval.'
]

export default function CustomersCRM({ onNavigate, readOnly = false }) {
  const [customers, setCustomers] = useState(() => {
    try{
      const parsed = readScopedJson(STORAGE_KEY_CUSTOMERS, null)
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : defaultCustomers
    }catch(_e){
      return defaultCustomers
    }
  })

  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [formData, setFormData] = useState({ name: '', phone: '', email: '', address: '' })
  const [searchTerm, setSearchTerm] = useState('')
  const [quoteComposer, setQuoteComposer] = useState(null)
  const [showQuoteStart, setShowQuoteStart] = useState(false)
  const [quoteStartMode, setQuoteStartMode] = useState('existing')
  const [quoteStartExistingId, setQuoteStartExistingId] = useState('')
  const [quoteStartNewCustomer, setQuoteStartNewCustomer] = useState({ name:'', email:'', phone:'', address:'' })
  const [crmTopHeight, setCrmTopHeight] = useState(340)
  const [crmDetailsWidth, setCrmDetailsWidth] = useState(500)
  const [crmResize, setCrmResize] = useState(null)

  useEffect(() => {
    try{
      writeScopedJson(STORAGE_KEY_CUSTOMERS, customers)
    }catch(_e){}
  }, [customers])

  useEffect(() => {
    if(!crmResize) return

    function onMove(e){
      if(crmResize.type === 'top'){
        const next = crmResize.startHeight + (e.clientY - crmResize.startY)
        setCrmTopHeight(Math.max(220, Math.min(640, next)))
      }
      if(crmResize.type === 'width'){
        const next = crmResize.startWidth + (crmResize.startX - e.clientX)
        setCrmDetailsWidth(Math.max(360, Math.min(860, next)))
      }
    }

    function onUp(){
      setCrmResize(null)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [crmResize])

  function addCustomer(e) {
    e.preventDefault()
    if(readOnly) return
    const newCustomer = {
      id: Math.max(...customers.map(c => c.id), 0) + 1,
      ...formData,
      orders: 0,
      totalSpent: 0,
      lastOrder: new Date().toISOString().split('T')[0]
    }
    setCustomers([...customers, newCustomer])
    setFormData({ name: '', phone: '', email: '', address: '' })
    setShowForm(false)
  }

  function deleteCustomer(id) {
    if(readOnly) return
    if (window.confirm('Är du säker på att du vill ta bort denna kund?')) {
      setCustomers(customers.filter(c => c.id !== id))
      setSelectedCustomer(null)
    }
  }

  function editCustomer(customer){
    if(readOnly) return
    const name = window.prompt('Edit customer name', customer.name)
    if(name === null) return
    const email = window.prompt('Edit customer email', customer.email)
    if(email === null) return
    const phone = window.prompt('Edit customer phone', customer.phone)
    if(phone === null) return
    const address = window.prompt('Edit customer address', customer.address)
    if(address === null) return

    setCustomers(prev => prev.map(c => c.id === customer.id ? {
      ...c,
      name: name.trim() || c.name,
      email: email.trim() || c.email,
      phone: phone.trim() || c.phone,
      address: address.trim() || c.address
    } : c))
  }

  async function createOrderForCustomer(customer){
    if(readOnly) return
    const title = window.prompt('Order title', `Order - ${customer.name}`)
    if(title === null) return
    const date = window.prompt('Order date (YYYY-MM-DD)', new Date().toISOString().split('T')[0])
    if(date === null) return

    const start = `${date}T09:00`
    const end = `${date}T11:00`

    let lat = null
    let lon = null
    try{
      const g = await geocodeAddress(customer.address)
      if(g){
        lat = Number(g.lat)
        lon = Number(g.lon)
      }
    }catch(_e){}

    const order = {
      id: 'o' + Date.now(),
      title: title.trim() || `Order - ${customer.name}`,
      client: customer.name,
      address: customer.address,
      start,
      end,
      status: 'live',
      color: 'green',
      lat,
      lon
    }

    try{
        const list = readScopedJson(STORAGE_KEY_ORDERS, [])
      list.push(order)
        writeScopedJson(STORAGE_KEY_ORDERS, list)
      alert('Order created successfully')
      if(onNavigate) onNavigate('orders')
    }catch(_e){
      alert('Failed to create order')
    }
  }

  function createAndSendQuote(customer){
    if(readOnly) return
    if(!customer || !String(customer.name || '').trim()){
      alert('Choose a valid customer first')
      return
    }
    setQuoteComposer({
      customer,
      title: `Quote for ${customer.name}`,
      currency: 'SEK',
      comments: '',
      lineItems: [
        { id: 'li_' + Date.now(), name: 'Service work', qty: 1, unitPrice: 0 },
        { id: 'li_' + (Date.now() + 1), name: 'Materials', qty: 1, unitPrice: 0 }
      ],
      imageUrls: ['']
    })
  }

  function openQuoteStart(){
    if(readOnly) return
    setShowQuoteStart(true)
    setQuoteStartMode('existing')
    setQuoteStartExistingId(selectedCustomer?.id ? String(selectedCustomer.id) : '')
    setQuoteStartNewCustomer({ name:'', email:'', phone:'', address:'' })
  }

  function startQuoteFromExisting(){
    if(readOnly) return
    const id = Number(quoteStartExistingId)
    const customer = customers.find(c => Number(c.id) === id)
    if(!customer){
      alert('Select an existing customer')
      return
    }
    setShowQuoteStart(false)
    setSelectedCustomer(customer)
    createAndSendQuote(customer)
  }

  function startQuoteFromNewCustomer(){
    if(readOnly) return
    const name = String(quoteStartNewCustomer.name || '').trim()
    if(!name){
      alert('Client name is required')
      return
    }

    const exists = customers.find(c => String(c.name || '').trim().toLowerCase() === name.toLowerCase())
    const customer = exists || {
      id: Math.max(...customers.map(c => Number(c.id) || 0), 0) + 1,
      name,
      email: String(quoteStartNewCustomer.email || '').trim(),
      phone: String(quoteStartNewCustomer.phone || '').trim(),
      address: String(quoteStartNewCustomer.address || '').trim(),
      orders: 0,
      totalSpent: 0,
      lastOrder: new Date().toISOString().split('T')[0]
    }

    if(!exists){
      setCustomers(prev => [...prev, customer])
    }

    setShowQuoteStart(false)
    setSelectedCustomer(customer)
    createAndSendQuote(customer)
  }

  function updateComposer(patch){
    setQuoteComposer(prev => prev ? { ...prev, ...patch } : prev)
  }

  function addLineItem(){
    if(readOnly) return
    setQuoteComposer(prev => {
      if(!prev) return prev
      return {
        ...prev,
        lineItems: [...prev.lineItems, { id: 'li_' + Date.now() + '_' + prev.lineItems.length, name: '', qty: 1, unitPrice: 0 }]
      }
    })
  }

  function updateLineItem(id, patch){
    if(readOnly) return
    setQuoteComposer(prev => {
      if(!prev) return prev
      return {
        ...prev,
        lineItems: prev.lineItems.map(li => li.id === id ? { ...li, ...patch } : li)
      }
    })
  }

  function removeLineItem(id){
    if(readOnly) return
    setQuoteComposer(prev => {
      if(!prev) return prev
      return {
        ...prev,
        lineItems: prev.lineItems.filter(li => li.id !== id)
      }
    })
  }

  function addImageRow(){
    if(readOnly) return
    setQuoteComposer(prev => prev ? { ...prev, imageUrls: [...prev.imageUrls, ''] } : prev)
  }

  function updateImageUrl(index, value){
    if(readOnly) return
    setQuoteComposer(prev => {
      if(!prev) return prev
      const next = [...prev.imageUrls]
      next[index] = value
      return { ...prev, imageUrls: next }
    })
  }

  function removeImageUrl(index){
    if(readOnly) return
    setQuoteComposer(prev => {
      if(!prev) return prev
      const next = prev.imageUrls.filter((_, i) => i !== index)
      return { ...prev, imageUrls: next.length > 0 ? next : [''] }
    })
  }

  async function saveAndSendQuote(){
    if(readOnly) return
    if(!quoteComposer) return
    const cleanRows = quoteComposer.lineItems
      .map(li => ({
        ...li,
        name: String(li.name || '').trim(),
        qty: Number(li.qty || 0),
        unitPrice: Number(li.unitPrice || 0)
      }))
      .filter(li => li.name && li.qty > 0)

    if(cleanRows.length === 0){
      alert('Add at least one valid quote row')
      return
    }

    const total = cleanRows.reduce((sum, li) => sum + (li.qty * li.unitPrice), 0)
    const quote = {
      ...createQuoteFromCustomer(quoteComposer.customer, total),
      title: quoteComposer.title,
      currency: quoteComposer.currency || 'SEK',
      comments: String(quoteComposer.comments || '').trim(),
      lineItems: cleanRows,
      imageUrls: (quoteComposer.imageUrls || []).map(x => String(x || '').trim()).filter(Boolean)
    }

    try{
      const list = readQuotes()
      writeQuotes([...list, quote])

      const content = buildQuoteEmailContent(quote)
      await sendEmail({ to: quote.email || '', subject: content.subject, text: content.text })

      window.dispatchEvent(new Event('sved-quotes-updated'))
      setQuoteComposer(null)
      alert('Quote created and sent')
    }catch(_e){
      alert('Failed to create/send quote')
    }
  }

  function sendInvoice(customer){
    const branding = readBranding()
    const subject = encodeURIComponent(`Invoice - ${customer.name}`)
    const body = encodeURIComponent(
      `Hello ${customer.name},\n\n` +
      `Please find your invoice attached / to be issued from accounting.\n\n` +
      (branding.emailFooter || 'Best regards,\nJLB')
    )
    window.location.href = `mailto:${customer.email || ''}?subject=${subject}&body=${body}`
  }

  const filteredCustomers = customers.filter(c =>
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.email.toLowerCase().includes(searchTerm.toLowerCase())
  )

  useEffect(() => {
    if(selectedCustomer && !filteredCustomers.find(c => c.id === selectedCustomer.id)){
      setSelectedCustomer(null)
    }
  }, [filteredCustomers, selectedCustomer])

  function startTopResize(e){
    e.preventDefault()
    setCrmResize({ type: 'top', startY: e.clientY, startHeight: crmTopHeight })
  }

  function startWidthResize(e){
    e.preventDefault()
    setCrmResize({ type: 'width', startX: e.clientX, startWidth: crmDetailsWidth })
  }

  return (
    <div className="orders-manager crm">
      <div className="erp-orders-header">
        <h2>Customer Management (CRM)</h2>
        <div style={{display:'flex',gap:8}}>
          <button className="secondary" disabled={readOnly} onClick={openQuoteStart}>Create Quote</button>
          <button className="primary" disabled={readOnly} onClick={() => setShowForm(!showForm)}>
            {showForm ? 'Cancel' : 'Add Customer'}
          </button>
        </div>
      </div>

      {readOnly && (
        <div style={{ margin:'0 0 8px 0', fontSize: 12, color: '#7a5c1a', background: '#fff5da', border: '1px solid #f0d492', borderRadius: 6, padding: '6px 8px' }}>
          Read-only mode: Create/Edit/Delete actions are locked.
        </div>
      )}

      {showQuoteStart && (
        <div className="modal" onClick={() => setShowQuoteStart(false)}>
          <div className="modal-content" style={{maxWidth:640}} onClick={e => e.stopPropagation()}>
            <h3>Create Quote</h3>
            <div style={{display:'flex',gap:8,marginBottom:10}}>
              <button className={quoteStartMode === 'existing' ? 'primary' : 'secondary'} onClick={() => setQuoteStartMode('existing')}>From Existing Client</button>
              <button className={quoteStartMode === 'new' ? 'primary' : 'secondary'} onClick={() => setQuoteStartMode('new')}>Create New Client</button>
            </div>

            {quoteStartMode === 'existing' && (
              <div style={{display:'grid',gap:8}}>
                <select value={quoteStartExistingId} onChange={e => setQuoteStartExistingId(e.target.value)}>
                  <option value="">Select client...</option>
                  {customers.map(c => <option key={c.id} value={String(c.id)}>{c.name}{c.email ? ` - ${c.email}` : ''}</option>)}
                </select>
                <div style={{display:'flex',justifyContent:'flex-end',gap:8}}>
                  <button className="secondary" onClick={() => setShowQuoteStart(false)}>Cancel</button>
                  <button className="primary" onClick={startQuoteFromExisting}>Continue</button>
                </div>
              </div>
            )}

            {quoteStartMode === 'new' && (
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
                <input placeholder="Client name" value={quoteStartNewCustomer.name} onChange={e => setQuoteStartNewCustomer(prev => ({ ...prev, name:e.target.value }))} />
                <input placeholder="Email" value={quoteStartNewCustomer.email} onChange={e => setQuoteStartNewCustomer(prev => ({ ...prev, email:e.target.value }))} />
                <input placeholder="Phone" value={quoteStartNewCustomer.phone} onChange={e => setQuoteStartNewCustomer(prev => ({ ...prev, phone:e.target.value }))} />
                <input placeholder="Address" value={quoteStartNewCustomer.address} onChange={e => setQuoteStartNewCustomer(prev => ({ ...prev, address:e.target.value }))} />
                <div style={{gridColumn:'1 / -1',display:'flex',justifyContent:'flex-end',gap:8}}>
                  <button className="secondary" onClick={() => setShowQuoteStart(false)}>Cancel</button>
                  <button className="primary" onClick={startQuoteFromNewCustomer}>Create Client & Continue</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="erp-search-panel" style={{marginBottom:8}}>
        <div className="erp-search-row">
        <input
          type="text"
          placeholder="Search customers by name or email..."
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          style={{flex:1}}
        />
          <span className="erp-count">{filteredCustomers.length} customers</span>
        </div>
      </div>

      {showForm && (
        <div className="modal">
          <div className="modal-content">
            <h3>Add New Customer</h3>
            <form onSubmit={addCustomer} style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '12px'}}>
              <input
                placeholder="Full name"
                value={formData.name}
                onChange={e => setFormData({...formData, name: e.target.value})}
                required
              />
              <input
                placeholder="Email"
                type="email"
                value={formData.email}
                onChange={e => setFormData({...formData, email: e.target.value})}
                required
              />
              <input
                placeholder="Phone"
                value={formData.phone}
                onChange={e => setFormData({...formData, phone: e.target.value})}
              />
              <input
                placeholder="Address"
                value={formData.address}
                onChange={e => setFormData({...formData, address: e.target.value})}
              />
              <button type="submit" disabled={readOnly} style={{gridColumn: '1 / -1'}}>Add Customer</button>
            </form>
          </div>
        </div>
      )}

      {quoteComposer && (
        <div className="modal" onClick={() => setQuoteComposer(null)}>
          <div className="modal-content" style={{maxWidth:980}} onClick={e => e.stopPropagation()}>
            <h3>Create Quote - {quoteComposer.customer?.name}</h3>
            <div style={{display:'grid',gridTemplateColumns:'2fr 1fr',gap:8}}>
              <input value={quoteComposer.title} onChange={e => updateComposer({ title: e.target.value })} placeholder="Quote title" />
              <input value={quoteComposer.currency} onChange={e => updateComposer({ currency: e.target.value.toUpperCase() })} placeholder="Currency" />
            </div>

            <div style={{marginTop:10,border:'1px solid #d8e2ee',borderRadius:6,overflow:'hidden'}}>
              <table style={{width:'100%',borderCollapse:'collapse'}}>
                <thead>
                  <tr>
                    <th style={{textAlign:'left'}}>Product / Work</th>
                    <th>Qty</th>
                    <th>Unit Price</th>
                    <th>Total</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {quoteComposer.lineItems.map(li => {
                    const rowTotal = Number(li.qty || 0) * Number(li.unitPrice || 0)
                    return (
                      <tr key={li.id}>
                        <td><input style={{width:'98%'}} value={li.name} onChange={e => updateLineItem(li.id, { name: e.target.value })} /></td>
                        <td><input type="number" min="0" style={{width:70}} value={li.qty} onChange={e => updateLineItem(li.id, { qty: e.target.value })} /></td>
                        <td><input type="number" min="0" step="0.01" style={{width:110}} value={li.unitPrice} onChange={e => updateLineItem(li.id, { unitPrice: e.target.value })} /></td>
                        <td style={{fontWeight:600}}>{Number.isFinite(rowTotal) ? rowTotal.toFixed(2) : '0.00'} {quoteComposer.currency}</td>
                        <td><button className="secondary" disabled={readOnly} onClick={() => removeLineItem(li.id)}>x</button></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div style={{display:'flex',justifyContent:'space-between',marginTop:8}}>
              <button className="secondary" disabled={readOnly} onClick={addLineItem}>+ Add Row</button>
              <div style={{fontWeight:700}}>
                Total: {quoteComposer.lineItems.reduce((sum, li) => sum + (Number(li.qty || 0) * Number(li.unitPrice || 0)), 0).toFixed(2)} {quoteComposer.currency}
              </div>
            </div>

            <div style={{marginTop:10}}>
              <div style={{fontWeight:600, marginBottom:4}}>Comments</div>
              <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBottom:6}}>
                {QUOTE_COMMENT_TEMPLATES.map(t => (
                  <button key={t} className="secondary" disabled={readOnly} onClick={() => updateComposer({ comments: `${quoteComposer.comments ? `${quoteComposer.comments}\n` : ''}${t}` })}>{t}</button>
                ))}
              </div>
              <textarea value={quoteComposer.comments} onChange={e => updateComposer({ comments: e.target.value })} rows={4} style={{width:'100%'}} placeholder="Additional comments" />
            </div>

            <div style={{marginTop:10}}>
              <div style={{fontWeight:600, marginBottom:4}}>Illustration Images (URLs)</div>
              {quoteComposer.imageUrls.map((url, idx) => (
                <div key={idx} style={{display:'flex',gap:8,alignItems:'center',marginBottom:6}}>
                  <input style={{flex:1}} value={url} onChange={e => updateImageUrl(idx, e.target.value)} placeholder="https://..." />
                  <button className="secondary" disabled={readOnly} onClick={() => removeImageUrl(idx)}>Remove</button>
                </div>
              ))}
              <button className="secondary" disabled={readOnly} onClick={addImageRow}>+ Add Image URL</button>
            </div>

            <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:12}}>
              <button className="secondary" onClick={() => setQuoteComposer(null)}>Cancel</button>
              <button className="primary" disabled={readOnly} onClick={saveAndSendQuote}>Create & Send Quote</button>
            </div>
          </div>
        </div>
      )}

      <div style={{height:`${crmTopHeight}px`, overflow:'auto'}}>
      <div style={{display:'grid', gridTemplateColumns:selectedCustomer ? `minmax(0, 1fr) 6px ${crmDetailsWidth}px` : '1fr', gap:'8px', minHeight:'260px'}}>
        <div className="erp-table-wrap" style={{overflow:'auto'}}>
          <table className="erp-orders-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Orders</th>
                <th>Last Order</th>
              </tr>
            </thead>
            <tbody>
              {filteredCustomers.map(customer => (
                <tr key={customer.id} className={selectedCustomer?.id === customer.id ? 'selected' : ''} onClick={() => setSelectedCustomer(customer)}>
                  <td>{customer.name}</td>
                  <td>{customer.email || '-'}</td>
                  <td>{customer.phone || '-'}</td>
                  <td>{customer.orders || 0}</td>
                  <td>{customer.lastOrder || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {selectedCustomer && <div onMouseDown={startWidthResize} style={{cursor:'col-resize', background:'linear-gradient(90deg,#d5e0ec,#b9cada)', borderRadius:4}} />}

        {selectedCustomer && (
          <div>
            <h3 style={{marginTop:0}}>Customer Details</h3>
            <div style={{
              backgroundColor: '#f9f9f9',
              padding: '16px',
              borderRadius: '4px',
              border: '1px solid #ddd'
            }}>
              <table style={{width: '100%', marginBottom: '16px'}}>
                <tbody>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Name:</td>
                    <td style={{padding: '8px'}}>{selectedCustomer.name}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Email:</td>
                    <td style={{padding: '8px'}}>{selectedCustomer.email}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Phone:</td>
                    <td style={{padding: '8px'}}>{selectedCustomer.phone}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Address:</td>
                    <td style={{padding: '8px'}}>{selectedCustomer.address}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Orders:</td>
                    <td style={{padding: '8px'}}>{selectedCustomer.orders}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Total Spent:</td>
                    <td style={{padding: '8px'}}>${selectedCustomer.totalSpent}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Last Order:</td>
                    <td style={{padding: '8px'}}>{selectedCustomer.lastOrder}</td>
                  </tr>
                </tbody>
              </table>
              <button disabled={readOnly} style={{marginRight: '8px'}} onClick={() => editCustomer(selectedCustomer)}>Edit Client</button>
              <button disabled={readOnly} style={{marginRight: '8px'}} onClick={() => createOrderForCustomer(selectedCustomer)}>Shto Porosi</button>
              <button disabled={readOnly} style={{marginRight: '8px'}} onClick={() => createAndSendQuote(selectedCustomer)}>Send Quote</button>
              <button style={{marginRight: '8px'}} onClick={() => sendInvoice(selectedCustomer)}>Send Invoice</button>
              <button className="secondary" disabled={readOnly} onClick={() => deleteCustomer(selectedCustomer.id)} style={{color: 'red'}}>Delete</button>
            </div>
          </div>
        )}
      </div>
      </div>

      <div className="route-opt-splitter route-opt-splitter-h" onMouseDown={startTopResize} title="Resize customers/quotes" style={{margin:'8px 0'}} />

      <div>
        <QuotesManager clientNameFilter={selectedCustomer?.name || ''} />
      </div>
    </div>
  )
}
