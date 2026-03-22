import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../AuthContext'
import CalendarView from './CalendarView'
import SimpleMapView from './SimpleMapView'
import ChatPanel from './ChatPanel'
import AlarmCenter from './AlarmCenter'
import QuickNotes from './QuickNotes'
import { readScopedJson, writeScopedJson } from '../utils/tenantStorage'
import { postFieldSyncBatch } from '../utils/fieldSync'

const KEY_STOP_LOGS = 'sved_field_stop_logs'
const KEY_SYNC_QUEUE = 'sved_field_sync_queue'
const KEY_LAST_LOCATION = 'sved_field_last_location'
const KEY_NOTIF_PREF = 'sved_field_notifications'
const KEY_DROP_INBOX = 'sved_field_drop_inbox'

function loadArray(key) {
  const list = readScopedJson(key, [])
  return Array.isArray(list) ? list : []
}

function loadMap(key) {
  const value = readScopedJson(key, {})
  return value && typeof value === 'object' ? value : {}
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

function parseStructuredDropInfo(textInput) {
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

  const nameLine = lines.find((line) => /(klient|customer|name|emri)/i.test(line))
  if (nameLine) {
    const clean = nameLine.replace(/^(klienti?|customer|name|emri)\s*[:\-]?\s*/i, '').trim()
    setIfEmpty('clientName', clean || nameLine)
  }

  const hasAny = Object.values(out).some(Boolean)
  return hasAny ? out : null
}

function normalizeText(value) {
  return String(value || '').trim().toLowerCase()
}

function collectAssignees(order) {
  const values = []
  const keys = [
    'assignedTo',
    'assignedUser',
    'assignedUsername',
    'worker',
    'workerName',
    'workerUsername',
    'technician',
    'responsible',
    'employee',
    'assignee',
    'owner',
    'username',
    'user'
  ]

  keys.forEach((k) => {
    const v = order?.[k]
    if (!v) return
    if (typeof v === 'string') values.push(v)
    if (typeof v === 'object') {
      if (v.username) values.push(v.username)
      if (v.name) values.push(v.name)
    }
  })

  return values.map(normalizeText).filter(Boolean)
}

function isOrderForWorker(order, username) {
  const me = normalizeText(username)
  if (!me) return false
  const assignees = collectAssignees(order)
  if (assignees.length === 0) return false
  return assignees.some((a) => a === me || a.includes(me) || me.includes(a))
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsDataURL(file)
  })
}

