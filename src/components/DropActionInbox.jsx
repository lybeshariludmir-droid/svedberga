import React, { useMemo, useState } from 'react'
import { readScopedJson, writeScopedJson } from '../utils/tenantStorage'
import { createQuoteFromCustomer, readQuotes, writeQuotes } from '../utils/quotesStore'
import { useAuth } from '../AuthContext'

const KEY_DROP_INBOX = 'sved_drop_action_inbox'
const KEY_ORDERS = 'sved_orders'
const KEY_CUSTOMERS = 'sved_customers'
const KEY_OPT_ORDERS = 'sved_optimization_orders'

function loadArray(key) {
  const list = readScopedJson(key, [])
  return Array.isArray(list) ? list : []
}

function normalizeText(value) {
  return String(value || '').trim().toLowerCase()
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsDataURL(file)
  })
}

function fileToText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Failed to read text file'))
    reader.readAsText(file)
  })
}

function isTextLikeFile(file) {
  const type = String(file?.type || '').toLowerCase()
  const name = String(file?.name || '').toLowerCase()
  if (type.startsWith('text/')) return true
  return ['.txt', '.csv', '.json', '.md', '.log'].some((ext) => name.endsWith(ext))
}

function parseStructuredInfo(textInput) {
  const text = String(textInput || '').trim()
  if (!text) return null

  const lines = text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)
  const out = {
    clientName: '',
    address: '',
    phone: '',
    email: '',
    orderNo: ''
  }

  function setIfEmpty(key, value) {
    if (!out[key] && value) out[key] = String(value).trim()
  }

  lines.forEach((line) => {
    const pair = line.match(/^([^:]{2,40})\s*:\s*(.+)$/)
    if (!pair) return
    const key = normalizeText(pair[1])
    const value = String(pair[2] || '').trim()
    if (!value) return

    if (/(klient|customer|name|emri)/.test(key)) setIfEmpty('clientName', value)
    if (/(adres|address|rruga|street|city|qytet)/.test(key)) setIfEmpty('address', value)
    if (/(telefon|phone|mobile|tel)/.test(key)) setIfEmpty('phone', value)
    if (/(email|e-mail|mail)/.test(key)) setIfEmpty('email', value)
    if (/(porosi|order|orderno|nr|number)/.test(key)) setIfEmpty('orderNo', value)
  })

  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)
  if (emailMatch) setIfEmpty('email', emailMatch[0])

  const phoneMatch = text.match(/(?:\+\d{1,3}\s*)?(?:\d[\s-]?){7,15}\d/)
  if (phoneMatch) setIfEmpty('phone', phoneMatch[0].replace(/\s+/g, ' ').trim())

  const orderMatch = text.match(/(?:porosi(?:a)?|order(?:\s*(?:no|nr|number))?|orderno|nr|#)\s*[:#-]?\s*([A-Z0-9\/-]{3,})/i)
  if (orderMatch) setIfEmpty('orderNo', orderMatch[1])

  const addrLine = lines.find((line) => /(street|rruga|adres|address|\d{3,}\s+[A-Za-z])/i.test(line))
  if (addrLine) setIfEmpty('address', addrLine)

  const hasAny = Object.values(out).some(Boolean)
  return hasAny ? out : null
}

function hasAccess(current, permissionKey) {
  if (!current) return false
  if (current.role === 'admin' || current.role === 'superadmin') return true
  return Boolean(current.permissions?.[permissionKey])
}

export default function DropActionInbox() {
  const { current } = useAuth()
  const [dropInbox, setDropInbox] = useState(() => loadArray(KEY_DROP_INBOX))
  const [dropActive, setDropActive] = useState(false)
  const [pendingItem, setPendingItem] = useState(null)
  const [selectedAction, setSelectedAction] = useState('order')
  const [statusMsg, setStatusMsg] = useState('')
  const [draftInfo, setDraftInfo] = useState({
    clientName: '',
    address: '',
    phone: '',
    email: '',
    orderNo: ''
  })

  const options = useMemo(() => {
    const info = pendingItem?.parsedInfo || {}
    const list = [
      { id: 'order', label: 'Create Order', can: hasAccess(current, 'manageOrders') },
      { id: 'calendar', label: 'Create Calendar Task', can: hasAccess(current, 'manageOrders') },
      { id: 'quote', label: 'Create Offer (Quote)', can: hasAccess(current, 'manageCustomers') },
      { id: 'customer', label: 'Create Client', can: hasAccess(current, 'manageCustomers') },
      { id: 'route-stop', label: 'Add Route Stop', can: hasAccess(current, 'manageOptimization') || hasAccess(current, 'viewOptimization') }
    ].filter((x) => x.can)

    const recommendations = []
    if (info.orderNo || info.address) recommendations.push('order')
    if (info.clientName && (info.email || info.phone)) recommendations.push('customer')
    if (info.clientName && info.email) recommendations.push('quote')
    if (info.address) recommendations.push('route-stop')
    if (recommendations.length > 0 && list.some((x) => x.id === recommendations[0])) {
      return { list, recommended: recommendations[0] }
    }
    return { list, recommended: list[0]?.id || 'order' }
  }, [pendingItem, current])

  React.useEffect(() => {
    const src = pendingItem?.parsedInfo || {}
    setDraftInfo({
      clientName: String(src.clientName || ''),
      address: String(src.address || ''),
      phone: String(src.phone || ''),
      email: String(src.email || ''),
      orderNo: String(src.orderNo || '')
    })
  }, [pendingItem])

  function persistInbox(next) {
    setDropInbox(next)
    writeScopedJson(KEY_DROP_INBOX, next)
  }

  function pushItem(item) {
    const next = [item, ...dropInbox].slice(0, 80)
    persistInbox(next)
    setPendingItem(item)
    const preferred = item?.parsedInfo?.orderNo ? 'order' : (item?.parsedInfo?.clientName ? 'customer' : 'route-stop')
    setSelectedAction(preferred)
  }

  async function handleDroppedFiles(files) {
    const list = Array.from(files || [])
    for (const file of list) {
      const dataUrl = await fileToDataUrl(file)
      let parsedInfo = null
      if (isTextLikeFile(file)) {
        try {
          const text = await fileToText(file)
          parsedInfo = parseStructuredInfo(text)
        } catch (_e) {}
      }
      pushItem({
        id: `drop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        at: new Date().toISOString(),
        type: String(file.type || '').startsWith('image/') ? 'photo' : 'file',
        name: file.name,
        mime: file.type || 'application/octet-stream',
        size: file.size || 0,
        dataUrl,
        parsedInfo
      })
    }
  }

  function handleDroppedText(value) {
    const text = String(value || '').trim()
    if (!text) return
    const looksLikeUrl = /^https?:\/\//i.test(text)
    pushItem({
      id: `drop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      at: new Date().toISOString(),
      type: looksLikeUrl ? 'link' : 'text',
      name: looksLikeUrl ? 'Link' : 'Text',
      text,
      size: text.length,
      parsedInfo: parseStructuredInfo(text)
    })
  }

  async function onDropCapture(e) {
    e.preventDefault()
    setDropActive(false)
    const dt = e.dataTransfer
    if (!dt) return

    if (dt.files && dt.files.length > 0) {
      await handleDroppedFiles(dt.files)
    }

    const plain = dt.getData('text/plain')
    if (plain) handleDroppedText(plain)

    const url = dt.getData('text/uri-list')
    if (url) handleDroppedText(url)
  }

  function createCustomerFromInfo(info) {
    const customers = loadArray(KEY_CUSTOMERS)
    const name = String(info.clientName || '').trim() || `Client ${Date.now().toString().slice(-4)}`
    const existing = customers.find((c) => normalizeText(c.name) === normalizeText(name))
    if (existing) return existing

    const customer = {
      id: Math.max(0, ...customers.map((c) => Number(c.id) || 0)) + 1,
      name,
      phone: String(info.phone || '').trim(),
      email: String(info.email || '').trim(),
      address: String(info.address || '').trim(),
      orders: 0,
      totalSpent: 0,
      lastOrder: new Date().toISOString().slice(0, 10)
    }
    writeScopedJson(KEY_CUSTOMERS, [...customers, customer])
    return customer
  }

  function createOrderFromInfo(info, asCalendarTask = false) {
    const orders = loadArray(KEY_ORDERS)
    const now = new Date()
    const start = new Date(now.getTime() + 30 * 60000)
    const end = new Date(start.getTime() + 90 * 60000)
    const order = {
      id: `o_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orderNo: String(info.orderNo || '').trim(),
      title: asCalendarTask
        ? `Calendar task - ${info.clientName || info.orderNo || 'Dropped item'}`
        : `Order - ${info.clientName || info.orderNo || 'Dropped item'}`,
      client: String(info.clientName || '').trim(),
      address: String(info.address || '').trim(),
      phone: String(info.phone || '').trim(),
      email: String(info.email || '').trim(),
      start: start.toISOString().slice(0, 16),
      end: end.toISOString().slice(0, 16),
      status: 'live',
      color: 'green',
      source: 'drop-inbox'
    }
    writeScopedJson(KEY_ORDERS, [...orders, order])
    window.dispatchEvent(new Event('sved-orders-updated'))
    return order
  }

  function createRouteStopFromInfo(info) {
    const list = loadArray(KEY_OPT_ORDERS)
    const item = {
      sourceOrderId: String(info.orderNo || `DROP-${Date.now().toString().slice(-6)}`),
      orderNo: String(info.orderNo || `DROP-${Date.now().toString().slice(-6)}`),
      address: String(info.address || 'Unknown address'),
      createdAt: Date.now()
    }
    writeScopedJson(KEY_OPT_ORDERS, [...list, item])
    window.dispatchEvent(new Event('sved-optimization-orders-updated'))
  }

  function createQuoteFromInfo(info) {
    const customer = createCustomerFromInfo(info)
    const quote = createQuoteFromCustomer(customer, 0)
    const quotes = readQuotes()
    writeQuotes([quote, ...quotes])
    window.dispatchEvent(new Event('sved-quotes-updated'))
  }

  function navigate(view) {
    window.dispatchEvent(new CustomEvent('sved-navigate', { detail: { view } }))
  }

  function handleCreateAction() {
    if (!pendingItem) return
    const info = {
      clientName: String(draftInfo.clientName || '').trim(),
      address: String(draftInfo.address || '').trim(),
      phone: String(draftInfo.phone || '').trim(),
      email: String(draftInfo.email || '').trim(),
      orderNo: String(draftInfo.orderNo || '').trim()
    }

    try {
      if (selectedAction === 'customer') {
        createCustomerFromInfo(info)
        setStatusMsg('Client created from dropped data.')
        navigate('customers')
      } else if (selectedAction === 'quote') {
        createQuoteFromInfo(info)
        setStatusMsg('Offer created from dropped data.')
        navigate('customers')
      } else if (selectedAction === 'route-stop') {
        createRouteStopFromInfo(info)
        setStatusMsg('Route stop added from dropped data.')
        navigate('optimization')
      } else if (selectedAction === 'calendar') {
        createOrderFromInfo(info, true)
        setStatusMsg('Calendar task created from dropped data.')
        navigate('calendar')
      } else {
        createOrderFromInfo(info, false)
        setStatusMsg('Order created from dropped data.')
        navigate('orders')
      }
      setPendingItem(null)
    } catch (_e) {
      setStatusMsg('Failed to create item from dropped data.')
    }
  }

  function clearInbox() {
    if (!window.confirm('Clear all dropped items?')) return
    persistInbox([])
    setPendingItem(null)
  }

  function removeItem(id) {
    const next = dropInbox.filter((x) => x.id !== id)
    persistInbox(next)
    if (pendingItem?.id === id) setPendingItem(null)
  }

  return (
    <div className="drop-action-inbox">
      <div className="drop-action-title">Drop Here</div>
      <div
        className={`drop-action-zone ${dropActive ? 'active' : ''}`}
        onDragOver={(e) => e.preventDefault()}
        onDragEnter={() => setDropActive(true)}
        onDragLeave={() => setDropActive(false)}
        onDrop={onDropCapture}
      >
        Drop file, photo, text, or link
      </div>

      <div className="drop-action-buttons">
        <label className="drop-action-file-btn">
          Select
          <input
            type="file"
            multiple
            onChange={async (e) => {
              const files = e.target.files
              if (files && files.length > 0) await handleDroppedFiles(files)
              e.target.value = ''
            }}
          />
        </label>
        <button className="secondary" onClick={async () => {
          try {
            const text = await navigator.clipboard.readText()
            if (text) handleDroppedText(text)
          } catch (_e) {
            alert('Clipboard access denied.')
          }
        }}>Paste</button>
        <button className="secondary" onClick={clearInbox}>Clear</button>
      </div>

      {pendingItem && (
        <div className="drop-action-create-panel">
          <div className="drop-action-create-title">What should I create from this?</div>
          <div style={{ fontSize: 12, color: '#5f4e2a', marginBottom: 6 }}>
            Recommendation: {options.recommended || 'order'}
          </div>
          <select value={selectedAction} onChange={(e) => setSelectedAction(e.target.value)} style={{ width: '100%' }}>
            {options.list.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
          </select>

          <div className="drop-action-parsed" style={{ marginTop: 8 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Review & Edit Before Create</div>
            <label style={{ display: 'block', marginBottom: 4 }}>
              <div style={{ fontSize: 11 }}>Client Name</div>
              <input
                value={draftInfo.clientName}
                onChange={(e) => setDraftInfo((p) => ({ ...p, clientName: e.target.value }))}
                style={{ width: '100%' }}
              />
            </label>
            <label style={{ display: 'block', marginBottom: 4 }}>
              <div style={{ fontSize: 11 }}>Address</div>
              <input
                value={draftInfo.address}
                onChange={(e) => setDraftInfo((p) => ({ ...p, address: e.target.value }))}
                style={{ width: '100%' }}
              />
            </label>
            <label style={{ display: 'block', marginBottom: 4 }}>
              <div style={{ fontSize: 11 }}>Phone</div>
              <input
                value={draftInfo.phone}
                onChange={(e) => setDraftInfo((p) => ({ ...p, phone: e.target.value }))}
                style={{ width: '100%' }}
              />
            </label>
            <label style={{ display: 'block', marginBottom: 4 }}>
              <div style={{ fontSize: 11 }}>Email</div>
              <input
                value={draftInfo.email}
                onChange={(e) => setDraftInfo((p) => ({ ...p, email: e.target.value }))}
                style={{ width: '100%' }}
              />
            </label>
            <label style={{ display: 'block' }}>
              <div style={{ fontSize: 11 }}>Order No</div>
              <input
                value={draftInfo.orderNo}
                onChange={(e) => setDraftInfo((p) => ({ ...p, orderNo: e.target.value }))}
                style={{ width: '100%' }}
              />
            </label>
          </div>

          <button className="primary" style={{ marginTop: 8 }} onClick={handleCreateAction}>Create</button>

          {pendingItem.parsedInfo && (
            <div className="drop-action-parsed">
              {pendingItem.parsedInfo.clientName && <div><strong>Client:</strong> {pendingItem.parsedInfo.clientName}</div>}
              {pendingItem.parsedInfo.address && <div><strong>Address:</strong> {pendingItem.parsedInfo.address}</div>}
              {pendingItem.parsedInfo.phone && <div><strong>Phone:</strong> {pendingItem.parsedInfo.phone}</div>}
              {pendingItem.parsedInfo.email && <div><strong>Email:</strong> {pendingItem.parsedInfo.email}</div>}
              {pendingItem.parsedInfo.orderNo && <div><strong>Order No:</strong> {pendingItem.parsedInfo.orderNo}</div>}
            </div>
          )}
        </div>
      )}

      {statusMsg && <div className="drop-action-status">{statusMsg}</div>}

      <div className="drop-action-list">
        {dropInbox.slice(0, 10).map((item) => (
          <div key={item.id} className="drop-action-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <strong>{item.type}</strong>
              <button className="secondary" onClick={() => removeItem(item.id)} style={{ marginTop: 0, padding: '2px 6px' }}>x</button>
            </div>
            <div style={{ fontSize: 11, color: '#6e7a8a' }}>{item.name || 'item'}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