async function compressImage(file, maxWidth = 1280, quality = 0.72) {
  const original = await fileToDataUrl(file)
  if (!String(file?.type || '').startsWith('image/')) return original

  const img = new Image()
  await new Promise((resolve, reject) => {
    img.onload = () => resolve(true)
    img.onerror = () => reject(new Error('Failed to decode image'))
    img.src = original
  })

  const srcW = Number(img.naturalWidth || img.width || 0)
  const srcH = Number(img.naturalHeight || img.height || 0)
  if (srcW <= 0 || srcH <= 0) return original

  const scale = srcW > maxWidth ? maxWidth / srcW : 1
  const outW = Math.max(1, Math.round(srcW * scale))
  const outH = Math.max(1, Math.round(srcH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  if (!ctx) return original
  ctx.drawImage(img, 0, 0, outW, outH)
  return canvas.toDataURL('image/jpeg', quality)
}

function orderPosition(order) {
  const lat = Number(order?.lat)
  const lon = Number(order?.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  return [lat, lon]
}

function distanceKm(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0
  const R = 6371
  const dLat = (b[0] - a[0]) * Math.PI / 180
  const dLon = (b[1] - a[1]) * Math.PI / 180
  const s1 = Math.sin(dLat / 2)
  const s2 = Math.sin(dLon / 2)
  const aa = s1 * s1 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * s2 * s2
  const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1 - aa))
  return R * c
}

function optimizeNearestStops(startPos, stops) {
  const withPos = stops.filter((s) => orderPosition(s))
  const withoutPos = stops.filter((s) => !orderPosition(s))
  if (withPos.length === 0) return [...stops]

  const remaining = [...withPos]
  const ordered = []
  let current = Array.isArray(startPos) ? startPos : orderPosition(remaining[0])

  while (remaining.length > 0) {
    let nearestIdx = 0
    let nearestDist = distanceKm(current, orderPosition(remaining[0]))
    for (let i = 1; i < remaining.length; i += 1) {
      const d = distanceKm(current, orderPosition(remaining[i]))
      if (d < nearestDist) {
        nearestDist = d
        nearestIdx = i
      }
    }
    const picked = remaining.splice(nearestIdx, 1)[0]
    ordered.push(picked)
    current = orderPosition(picked)
  }

  return [...ordered, ...withoutPos]
}

function MobileRouteOps({
  stops,
  stopLogs,
  livePos,
  isOnline,
  syncing,
  queueSize,
  onStopAction,
  onPhotoUpload
}) {
  const [onlyOpen, setOnlyOpen] = useState(true)
  const [todayOnly, setTodayOnly] = useState(true)
  const [routeSuggestions, setRouteSuggestions] = useState([])

  const orderedStops = useMemo(() => stops, [stops])

  function isCompleted(order) {
    return stopLogs?.[order?.id]?.lastAction === 'completed'
  }

  function plannedYmd(stop) {
    return String(stop?.date || (stop?.start ? String(stop.start).split('T')[0] : ''))
  }

  const visibleStops = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    const base = todayOnly ? orderedStops.filter((s) => plannedYmd(s) === today) : orderedStops
    if (!onlyOpen) return base
    return base.filter((s) => !isCompleted(s))
  }, [orderedStops, onlyOpen, todayOnly, stopLogs])

  const completedCount = useMemo(() => orderedStops.filter((s) => isCompleted(s)).length, [orderedStops, stopLogs])

  const totalKm = useMemo(() => {
    if (visibleStops.length <= 1) return 0
    let total = 0
    let prev = livePos && Number.isFinite(Number(livePos.lat)) && Number.isFinite(Number(livePos.lon))
      ? [Number(livePos.lat), Number(livePos.lon)]
      : orderPosition(visibleStops[0])
    for (const stop of visibleStops) {
      const pos = orderPosition(stop)
      if (!prev || !pos) continue
      total += distanceKm(prev, pos)
      prev = pos
    }
    return total
  }, [visibleStops, livePos])

  function calcRouteDistanceKm(list, start) {
    if (!Array.isArray(list) || list.length === 0) return 0
    let total = 0
    let prev = start || orderPosition(list[0])
    for (const stop of list) {
      const pos = orderPosition(stop)
      if (!prev || !pos) continue
      total += distanceKm(prev, pos)
      prev = pos
    }
    return total
  }

  function suggestionPreview(list) {
    return list.slice(0, 3).map((s) => `#${s.orderNo || s.id}`).join(' • ')
  }

  function suggestQuickOrder() {
    const start = livePos && Number.isFinite(Number(livePos.lat)) && Number.isFinite(Number(livePos.lon))
      ? [Number(livePos.lat), Number(livePos.lon)]
      : null
    if (visibleStops.length === 0) {
      setRouteSuggestions([])
      return
    }

    const planOrder = [...visibleStops]
    const nearestOrder = optimizeNearestStops(start, visibleStops)
    const nearestOrderAlt = nearestOrder.length > 1
      ? [nearestOrder[0], ...optimizeNearestStops(orderPosition(nearestOrder[1]) || start, nearestOrder.slice(1))]
      : [...nearestOrder]

    const options = [
      { id: 'plan', title: 'Web plan order', list: planOrder },
      { id: 'nearest', title: 'Nearest from current GPS', list: nearestOrder },
      { id: 'alt', title: 'Nearest alternative', list: nearestOrderAlt }
    ].map((x) => ({
      ...x,
      km: calcRouteDistanceKm(x.list, start),
      preview: suggestionPreview(x.list)
    }))

    setRouteSuggestions(options)
  }

  function plannedLabel(stop) {
    const startRaw = String(stop?.start || '')
    const endRaw = String(stop?.end || '')
    const start = startRaw.includes('T') ? startRaw.split('T')[1].slice(0, 5) : ''
    const end = endRaw.includes('T') ? endRaw.split('T')[1].slice(0, 5) : ''
    if (start && end) return `${start}-${end}`
    if (start) return start
    return 'Unscheduled'
  }

  function openNavigation(stop) {
    const hasCoords = Number.isFinite(Number(stop?.lat)) && Number.isFinite(Number(stop?.lon))
    const destination = hasCoords
      ? `${Number(stop.lat)},${Number(stop.lon)}`
      : String(stop?.address || stop?.client || '')
    if (!destination) return
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  function dialCustomer(stop) {
    const raw = String(stop?.phone || '').trim()
    if (!raw) {
      alert('No phone number on this order.')
      return
    }
    const phone = raw.replace(/\s+/g, '')
    window.location.href = `tel:${phone}`
  }

  function openWaze(stop) {
    const hasCoords = Number.isFinite(Number(stop?.lat)) && Number.isFinite(Number(stop?.lon))
    const target = hasCoords
      ? `${Number(stop.lat)},${Number(stop.lon)}`
      : String(stop?.address || stop?.client || '')
    if (!target) {
      alert('No destination available.')
      return
    }
    window.open(`https://waze.com/ul?q=${encodeURIComponent(target)}&navigate=yes`, '_blank', 'noopener,noreferrer')
  }

  async function copyAddress(stop) {
    const address = String(stop?.address || stop?.client || '').trim()
    if (!address) {
      alert('No address on this order.')
      return
    }
    try {
      await navigator.clipboard.writeText(address)
      alert('Address copied.')
    } catch (_e) {
      alert('Clipboard blocked on this browser.')
    }
  }

  function openOrderDetails(stop) {
    window.dispatchEvent(new CustomEvent('sved-navigate', { detail: { view: 'calendar' } }))
    window.dispatchEvent(new CustomEvent('sved-open-order-details', { detail: stop }))
  }

  function openWhatsApp(stop) {
    const raw = String(stop?.phone || '').trim()
    if (!raw) {
      alert('No phone number for WhatsApp.')
      return
    }
    const phone = raw.replace(/[^\d+]/g, '')
    window.open(`https://wa.me/${encodeURIComponent(phone.replace(/^\+/, ''))}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="field-mobile-route-app">
      <div className="field-mobile-route-head">
        <div className="field-mobile-route-title">Route Pilot</div>
        <div className="field-mobile-route-stats">
          <span>{visibleStops.length} open</span>
          <span>{completedCount} done</span>
          <span>{totalKm.toFixed(1)} km</span>
          <span>{isOnline ? 'online' : 'offline'}{syncing ? ' • syncing' : ''} • q{queueSize}</span>
          <span>Web plan locked</span>
        </div>
      </div>

      <div className="field-mobile-route-actions">
        <button className="secondary" onClick={() => setTodayOnly((v) => !v)}>{todayOnly ? 'Today' : 'All days'}</button>
        <button className="secondary" onClick={() => setOnlyOpen((v) => !v)}>{onlyOpen ? 'Show all' : 'Only open'}</button>
        <button className="primary" onClick={suggestQuickOrder}>Suggest quick route</button>
      </div>

      {routeSuggestions.length > 0 && (
        <div className="field-mobile-route-suggestions">
          <div className="field-mobile-route-suggestions-title">Quick suggestions (plan stays locked)</div>
          {routeSuggestions.map((opt) => (
            <div key={opt.id} className="field-mobile-route-suggestion-item">
              <div className="field-mobile-route-suggestion-head">
                <strong>{opt.title}</strong>
                <span>{opt.km.toFixed(1)} km</span>
              </div>
              <div className="field-mobile-route-suggestion-preview">{opt.preview || 'No stops'}</div>
            </div>
          ))}
        </div>
      )}

      <div className="field-mobile-route-list">
        {visibleStops.map((stop, idx) => {
          const log = stopLogs[stop.id] || null
          const done = isCompleted(stop)
          return (
            <article key={stop.id} className={`field-mobile-route-item ${done ? 'done' : ''}`}>
              <div className="field-mobile-route-item-head">
                <span className="field-mobile-route-index">{idx + 1}</span>
                <strong>#{stop.orderNo || stop.id}</strong>
                <span className="field-mobile-route-slot">{plannedLabel(stop)}</span>
                <span className="field-mobile-route-state">{log?.lastAction || 'pending'}</span>
              </div>
              <div className="field-mobile-route-address">{stop.address || stop.client || '-'}</div>
              <div className="field-mobile-route-options-grid">
                <button className="field-mobile-route-option-btn primary" onClick={() => openNavigation(stop)}>Navigate</button>
                <button className="field-mobile-route-option-btn secondary" onClick={() => openWaze(stop)}>Waze</button>
                <button className="field-mobile-route-option-btn secondary" onClick={() => dialCustomer(stop)}>Call</button>
                <button className="field-mobile-route-option-btn secondary" onClick={() => openWhatsApp(stop)}>WhatsApp</button>
                <button className="field-mobile-route-option-btn secondary" onClick={() => copyAddress(stop)}>Copy Address</button>
                <button className="field-mobile-route-option-btn secondary" onClick={() => openOrderDetails(stop)}>Details</button>
                <button className="field-mobile-route-option-btn secondary" onClick={() => onStopAction(stop, 'check-in')}>Check-in</button>
                <button className="field-mobile-route-option-btn secondary" onClick={() => onStopAction(stop, 'start-work')}>Start</button>
                <button className="field-mobile-route-option-btn secondary" onClick={() => onStopAction(stop, 'check-out')}>Check-out</button>
                <button className="field-mobile-route-option-btn primary" onClick={() => onStopAction(stop, 'completed')}>Complete</button>
                <label className="field-mobile-file-btn field-mobile-route-option-btn">
                  Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) onPhotoUpload(stop, f)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
            </article>
          )
        })}
        {visibleStops.length === 0 && <div className="field-mobile-route-empty">No stops in this filter.</div>}
      </div>
    </div>
  )
}

export default function FieldWorkerMobile({ workspaceConfig, panelPrefs, setPanelPrefs }) {
  const { current, logout } = useAuth()
  const [tab, setTab] = useState('calendar')
  const watchRef = useRef(null)
  const [isOnline, setIsOnline] = useState(() => navigator.onLine)
  const [stopLogs, setStopLogs] = useState(() => loadMap(KEY_STOP_LOGS))
  const [syncQueue, setSyncQueue] = useState(() => loadArray(KEY_SYNC_QUEUE))
  const [orders, setOrders] = useState(() => loadArray('sved_orders'))
  const [livePos, setLivePos] = useState(() => readScopedJson(KEY_LAST_LOCATION, null))
  const [liveError, setLiveError] = useState('')
  const [tracking, setTracking] = useState(false)
  const [notifEnabled, setNotifEnabled] = useState(() => Boolean(readScopedJson(KEY_NOTIF_PREF, false)))
  const [syncing, setSyncing] = useState(false)
  const [syncInfo, setSyncInfo] = useState('')
  const [dropInbox, setDropInbox] = useState(() => loadArray(KEY_DROP_INBOX))
  const [dropActive, setDropActive] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const [optimizationPlan, setOptimizationPlan] = useState(() => loadArray('sved_optimization_orders'))

  const notifPermission = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'

  useEffect(() => {
    function onOrdersUpdated() {
      setOrders(loadArray('sved_orders'))
    }
    window.addEventListener('sved-orders-updated', onOrdersUpdated)
    window.addEventListener('storage', onOrdersUpdated)
    return () => {
      window.removeEventListener('sved-orders-updated', onOrdersUpdated)
      window.removeEventListener('storage', onOrdersUpdated)
    }
  }, [])

  useEffect(() => {
    function onOptimizationPlanUpdated() {
      setOptimizationPlan(loadArray('sved_optimization_orders'))
    }
    window.addEventListener('sved-optimization-orders-updated', onOptimizationPlanUpdated)
    window.addEventListener('storage', onOptimizationPlanUpdated)
    return () => {
      window.removeEventListener('sved-optimization-orders-updated', onOptimizationPlanUpdated)
      window.removeEventListener('storage', onOptimizationPlanUpdated)
    }
  }, [])

  useEffect(() => {
    function onOnline() {
      setIsOnline(true)
    }
    function onOffline() {
      setIsOnline(false)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    if (!isOnline || syncing || syncQueue.length === 0) return

    let cancelled = false

    async function runSync() {
      setSyncing(true)
      setSyncInfo('Syncing offline actions...')
      try {
        const snapshot = [...syncQueue]
        const result = await postFieldSyncBatch(snapshot)
        if (cancelled) return
        setSyncQueue([])
        writeScopedJson(KEY_SYNC_QUEUE, [])
        setSyncInfo(`Synced ${result.sent} actions (${result.mode}).`)
        triggerNotification('Sync complete', `${result.sent} offline actions synced.`)
      } catch (e) {
        if (cancelled) return
        setSyncInfo(`Sync failed: ${e?.message || 'Unknown error'}`)
      } finally {
        if (!cancelled) setSyncing(false)
      }
    }

    runSync()
    return () => {
      cancelled = true
    }
  }, [isOnline, syncQueue, syncing])

  useEffect(() => {
    writeScopedJson(KEY_NOTIF_PREF, notifEnabled)
  }, [notifEnabled])

  useEffect(() => {
    writeScopedJson(KEY_DROP_INBOX, dropInbox)
  }, [dropInbox])

  useEffect(() => {
    return () => {
      if (watchRef.current && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current)
      }
    }
  }, [])

  const tabs = useMemo(() => {
    const list = [
      { id: 'calendar', label: 'Calendar' },
      { id: 'map', label: 'Map' },
      { id: 'optimization', label: 'Route' },
      { id: 'comms', label: 'Comms' }
    ]
    return list
  }, [])

  const fieldStops = useMemo(() => {
    const list = Array.isArray(orders) ? orders : []
    const mine = list.filter((o) => isOrderForWorker(o, current?.username || ''))
    const planIndex = new Map(
      (Array.isArray(optimizationPlan) ? optimizationPlan : []).map((x, i) => [String(x?.sourceOrderId || ''), i])
    )
    const sorted = [...mine].sort((a, b) => {
      const aStart = String(a?.start || '')
      const bStart = String(b?.start || '')
      const aHasStart = Boolean(aStart)
      const bHasStart = Boolean(bStart)
      if (aHasStart && bHasStart && aStart !== bStart) return aStart.localeCompare(bStart)
      if (aHasStart !== bHasStart) return aHasStart ? -1 : 1

      const ai = planIndex.has(String(a?.id || '')) ? planIndex.get(String(a?.id || '')) : Number.MAX_SAFE_INTEGER
      const bi = planIndex.has(String(b?.id || '')) ? planIndex.get(String(b?.id || '')) : Number.MAX_SAFE_INTEGER
      if (ai !== bi) return ai - bi

      const ad = String(a?.date || '')
      const bd = String(b?.date || '')
      if (ad !== bd) return ad.localeCompare(bd)
      return String(a?.orderNo || a?.id || '').localeCompare(String(b?.orderNo || b?.id || ''))
    })
    return sorted.slice(0, 50)
  }, [orders, current, optimizationPlan])

  function triggerNotification(title, body) {
    if (!notifEnabled) return
    if (typeof Notification === 'undefined') return
    if (Notification.permission !== 'granted') return
    try {
      new Notification(title, { body })
    } catch (_e) {}
  }

  async function requestNotificationPermission() {
    if (typeof Notification === 'undefined') {
      alert('Notifications are not supported on this browser.')
      return
    }
    try {
      const result = await Notification.requestPermission()
      if (result === 'granted') {
        setNotifEnabled(true)
        triggerNotification('Notifications enabled', 'You will receive field updates.')
      }
    } catch (_e) {}
  }

  function enqueueOfflineAction(action) {
    if (isOnline) return
    const nextItem = {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ...action,
      worker: {
        username: current?.username || null,
        companyId: current?.companyId || null,
        platform: current?.platform || null
      }
    }
    const next = [nextItem, ...syncQueue].slice(0, 500)
    setSyncQueue(next)
    writeScopedJson(KEY_SYNC_QUEUE, next)
  }

  function persistStopLog(next) {
    setStopLogs(next)
    writeScopedJson(KEY_STOP_LOGS, next)
  }

  function applyStopAction(order, actionType, meta = {}) {
    if (!order?.id) return
    const now = new Date().toISOString()
    const prev = stopLogs[order.id] || {
      orderId: order.id,
      orderNo: order.orderNo || '',
      address: order.address || '',
      actions: [],
      photos: []
    }
    const nextItem = {
      ...prev,
      orderNo: order.orderNo || prev.orderNo,
      address: order.address || prev.address,
      lastAction: actionType,
      lastAt: now,
      actions: [{ at: now, type: actionType, note: meta.note || '' }, ...(prev.actions || [])].slice(0, 50)
    }
    const next = { ...stopLogs, [order.id]: nextItem }
    persistStopLog(next)

    enqueueOfflineAction({
      kind: 'stop-action',
      at: now,
      orderId: order.id,
      orderNo: order.orderNo || '',
      actionType,
      meta
    })

    triggerNotification('Route update', `#${order.orderNo || order.id}: ${actionType}`)
  }

  async function handlePhotoUpload(order, file) {
    if (!order?.id || !file) return
    try {
      const dataUrl = await compressImage(file)
      const now = new Date().toISOString()
      const prev = stopLogs[order.id] || {
        orderId: order.id,
        orderNo: order.orderNo || '',
        address: order.address || '',
        actions: [],
        photos: []
      }
      const photo = {
        id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        at: now,
        name: file.name,
        dataUrl
      }
      const next = {
        ...stopLogs,
        [order.id]: {
          ...prev,
          photos: [photo, ...(prev.photos || [])].slice(0, 8),
          actions: [{ at: now, type: 'photo-uploaded', note: file.name }, ...(prev.actions || [])].slice(0, 50),
          lastAction: 'photo-uploaded',
          lastAt: now
        }
      }
      persistStopLog(next)
      enqueueOfflineAction({ kind: 'photo-upload', at: now, orderId: order.id, fileName: file.name })
      triggerNotification('Photo saved', `Photo added for order #${order.orderNo || order.id}`)
    } catch (_e) {
      alert('Failed to process photo.')
    }
  }

  function startLiveTracking() {
    if (!navigator.geolocation) {
      setLiveError('Geolocation not supported on this device.')
      return
    }
    setLiveError('')
    const id = navigator.geolocation.watchPosition(
      (position) => {
        const lat = Number(position.coords.latitude)
        const lon = Number(position.coords.longitude)
        const next = { lat, lon, at: new Date().toISOString(), accuracy: Number(position.coords.accuracy || 0) }
        setLivePos(next)
        writeScopedJson(KEY_LAST_LOCATION, next)
        window.dispatchEvent(new CustomEvent('sved-worker-location', { detail: { lat, lon } }))
      },
      (err) => {
        setLiveError(err?.message || 'Unable to get GPS location.')
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    )
    watchRef.current = id
    setTracking(true)
  }

  function stopLiveTracking() {
    if (watchRef.current && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchRef.current)
    }
    watchRef.current = null
    setTracking(false)
  }

  function pushDropItem(item) {
    setDropInbox((prev) => [item, ...prev].slice(0, 80))
    enqueueOfflineAction({
      kind: 'drop-capture',
      at: item.at,
      dataType: item.type,
      name: item.name || '',
      size: Number(item.size || 0)
    })
  }

  async function handleDroppedFiles(files) {
    const list = Array.from(files || [])
    for (const file of list) {
      const isImage = String(file.type || '').startsWith('image/')
      const dataUrl = isImage ? await compressImage(file) : await fileToDataUrl(file)
      let parsedInfo = null
      if (isTextLikeFile(file)) {
        try {
          const text = await fileToText(file)
          parsedInfo = parseStructuredDropInfo(text)
        } catch (_e) {}
      }
      const item = {
        id: `drop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        at: new Date().toISOString(),
        type: isImage ? 'photo' : 'file',
        name: file.name,
        mime: file.type || 'application/octet-stream',
        size: file.size || 0,
        dataUrl,
        parsedInfo
      }
      pushDropItem(item)
    }
  }

  function handleDroppedText(value, sourceType = 'text') {
    const text = String(value || '').trim()
    if (!text) return
    const looksLikeUrl = /^https?:\/\//i.test(text)
    const item = {
      id: `drop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      at: new Date().toISOString(),
      type: looksLikeUrl ? 'link' : sourceType,
      name: looksLikeUrl ? 'Link' : 'Text',
      text,
      size: text.length,
      parsedInfo: parseStructuredDropInfo(text)
    }
    pushDropItem(item)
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
    if (plain) handleDroppedText(plain, 'text')

    const url = dt.getData('text/uri-list')
    if (url) handleDroppedText(url, 'link')
  }

  function removeDropItem(id) {
    setDropInbox((prev) => prev.filter((x) => x.id !== id))
  }

  function clearDropInbox() {
    if (!window.confirm('Clear all captured drop items?')) return
    setDropInbox([])
  }

  return (
    <div className="field-mobile-shell">
      <header className="field-mobile-top">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div className="field-mobile-title">Field App</div>
            <div className="field-mobile-sub">{current?.username || 'worker'} • {current?.platform || 'mobile'}</div>
          </div>
          <button className="secondary field-mobile-logout" onClick={logout}>Logout</button>
        </div>
        <div className="field-mobile-head-pills">
          <span className="field-mobile-pill">{isOnline ? 'Online' : 'Offline'}</span>
          <span className="field-mobile-pill">Queue {syncQueue.length}</span>
          <span className="field-mobile-pill">GPS {tracking ? 'On' : 'Off'}</span>
        </div>
      </header>

      <div className="field-mobile-tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={`field-mobile-tab ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="field-mobile-guide-toggle">
        <button className="secondary" onClick={() => setShowGuide((v) => !v)} style={{ marginTop: 0 }}>
          {showGuide ? 'Hide guide' : 'Show guide'}
        </button>
      </div>

      {showGuide && (
        <div className="field-mobile-instructions">
          <strong>Udhëzime për terren:</strong>
          <div>1. Calendar: shiko të gjitha porosite dhe afatet.</div>
          <div>2. Map: live GPS i punetorit + lokacionet e puneve.</div>
          <div>3. Route: ndjek planin nga web dhe perdor te gjitha veprimet operative.</div>
          <div>4. Comms: chat i vogel; Alarm/Notes opsionale.</div>
          <div>5. Offline: veprimet ruhen ne queue dhe sinkronizohen kur kthehet interneti.</div>
        </div>
      )}

      <main className="field-mobile-content">
        {tab === 'calendar' && <CalendarView monthOnly />}

        {tab === 'map' && (
          <>
            <div className="field-mobile-panel">
              <div className="field-mobile-panel-title">Live Location</div>
              <div className="field-mobile-inline-actions">
                {!tracking ? (
                  <button className="primary" onClick={startLiveTracking}>Start GPS</button>
                ) : (
                  <button className="secondary" onClick={stopLiveTracking}>Stop GPS</button>
                )}
                <button className="secondary" onClick={requestNotificationPermission}>Enable Notifications</button>
              </div>
              <div className="field-mobile-status-row">
                <span>Network: <strong>{isOnline ? 'Online' : 'Offline'}</strong></span>
                <span>Queue: <strong>{syncQueue.length}</strong></span>
                <span>Notifications: <strong>{notifEnabled ? 'On' : 'Off'}</strong> ({notifPermission})</span>
              </div>
              {syncInfo && <div className="field-mobile-status-row"><span>{syncInfo}</span></div>}
              {livePos && (
                <div className="field-mobile-status-row">
                  <span>Lat: {Number(livePos.lat).toFixed(6)}</span>
                  <span>Lon: {Number(livePos.lon).toFixed(6)}</span>
                  <span>Accuracy: {Math.round(Number(livePos.accuracy || 0))}m</span>
                </div>
              )}
              {liveError && <div className="field-mobile-error">{liveError}</div>}
            </div>

            <div className="field-mobile-map-wrap">
              <SimpleMapView />
            </div>
          </>
        )}

        {tab === 'optimization' && (
          <>
            <MobileRouteOps
              stops={fieldStops}
              stopLogs={stopLogs}
              livePos={livePos}
              isOnline={isOnline}
              syncing={syncing}
              queueSize={syncQueue.length}
              onStopAction={applyStopAction}
              onPhotoUpload={handlePhotoUpload}
            />
          </>
        )}

        {tab === 'comms' && (
          <div className="field-mobile-comms">
            <div className="field-mobile-chat-small">
              <ChatPanel />
            </div>

            <div className="field-mobile-optional-controls">
              {workspaceConfig.widgets?.alarm && (
                <label>
                  <input
                    type="checkbox"
                    checked={panelPrefs.alarm !== false}
                    onChange={(e) => setPanelPrefs((prev) => ({ ...prev, alarm: e.target.checked }))}
                  />{' '}
                  Show Alarm
                </label>
              )}
              {workspaceConfig.widgets?.quickNotes && (
                <label>
                  <input
                    type="checkbox"
                    checked={panelPrefs.quickNotes !== false}
                    onChange={(e) => setPanelPrefs((prev) => ({ ...prev, quickNotes: e.target.checked }))}
                  />{' '}
                  Show Notes
                </label>
              )}
            </div>

            {workspaceConfig.widgets?.alarm && panelPrefs.alarm !== false && <AlarmCenter />}
            {workspaceConfig.widgets?.quickNotes && panelPrefs.quickNotes !== false && <QuickNotes username={current?.username} />}

            <div className="field-mobile-panel">
              <div className="field-mobile-panel-title">Drop Here (file, photo, text, link)</div>
              <div
                className={`field-mobile-dropzone ${dropActive ? 'active' : ''}`}
                onDragOver={(e) => e.preventDefault()}
                onDragEnter={() => setDropActive(true)}
                onDragLeave={() => setDropActive(false)}
                onDrop={onDropCapture}
              >
                <div>Drop here: files, photos, copied text, or links</div>
                <div style={{ marginTop: 6, fontSize: 12, color: '#587491' }}>Tip: You can also paste text/link while this panel is open.</div>
                <div className="field-mobile-inline-actions">
                  <label className="field-mobile-file-btn">
                    Select files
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
                      if (text) handleDroppedText(text, 'text')
                    } catch (_e) {
                      alert('Clipboard access denied.')
                    }
                  }}>
                    Paste text/link
                  </button>
                  <button className="secondary" onClick={clearDropInbox}>Clear</button>
                </div>
              </div>

              <div className="field-mobile-drop-list">
                {dropInbox.map((item) => (
                  <div key={item.id} className="field-mobile-drop-item">
                    <div className="field-mobile-stop-head">
                      <strong>{item.type}</strong>
                      <button className="secondary" onClick={() => removeDropItem(item.id)} style={{ marginTop: 0, padding: '2px 6px' }}>x</button>
                    </div>
                    <div style={{ fontSize: 12, color: '#4f6c89' }}>{item.name || 'item'} • {new Date(item.at).toLocaleString()}</div>
                    {item.parsedInfo && (
                      <div className="field-mobile-parsed-box">
                        <div className="field-mobile-parsed-title">Captured Info</div>
                        {item.parsedInfo.clientName && <div><strong>Client:</strong> {item.parsedInfo.clientName}</div>}
                        {item.parsedInfo.address && <div><strong>Address:</strong> {item.parsedInfo.address}</div>}
                        {item.parsedInfo.phone && <div><strong>Phone:</strong> {item.parsedInfo.phone}</div>}
                        {item.parsedInfo.email && <div><strong>Email:</strong> {item.parsedInfo.email}</div>}
                        {item.parsedInfo.orderNo && <div><strong>Order No:</strong> {item.parsedInfo.orderNo}</div>}
                      </div>
                    )}
                    {item.type === 'photo' && item.dataUrl && <img src={item.dataUrl} alt={item.name || 'photo'} style={{ marginTop: 6, maxHeight: 130, maxWidth: '100%', borderRadius: 6, border: '1px solid #d3dfec' }} />}
                    {item.type === 'file' && item.dataUrl && (
                      <a href={item.dataUrl} download={item.name || 'file'} style={{ display: 'inline-block', marginTop: 6, fontSize: 12 }}>
                        Download {item.name || 'file'}
                      </a>
                    )}
                    {(item.type === 'text' || item.type === 'link') && item.text && <div style={{ marginTop: 6, fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{item.text}</div>}
                  </div>
                ))}
                {dropInbox.length === 0 && <div style={{ fontSize: 12, color: '#607c98' }}>No dropped items yet.</div>}
              </div>
            </div>

            <div className="field-mobile-panel">
              <div className="field-mobile-panel-title">Operational Recommendations</div>
              <div>1. Përdor Check-in kur mbërrin te klienti dhe Complete kur mbaron punën.</div>
              <div>2. Ngarko të paktën 1 foto për çdo punë të kryer.</div>
              <div>3. Mbaj GPS aktiv gjatë turnit për gjurmim më të saktë.</div>
              <div>4. Në offline, vazhdo normalisht: queue sinkronizohet automatikisht online.</div>
              <div>5. Aktivizo notifications për alarmet kritike dhe update-et e rrugës.</div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
