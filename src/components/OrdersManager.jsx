import React, { useState, useEffect } from 'react'
import OrderForm from './OrderForm'
import OrderDetails from './OrderDetails'
import * as XLSX from 'xlsx'
import { getOrderReportByKey, listReportsByOrder } from '../utils/pdfStore'
import { readScopedJson, writeScopedJson } from '../utils/tenantStorage'

const STORAGE_KEY = 'sved_orders'
const STORAGE_KEY_CUSTOMERS = 'sved_customers'

function normalizeHeader(value){
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function inferMapping(headers){
  const mapped = {
    orderNo: '',
    title: '',
    client: '',
    address: '',
    date: '',
    start: '',
    end: '',
    status: '',
    color: '',
    billingProvider: '',
    billingStatus: '',
    billingReference: '',
    fortnoxInvoiceNo: '',
    fortnoxVoucherNo: '',
    fortnoxStatus: ''
  }

  headers.forEach(h => {
    const n = normalizeHeader(h)
    if(!mapped.orderNo && /orderno|ordernumber|orderid|nummer/.test(n)) mapped.orderNo = h
    else if(!mapped.title && /title|subject|description|service/.test(n)) mapped.title = h
    else if(!mapped.client && /client|customer|kund|name/.test(n)) mapped.client = h
    else if(!mapped.address && /address|adress|street|gata/.test(n)) mapped.address = h
    else if(!mapped.start && /start|from|fran|starttime/.test(n)) mapped.start = h
    else if(!mapped.end && /end|to|tom|slut/.test(n)) mapped.end = h
    else if(!mapped.date && /date|datum|day/.test(n)) mapped.date = h
    else if(!mapped.status && /status|state/.test(n)) mapped.status = h
    else if(!mapped.color && /color|colour|farg/.test(n)) mapped.color = h
    else if(!mapped.billingProvider && /billingprovider|invoiceprovider|faktura|fakturering|qliro|svea|klarna/.test(n)) mapped.billingProvider = h
    else if(!mapped.billingStatus && /billingstatus|invoicestatus|paymentstatus|fakturastatus/.test(n)) mapped.billingStatus = h
    else if(!mapped.billingReference && /billingreference|invoicereference|invoiceno|fakturareferens|fakturanummer/.test(n)) mapped.billingReference = h
    else if(!mapped.fortnoxInvoiceNo && /fortnoxinvoiceno|fortnoxinvoice|fortnoxfaktura/.test(n)) mapped.fortnoxInvoiceNo = h
    else if(!mapped.fortnoxVoucherNo && /fortnoxvoucherno|fortnoxverifikat|voucher/.test(n)) mapped.fortnoxVoucherNo = h
    else if(!mapped.fortnoxStatus && /fortnoxstatus|bookkeepingstatus|bokforingsstatus/.test(n)) mapped.fortnoxStatus = h
  })

  return mapped
}

function parseCsvLine(line){
  const out = []
  let cur = ''
  let inQuotes = false
  for(let i = 0; i < line.length; i++){
    const ch = line[i]
    if(ch === '"'){
      if(inQuotes && line[i + 1] === '"'){
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if(ch === ',' && !inQuotes){
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out.map(v => v.trim())
}

function parseCsv(text){
  const lines = text.replace(/\r/g, '').split('\n').filter(Boolean)
  if(lines.length === 0) return { headers: [], rows: [] }
  const headers = parseCsvLine(lines[0])
  const rows = lines.slice(1).map(line => {
    const cols = parseCsvLine(line)
    const row = {}
    headers.forEach((h, i) => { row[h] = cols[i] || '' })
    return row
  })
  return { headers, rows }
}

function parseImportRows(rawRows, mapping){
  const parsed = []
  const errors = []

  rawRows.forEach((r, idx) => {
    const orderNo = (mapping.orderNo ? String(r[mapping.orderNo] || '') : '').trim()
    const title = (mapping.title ? String(r[mapping.title] || '') : '').trim()
    const client = (mapping.client ? String(r[mapping.client] || '') : '').trim()
    const address = (mapping.address ? String(r[mapping.address] || '') : '').trim()
    const status = (mapping.status ? String(r[mapping.status] || '') : 'live').trim().toLowerCase() || 'live'
    const color = (mapping.color ? String(r[mapping.color] || '') : 'green').trim().toLowerCase() || 'green'
    const billingProvider = (mapping.billingProvider ? String(r[mapping.billingProvider] || '') : 'none').trim().toLowerCase() || 'none'
    const billingStatus = (mapping.billingStatus ? String(r[mapping.billingStatus] || '') : 'not_invoiced').trim().toLowerCase() || 'not_invoiced'
    const billingReference = (mapping.billingReference ? String(r[mapping.billingReference] || '') : '').trim()
    const fortnoxInvoiceNo = (mapping.fortnoxInvoiceNo ? String(r[mapping.fortnoxInvoiceNo] || '') : '').trim()
    const fortnoxVoucherNo = (mapping.fortnoxVoucherNo ? String(r[mapping.fortnoxVoucherNo] || '') : '').trim()
    const fortnoxStatus = (mapping.fortnoxStatus ? String(r[mapping.fortnoxStatus] || '') : 'draft').trim().toLowerCase() || 'draft'
    const date = (mapping.date ? String(r[mapping.date] || '') : '').trim()
    const startVal = (mapping.start ? String(r[mapping.start] || '') : '').trim()
    const endVal = (mapping.end ? String(r[mapping.end] || '') : '').trim()

    if(!client && !title){
      errors.push(`Row ${idx + 2}: missing client/title`)
      return
    }

    const safeDate = date || new Date().toISOString().split('T')[0]
    const start = startVal
      ? (startVal.includes('T') ? startVal : `${safeDate}T${startVal}`)
      : `${safeDate}T08:00`
    const end = endVal
      ? (endVal.includes('T') ? endVal : `${safeDate}T${endVal}`)
      : `${safeDate}T10:00`

    parsed.push({
      orderNo,
      title: title || client,
      client: client || title,
      address,
      start,
      end,
      status,
      color,
      billingProvider,
      billingStatus,
      billingReference,
      bookkeepingProvider: 'fortnox',
      fortnoxInvoiceNo,
      fortnoxVoucherNo,
      fortnoxStatus,
      allDay: false
    })
  })

  return { parsed, errors }
}

function importKeyForOrder(order){
  const orderNo = String(order?.orderNo || '').trim().toLowerCase()
  if(orderNo) return `orderno:${orderNo}`
  return [
    String(order?.title || '').trim().toLowerCase(),
    String(order?.client || '').trim().toLowerCase(),
    String(order?.address || '').trim().toLowerCase(),
    String(order?.start || '').trim().toLowerCase()
  ].join('|')
}

function parseAssignedNames(order){
  if(Array.isArray(order?.assignedWorkers)){
    return order.assignedWorkers.filter(Boolean).map(x => String(x).trim()).filter(Boolean)
  }
  const raw = String(order?.assignedTo || '')
  if(!raw.trim()) return []
  return raw.split(',').map(x => x.trim()).filter(Boolean)
}

export default function OrdersManager({ readOnly = false }) {
  const [orders, setOrders] = useState(() => {
    try {
      const parsed = readScopedJson(STORAGE_KEY, null)
      if (parsed) return parsed
    } catch (e) {}
    return [
      { id: 'o1', title: 'Plantering — Anders', start:'2026-03-03T08:00', end:'2026-03-03T10:00', allDay:false, status: 'inprogress', client: 'Anders', address: 'Stockholm', color:'green', billingProvider:'qliro', billingStatus:'pending', billingReference:'QL-1001', bookkeepingProvider:'fortnox', fortnoxStatus:'queued', fortnoxInvoiceNo:'', fortnoxVoucherNo:'' },
      { id: 'o2', title: 'Delivery — Maria', start:'2026-03-05T09:00', end:'2026-03-05T11:00', allDay:false, status: 'live', client: 'Maria', address: 'Uppsala', color:'green', billingProvider:'svea', billingStatus:'not_invoiced', billingReference:'', bookkeepingProvider:'fortnox', fortnoxStatus:'draft', fortnoxInvoiceNo:'', fortnoxVoucherNo:'' },
      { id: 'o3', title: 'Return — Johan', start:'2026-02-28T13:00', end:'2026-02-28T15:00', allDay:false, status: 'delay', client: 'Johan', address: 'Göteborg', color:'orange', billingProvider:'none', billingStatus:'not_invoiced', billingReference:'', bookkeepingProvider:'fortnox', fortnoxStatus:'draft', fortnoxInvoiceNo:'', fortnoxVoucherNo:'' }
    ]
  })

  const [editing, setEditing] = useState(null)
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterStart, setFilterStart] = useState('')
  const [filterEnd, setFilterEnd] = useState('')
  const [searchField, setSearchField] = useState('orderNo')
  const [searchMode, setSearchMode] = useState('contains')
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFlags, setStatusFlags] = useState({
    live: true,
    inprogress: true,
    delay: true,
    done: true
  })
  const [showImport, setShowImport] = useState(false)
  const [importHeaders, setImportHeaders] = useState([])
  const [importRows, setImportRows] = useState([])
  const [importMapping, setImportMapping] = useState(inferMapping([]))
  const [importPreview, setImportPreview] = useState([])
  const [importErrors, setImportErrors] = useState([])
  const [importStrategy, setImportStrategy] = useState('skip')
  const [importFileName, setImportFileName] = useState('')
  const [isImportDragOver, setIsImportDragOver] = useState(false)
  const [sortBy, setSortBy] = useState('startAsc')
  const [quickFilter, setQuickFilter] = useState('all')
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [bulkStatus, setBulkStatus] = useState('inprogress')
  const [billingFilter, setBillingFilter] = useState('all')
  const [bulkBillingStatus, setBulkBillingStatus] = useState('not_invoiced')
  const [calendarDate, setCalendarDate] = useState(new Date().toISOString().slice(0, 10))
  const [calendarStartTime, setCalendarStartTime] = useState('08:00')
  const [calendarEndTime, setCalendarEndTime] = useState('10:00')
  const [fortnoxFilter, setFortnoxFilter] = useState('all')
  const [hoveredOrder, setHoveredOrder] = useState(null)
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 })
  const [workerOptions, setWorkerOptions] = useState([])
  const [orderReports, setOrderReports] = useState([])
  const [loadingReports, setLoadingReports] = useState(false)
  const [assignPickerOrderId, setAssignPickerOrderId] = useState(null)
  const [assignPickerSelected, setAssignPickerSelected] = useState([])
  const [detailsPanelWidth, setDetailsPanelWidth] = useState(500)
  const [detailsPanelHeight, setDetailsPanelHeight] = useState(580)
  const [detailsResize, setDetailsResize] = useState(null)

  function denyWrite(){
    if(!readOnly) return false
    alert('Read-only mode: write actions are locked for your account')
    return true
  }

  useEffect(() => {
    function loadWorkers(){
      try{
        const raw = localStorage.getItem('sved_users')
        const users = raw ? JSON.parse(raw) : []
        const names = (Array.isArray(users) ? users : [])
          .filter(u => u?.role !== 'admin')
          .map(u => String(u.username || '').trim())
          .filter(Boolean)
        setWorkerOptions(names)
      }catch(_e){
        setWorkerOptions([])
      }
    }
    loadWorkers()
    window.addEventListener('storage', loadWorkers)
    window.addEventListener('focus', loadWorkers)
    return () => {
      window.removeEventListener('storage', loadWorkers)
      window.removeEventListener('focus', loadWorkers)
    }
  }, [])

  useEffect(() => {
    let active = true
    async function loadReports(){
      if(!selectedOrder?.id){
        setOrderReports([])
        return
      }
      setLoadingReports(true)
      try{
        const list = await listReportsByOrder(selectedOrder.id)
        if(active) setOrderReports(list)
      }catch(_e){
        if(active) setOrderReports([])
      } finally {
        if(active) setLoadingReports(false)
      }
    }
    loadReports()
    return () => { active = false }
  }, [selectedOrder?.id, orders])

  useEffect(() => {
    if(!detailsResize) return

    function onMove(e){
      if(detailsResize.type === 'width'){
        const next = detailsResize.startWidth + (detailsResize.startX - e.clientX)
        setDetailsPanelWidth(Math.max(360, Math.min(860, next)))
      }
      if(detailsResize.type === 'height'){
        const next = detailsResize.startHeight + (detailsResize.startY - e.clientY)
        setDetailsPanelHeight(Math.max(360, Math.min(900, next)))
      }
    }

    function onUp(){
      setDetailsResize(null)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [detailsResize])

  useEffect(() => {
    try {
      writeScopedJson(STORAGE_KEY, orders)
      window.dispatchEvent(new Event('sved-orders-updated'))
    } catch (e) {}
  }, [orders])

  useEffect(() => {
    setSelectedIds(prev => {
      const validIds = new Set(orders.map(o => o.id))
      const next = new Set([...prev].filter(id => validIds.has(id)))
      return next
    })
    if (selectedOrder && !orders.find(o => o.id === selectedOrder.id)) {
      setSelectedOrder(null)
    }
  }, [orders, selectedOrder])

  function saveOrder(order) {
    if(denyWrite()) return
    if (order.id && orders.find(o => o.id === order.id)) {
      setOrders(orders.map(o => o.id === order.id ? order : o))
      if (selectedOrder && selectedOrder.id === order.id) {
        setSelectedOrder(order)
      }
    } else {
      setOrders([...orders, { ...order, id: 'o' + Date.now() }])
    }
    setEditing(null)
  }

  function exportCSV(){
    const rows = filteredOrders.map(o => [
      o.orderNo || o.id,
      o.title,
      o.client,
      o.address,
      o.start,
      o.end,
      o.status,
      o.color,
      o.priority,
      o.assignedTo,
      o.billingProvider || 'none',
      o.billingStatus || 'not_invoiced',
      o.billingReference || '',
      o.bookkeepingProvider || 'fortnox',
      o.fortnoxStatus || 'draft',
      o.fortnoxInvoiceNo || '',
      o.fortnoxVoucherNo || ''
    ].map(csvEscape).join(','))
    downloadCsv(rows, 'orders.csv')
  }

  function deleteOrder(id) {
    if(denyWrite()) return
    if (window.confirm('Are you sure?')) {
      setOrders(orders.filter(o => o.id !== id))
      setSelectedOrder(null)
    }
  }

  function refreshImportPreview(rows, mapping){
    const { parsed, errors } = parseImportRows(rows, mapping)
    setImportPreview(parsed)
    setImportErrors(errors)
  }

  async function processImportFile(file){
    if(!file) return
    setImportFileName(file.name)

    try{
      let headers = []
      let rows = []
      const lower = file.name.toLowerCase()

      if(lower.endsWith('.csv')){
        const text = await file.text()
        const parsed = parseCsv(text)
        headers = parsed.headers
        rows = parsed.rows
      } else if(lower.endsWith('.xlsx') || lower.endsWith('.xls')){
        const buffer = await file.arrayBuffer()
        const wb = XLSX.read(buffer, { type: 'array' })
        const firstSheet = wb.SheetNames[0]
        const ws = wb.Sheets[firstSheet]
        const jsonRows = XLSX.utils.sheet_to_json(ws, { defval: '' })
        rows = jsonRows
        headers = jsonRows[0] ? Object.keys(jsonRows[0]) : []
      } else if(lower.endsWith('.json')){
        const text = await file.text()
        const parsed = JSON.parse(text)
        if(Array.isArray(parsed)){
          rows = parsed
          headers = parsed[0] ? Object.keys(parsed[0]) : []
        } else {
          rows = [parsed]
          headers = Object.keys(parsed || {})
        }
      } else if(lower.endsWith('.txt')){
        const text = await file.text()
        const parsed = parseCsv(text)
        headers = parsed.headers
        rows = parsed.rows
      } else {
        alert('Supported: CSV, XLSX, XLS, JSON, TXT')
        return
      }

      setImportHeaders(headers)
      setImportRows(rows)
      const inferred = inferMapping(headers)
      setImportMapping(inferred)
      refreshImportPreview(rows, inferred)
    }catch(err){
      alert('Failed to parse file: ' + (err.message || 'unknown error'))
    }
  }

  async function onImportFileChange(e){
    const file = e.target.files?.[0]
    await processImportFile(file)
  }

  async function onImportDrop(e){
    e.preventDefault()
    e.stopPropagation()
    setIsImportDragOver(false)
    const file = e.dataTransfer?.files?.[0]
    await processImportFile(file)
  }

  function onMappingChange(field, value){
    const next = { ...importMapping, [field]: value }
    setImportMapping(next)
    refreshImportPreview(importRows, next)
  }

  function applyImport(){
    if(denyWrite()) return
    const { parsed, errors } = parseImportRows(importRows, importMapping)
    setImportErrors(errors)
    if(parsed.length === 0){
      alert('No valid rows to import')
      return
    }

    setOrders(prev => {
      const next = [...prev]
      const byKey = new Map()
      prev.forEach((o, i) => {
        byKey.set(importKeyForOrder(o), i)
      })

      const seenInFile = new Set()

      parsed.forEach(row => {
        const rowKey = importKeyForOrder(row)
        if(importStrategy !== 'add' && seenInFile.has(rowKey)) return
        seenInFile.add(rowKey)

        const existingIdx = byKey.get(rowKey)

        if(existingIdx !== undefined){
          if(importStrategy === 'skip') return
          if(importStrategy === 'update'){
            next[existingIdx] = {
              ...next[existingIdx],
              ...row,
              id: next[existingIdx].id
            }
            return
          }
        }

        const created = { ...row, id: 'o' + Date.now() + '_' + Math.floor(Math.random() * 1000) }
        next.push(created)
        if(importStrategy !== 'add'){
          byKey.set(rowKey, next.length - 1)
        }
      })

      return next
    })

    alert(`Import completed: ${parsed.length} valid rows`)
    setShowImport(false)
  }

  function formatDateOnly(value){
    if(!value) return ''
    return String(value).split('T')[0]
  }

  function csvEscape(value){
    return `"${String(value || '').replace(/"/g, '""')}"`
  }

  function downloadCsv(rows, filename){
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  function toComparableDate(order){
    return formatDateOnly(order.start || order.end || '')
  }

  const today = new Date().toISOString().slice(0, 10)

  const filteredOrders = orders.filter(o => {
    const statusFromFlag = !!statusFlags[o.status || 'live']
    const statusMatch = (filterStatus === 'all' || o.status === filterStatus) && statusFromFlag

    const fieldValue = String(
      searchField === 'orderNo' ? (o.orderNo || '') :
      searchField === 'client' ? (o.client || '') :
      searchField === 'address' ? (o.address || '') :
      (o.title || '')
    ).toLowerCase()
    const term = searchTerm.toLowerCase().trim()
    const searchMatch = !term || (searchMode === 'exact' ? fieldValue === term : fieldValue.includes(term))

    const startMatch = !filterStart || (o.start && formatDateOnly(o.start) >= filterStart)
    const endMatch = !filterEnd || (o.end && formatDateOnly(o.end) <= filterEnd)
    const billingMatch = billingFilter === 'all' || (o.billingStatus || 'not_invoiced') === billingFilter
    const fortnoxMatch = fortnoxFilter === 'all' || (o.fortnoxStatus || 'draft') === fortnoxFilter

    const dateRef = toComparableDate(o)
    const isOverdue = !!dateRef && dateRef < today && (o.status || 'live') !== 'done'
    const isToday = dateRef === today
    const isUpcoming = !!dateRef && dateRef > today
    const isUnassigned = !String(o.assignedTo || '').trim()
    const p = String(o.priority || '').toLowerCase()
    const isHighPriority = p === 'high' || p === 'urgent'

    let quickMatch = true
    if(quickFilter === 'today') quickMatch = isToday
    else if(quickFilter === 'upcoming') quickMatch = isUpcoming
    else if(quickFilter === 'overdue') quickMatch = isOverdue
    else if(quickFilter === 'unassigned') quickMatch = isUnassigned
    else if(quickFilter === 'highpriority') quickMatch = isHighPriority

    return statusMatch && searchMatch && startMatch && endMatch && quickMatch && billingMatch && fortnoxMatch
  }).sort((a, b) => {
    const aDate = toComparableDate(a)
    const bDate = toComparableDate(b)
    if(sortBy === 'startAsc') return aDate.localeCompare(bDate)
    if(sortBy === 'startDesc') return bDate.localeCompare(aDate)
    if(sortBy === 'clientAsc') return String(a.client || '').localeCompare(String(b.client || ''))
    if(sortBy === 'clientDesc') return String(b.client || '').localeCompare(String(a.client || ''))
    if(sortBy === 'status') return String(a.status || '').localeCompare(String(b.status || ''))
    if(sortBy === 'orderNo') return String(a.orderNo || a.id || '').localeCompare(String(b.orderNo || b.id || ''))
    return 0
  })

  const filteredIdSet = new Set(filteredOrders.map(o => o.id))
  const selectedInFilter = [...selectedIds].filter(id => filteredIdSet.has(id))
  const allFilteredSelected = filteredOrders.length > 0 && selectedInFilter.length === filteredOrders.length

  function toggleSelectOrder(id){
    setSelectedIds(prev => {
      const next = new Set(prev)
      if(next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAllFiltered(){
    setSelectedIds(prev => {
      const next = new Set(prev)
      if(allFilteredSelected){
        filteredOrders.forEach(o => next.delete(o.id))
      } else {
        filteredOrders.forEach(o => next.add(o.id))
      }
      return next
    })
  }

  function applyBulkStatus(){
    if(denyWrite()) return
    if(selectedIds.size === 0){
      alert('Select at least one order first')
      return
    }
    setOrders(prev => prev.map(o => selectedIds.has(o.id) ? { ...o, status: bulkStatus } : o))
  }

  function applyBulkBillingStatus(){
    if(denyWrite()) return
    if(selectedIds.size === 0){
      alert('Select at least one order first')
      return
    }
    setOrders(prev => prev.map(o => selectedIds.has(o.id) ? { ...o, billingStatus: bulkBillingStatus } : o))
  }

  function planSelectedInCalendar(){
    if(denyWrite()) return
    if(selectedIds.size === 0){
      alert('Select at least one order first')
      return
    }
    if(!calendarDate){
      alert('Pick a calendar date first')
      return
    }

    const nextStart = `${calendarDate}T${calendarStartTime || '08:00'}`
    const nextEnd = `${calendarDate}T${calendarEndTime || '10:00'}`
    setOrders(prev => prev.map(o => selectedIds.has(o.id)
      ? { ...o, start: nextStart, end: nextEnd, date: calendarDate, inCalendar: true, calendarPlannedAt: new Date().toISOString() }
      : o
    ))

    alert(`${selectedIds.size} order(s) planned in calendar on ${calendarDate}`)
  }

  function sendSelectedToOptimization(){
    if(denyWrite()) return
    if(selectedIds.size === 0){
      alert('Select at least one order first')
      return
    }

    const picked = orders.filter(o => selectedIds.has(o.id))
    const payload = picked.map(o => ({
      sourceOrderId: o.id,
      orderNo: o.orderNo || o.id,
      address: o.address || o.client || o.title || 'Unknown address',
      lat: Number.isFinite(Number(o.lat)) ? Number(o.lat) : null,
      lon: Number.isFinite(Number(o.lon)) ? Number(o.lon) : null,
      createdAt: Date.now()
    }))

    try{
      writeScopedJson('sved_optimization_orders', payload)
      setOrders(prev => prev.map(o => selectedIds.has(o.id)
        ? { ...o, inOptimization: true, optimizationSentAt: new Date().toISOString() }
        : o
      ))
      window.dispatchEvent(new Event('sved-optimization-orders-updated'))
      alert(`${payload.length} order(s) sent to optimization`)
    }catch(_e){
      alert('Failed to send selected orders to optimization')
    }
  }

  function syncSelectedToFortnox(){
    if(denyWrite()) return
    if(selectedIds.size === 0){
      alert('Select at least one order first')
      return
    }
    const stamp = new Date().toISOString()
    setOrders(prev => prev.map(o => {
      if(!selectedIds.has(o.id)) return o
      const baseNo = String(o.orderNo || o.id).replace(/[^a-zA-Z0-9]/g, '').slice(-8) || String(Date.now()).slice(-8)
      const invoiceNo = o.fortnoxInvoiceNo || `FN-INV-${baseNo}`
      const voucherNo = o.fortnoxVoucherNo || `FN-V-${baseNo}`
      return {
        ...o,
        bookkeepingProvider: 'fortnox',
        fortnoxStatus: 'synced',
        fortnoxInvoiceNo: invoiceNo,
        fortnoxVoucherNo: voucherNo,
        fortnoxSyncedAt: stamp,
        billingStatus: o.billingStatus === 'not_invoiced' ? 'sent' : o.billingStatus,
        billingReference: o.billingReference || invoiceNo
      }
    }))
    alert(`${selectedIds.size} order(s) synced to Fortnox`) 
  }

  function setAssignedWorkers(orderId, workers){
    if(denyWrite()) return
    const cleaned = workers.map(x => String(x).trim()).filter(Boolean)
    const assignedTo = cleaned.join(', ')
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, assignedWorkers: cleaned, assignedTo } : o))
    if(selectedOrder?.id === orderId){
      setSelectedOrder(prev => prev ? { ...prev, assignedWorkers: cleaned, assignedTo } : prev)
    }
  }

  function openAssignPicker(order){
    setAssignPickerOrderId(order.id)
    setAssignPickerSelected(parseAssignedNames(order))
  }

  function toggleAssignPickerName(name){
    setAssignPickerSelected(prev => prev.includes(name) ? prev.filter(x => x !== name) : [...prev, name])
  }

  function applyAssignPicker(){
    if(denyWrite()) return
    if(!assignPickerOrderId) return
    setAssignedWorkers(assignPickerOrderId, assignPickerSelected)
    setAssignPickerOrderId(null)
  }

  function startDetailsWidthResize(e){
    e.preventDefault()
    setDetailsResize({ type: 'width', startX: e.clientX, startWidth: detailsPanelWidth })
  }

  function startDetailsHeightResize(e){
    e.preventDefault()
    setDetailsResize({ type: 'height', startY: e.clientY, startHeight: detailsPanelHeight })
  }

  async function openReportByKey(key){
    try{
      const report = await getOrderReportByKey(key)
      if(!report?.blob){
        alert('Report not found')
        return
      }
      const blobUrl = URL.createObjectURL(report.blob)
      window.open(blobUrl, '_blank', 'noopener,noreferrer')
    }catch(_e){
      alert('Failed to open report')
    }
  }

  async function printReportByKey(key){
    try{
      const report = await getOrderReportByKey(key)
      if(!report?.blob){
        alert('Report not found')
        return
      }
      const blobUrl = URL.createObjectURL(report.blob)
      const printWin = window.open('', '_blank', 'noopener,noreferrer,width=1000,height=800')
      if(!printWin){
        alert('Popup blocked by browser')
        return
      }
      printWin.document.write(`<!doctype html><html><head><title>${report.fileName || 'report.pdf'}</title></head><body style="margin:0"><iframe src="${blobUrl}" style="border:0;width:100vw;height:100vh"></iframe></body></html>`)
      printWin.document.close()
      setTimeout(() => {
        try{ printWin.focus(); printWin.print() }catch(_e){}
      }, 450)
    }catch(_e){
      alert('Failed to print report')
    }
  }

  async function downloadReportByKey(key){
    try{
      const report = await getOrderReportByKey(key)
      if(!report?.blob){
        alert('Report not found')
        return
      }
      const blobUrl = URL.createObjectURL(report.blob)
      const a = document.createElement('a')
      a.href = blobUrl
      a.download = report.fileName || 'report.pdf'
      a.click()
      URL.revokeObjectURL(blobUrl)
    }catch(_e){
      alert('Failed to download report')
    }
  }

  function showOrderHover(e, order){
    const rect = e.currentTarget.getBoundingClientRect()
    setHoverPos({ x: rect.left + 8, y: rect.bottom + 6 })
    setHoveredOrder(order)
  }

  function markSelectedAsPaid(){
    if(denyWrite()) return
    if(selectedIds.size === 0){
      alert('Select at least one order first')
      return
    }
    setOrders(prev => prev.map(o => selectedIds.has(o.id)
      ? { ...o, billingStatus: 'paid', fortnoxStatus: 'booked' }
      : o
    ))
  }

  function duplicateSelected(){
    if(denyWrite()) return
    if(selectedIds.size === 0){
      alert('Select at least one order first')
      return
    }
    setOrders(prev => {
      const additions = prev
        .filter(o => selectedIds.has(o.id))
        .map((o, idx) => ({
          ...o,
          id: 'o' + Date.now() + '_' + idx,
          orderNo: o.orderNo ? `${o.orderNo}-copy` : ''
        }))
      return [...prev, ...additions]
    })
  }

  function deleteSelected(){
    if(denyWrite()) return
    if(selectedIds.size === 0){
      alert('Select at least one order first')
      return
    }
    if(!window.confirm(`Delete ${selectedIds.size} selected orders?`)) return
    const idsToDelete = new Set(selectedIds)
    setOrders(prev => prev.filter(o => !idsToDelete.has(o.id)))
    setSelectedIds(new Set())
    if(selectedOrder && idsToDelete.has(selectedOrder.id)) setSelectedOrder(null)
  }

  function exportSelectedCsv(){
    if(selectedIds.size === 0){
      alert('Select at least one order first')
      return
    }
    const selected = orders.filter(o => selectedIds.has(o.id))
    const rows = selected.map(o => [
      o.orderNo || o.id,
      o.title,
      o.client,
      o.address,
      o.start,
      o.end,
      o.status,
      o.priority,
      o.assignedTo,
      o.billingProvider || 'none',
      o.billingStatus || 'not_invoiced',
      o.billingReference || '',
      o.bookkeepingProvider || 'fortnox',
      o.fortnoxStatus || 'draft',
      o.fortnoxInvoiceNo || '',
      o.fortnoxVoucherNo || ''
    ].map(csvEscape).join(','))
    downloadCsv(rows, 'orders-selected.csv')
  }

  const todayCount = orders.filter(o => toComparableDate(o) === today).length
  const overdueCount = orders.filter(o => {
    const dateRef = toComparableDate(o)
    return !!dateRef && dateRef < today && (o.status || 'live') !== 'done'
  }).length
  const unassignedCount = orders.filter(o => !String(o.assignedTo || '').trim()).length
  const doneCount = orders.filter(o => (o.status || 'live') === 'done').length
  const invoicedCount = orders.filter(o => (o.billingStatus || 'not_invoiced') === 'sent').length
  const paidCount = orders.filter(o => (o.billingStatus || 'not_invoiced') === 'paid').length
  const fortnoxSyncedCount = orders.filter(o => (o.fortnoxStatus || 'draft') === 'synced' || (o.fortnoxStatus || 'draft') === 'booked').length

  const statusColors = {
    live: '#4CAF50',
    inprogress: '#2196F3',
    delay: '#ff9800',
    done: '#9E9E9E'
  }

  const btn = {
    neutral: { background:'#e8edf3', border:'1px solid #cbd7e4', color:'#24405c' },
    blue: { background:'#1f78d1', border:'1px solid #1f78d1', color:'#fff' },
    green: { background:'#1b8f4b', border:'1px solid #1b8f4b', color:'#fff' },
    teal: { background:'#0f8b8d', border:'1px solid #0f8b8d', color:'#fff' },
    orange: { background:'#e58a00', border:'1px solid #e58a00', color:'#fff' },
    red: { background:'#c6382c', border:'1px solid #c6382c', color:'#fff' },
    purple: { background:'#6a4bcf', border:'1px solid #6a4bcf', color:'#fff' }
  }

  function toggleStatusFlag(key){
    setStatusFlags(prev => ({ ...prev, [key]: !prev[key] }))
  }

  return (
    <div className="orders-manager erp-orders">
      {readOnly && (
        <div style={{ marginBottom: 8, fontSize: 12, color: '#7a5c1a', background: '#fff5da', border: '1px solid #f0d492', borderRadius: 6, padding: '6px 8px' }}>
          Read-only mode: create/edit/delete and bulk updates are locked.
        </div>
      )}
      <div className="erp-orders-header">
        <h2>Sok Order</h2>
        <div style={{display:'flex', gap:8}}>
          <button className="secondary" style={btn.neutral} onClick={() => setSelectedIds(new Set())}>Clear Selection</button>
          <button className="primary" style={btn.blue} disabled={readOnly} onClick={() => setEditing({})}>Ny Order</button>
        </div>
      </div>

      <div className="erp-search-panel">
        <div className="erp-search-row">
          <select value={searchField} onChange={e => setSearchField(e.target.value)}>
            <option value="orderNo">Ordernummer</option>
            <option value="title">Ordertitel</option>
            <option value="client">Kund</option>
            <option value="address">Adress</option>
          </select>
          <select value={searchMode} onChange={e => setSearchMode(e.target.value)}>
            <option value="contains">innehaller</option>
            <option value="exact">exakt</option>
          </select>
          <input
            type="text"
            placeholder="Sok..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
          <span>Fr.o.m</span>
          <input type="date" value={filterStart} onChange={e => setFilterStart(e.target.value)} />
          <span>T.o.m</span>
          <input type="date" value={filterEnd} onChange={e => setFilterEnd(e.target.value)} />
          <button className="secondary" disabled={readOnly} onClick={() => setShowImport(true)}>Import</button>
          <button className="secondary" onClick={exportCSV}>Export</button>
          <button
            className="secondary"
            onClick={() => {
              setFilterStart('')
              setFilterEnd('')
              setSearchTerm('')
              setFilterStatus('all')
              setQuickFilter('all')
              setSortBy('startAsc')
              setStatusFlags({ live: true, inprogress: true, delay: true, done: true })
              setBillingFilter('all')
              setFortnoxFilter('all')
            }}
          >
            Clear
          </button>
        </div>
        <div className="erp-status-row">
          <label><input type="checkbox" checked={statusFlags.live} onChange={() => toggleStatusFlag('live')} /> Live</label>
          <label><input type="checkbox" checked={statusFlags.inprogress} onChange={() => toggleStatusFlag('inprogress')} /> In progress</label>
          <label><input type="checkbox" checked={statusFlags.delay} onChange={() => toggleStatusFlag('delay')} /> Delayed</label>
          <label><input type="checkbox" checked={statusFlags.done} onChange={() => toggleStatusFlag('done')} /> Done</label>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="all">Alla</option>
            <option value="live">Live</option>
            <option value="inprogress">In progress</option>
            <option value="delay">Delayed</option>
            <option value="done">Done</option>
          </select>
          <select value={quickFilter} onChange={e => setQuickFilter(e.target.value)}>
            <option value="all">Quick: All</option>
            <option value="today">Quick: Today</option>
            <option value="upcoming">Quick: Upcoming</option>
            <option value="overdue">Quick: Overdue</option>
            <option value="unassigned">Quick: Unassigned</option>
            <option value="highpriority">Quick: High Priority</option>
          </select>
          <select value={sortBy} onChange={e => setSortBy(e.target.value)}>
            <option value="startAsc">Sort: Date ↑</option>
            <option value="startDesc">Sort: Date ↓</option>
            <option value="clientAsc">Sort: Client A-Z</option>
            <option value="clientDesc">Sort: Client Z-A</option>
            <option value="status">Sort: Status</option>
            <option value="orderNo">Sort: Order #</option>
          </select>
          <select value={billingFilter} onChange={e => setBillingFilter(e.target.value)}>
            <option value="all">Billing: All</option>
            <option value="not_invoiced">Billing: Not invoiced</option>
            <option value="pending">Billing: Pending</option>
            <option value="sent">Billing: Invoiced</option>
            <option value="paid">Billing: Paid</option>
            <option value="failed">Billing: Failed</option>
          </select>
          <select value={fortnoxFilter} onChange={e => setFortnoxFilter(e.target.value)}>
            <option value="all">Fortnox: All</option>
            <option value="draft">Fortnox: Draft</option>
            <option value="queued">Fortnox: Queued</option>
            <option value="synced">Fortnox: Synced</option>
            <option value="booked">Fortnox: Booked</option>
            <option value="error">Fortnox: Error</option>
          </select>
          <span className="erp-count">{filteredOrders.length} orders</span>
          <span className="erp-count" style={{marginLeft:0}}>Selected: {selectedIds.size}</span>
        </div>
        <div className="erp-status-row" style={{marginTop:10}}>
          <select value={bulkStatus} onChange={e => setBulkStatus(e.target.value)}>
            <option value="live">Set status: Live</option>
            <option value="inprogress">Set status: In progress</option>
            <option value="delay">Set status: Delayed</option>
            <option value="done">Set status: Done</option>
          </select>
          <button className="secondary" style={btn.green} disabled={readOnly} onClick={applyBulkStatus}>Apply Status</button>
          <button className="secondary" style={btn.purple} disabled={readOnly} onClick={duplicateSelected}>Duplicate Selected</button>
          <button className="secondary" style={btn.teal} onClick={exportSelectedCsv}>Export Selected</button>
          <button className="secondary" style={btn.red} disabled={readOnly} onClick={deleteSelected}>Delete Selected</button>
        </div>
        <div className="erp-status-row" style={{marginTop:10}}>
          <select value={bulkBillingStatus} onChange={e => setBulkBillingStatus(e.target.value)}>
            <option value="not_invoiced">Set billing: Not invoiced</option>
            <option value="pending">Set billing: Pending</option>
            <option value="sent">Set billing: Invoiced</option>
            <option value="paid">Set billing: Paid</option>
            <option value="failed">Set billing: Failed</option>
          </select>
          <button className="secondary" style={btn.orange} disabled={readOnly} onClick={applyBulkBillingStatus}>Apply Billing</button>
          <input type="date" value={calendarDate} onChange={e => setCalendarDate(e.target.value)} />
          <input type="time" value={calendarStartTime} onChange={e => setCalendarStartTime(e.target.value)} />
          <input type="time" value={calendarEndTime} onChange={e => setCalendarEndTime(e.target.value)} />
          <button className="secondary" style={btn.blue} disabled={readOnly} onClick={planSelectedInCalendar}>Plan in Calendar</button>
          <button className="secondary" style={btn.purple} disabled={readOnly} onClick={sendSelectedToOptimization}>Send to Optimization</button>
          <button className="secondary" style={btn.teal} disabled={readOnly} onClick={syncSelectedToFortnox}>Sync to Fortnox</button>
          <button className="secondary" style={btn.green} disabled={readOnly} onClick={markSelectedAsPaid}>Mark Paid</button>
        </div>
        <div style={{display:'flex',gap:16,alignItems:'center',marginTop:8,fontSize:12,color:'#46627f'}}>
          <span style={{display:'inline-flex',alignItems:'center',gap:6}}><span style={{display:'inline-block',width:28,height:5,background:'#1f9d3a',borderRadius:4,boxShadow:'0 0 0 1px rgba(0,0,0,0.08)'}}></span>In Calendar</span>
          <span style={{display:'inline-flex',alignItems:'center',gap:6}}><span style={{display:'inline-block',width:28,height:5,background:'#6a2fd1',borderRadius:4,boxShadow:'0 0 0 1px rgba(0,0,0,0.08)'}}></span>In Optimization</span>
        </div>
      </div>

      {showImport && (
        <div className="modal">
          <div className="modal-content" style={{maxWidth:'980px'}}>
            <h3>Import Orders (CSV/XLSX/JSON/TXT)</h3>
            <div style={{display:'flex', gap:10, alignItems:'center', marginBottom:10}}>
              <input type="file" accept=".csv,.xlsx,.xls,.json,.txt" onChange={onImportFileChange} />
              <select value={importStrategy} onChange={e => setImportStrategy(e.target.value)}>
                <option value="skip">Skip duplicates</option>
                <option value="update">Update duplicates</option>
                <option value="add">Add as new</option>
              </select>
              <button className="secondary" onClick={() => setShowImport(false)}>Close</button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault()
                setIsImportDragOver(true)
              }}
              onDragLeave={() => setIsImportDragOver(false)}
              onDrop={onImportDrop}
              style={{
                marginBottom: 10,
                border: isImportDragOver ? '2px solid #2a84d6' : '2px dashed #9bbbd9',
                background: isImportDragOver ? '#edf6ff' : '#f7fbff',
                color: '#275076',
                borderRadius: 8,
                padding: '12px 14px',
                fontSize: 13,
                fontWeight: 600,
                textAlign: 'center'
              }}
            >
              Drop here to capture data files (CSV, XLSX, XLS, JSON, TXT)
            </div>

            {importFileName && <div style={{marginBottom:8, fontSize:12, color:'#566'}}>File: {importFileName}</div>}

            {importHeaders.length > 0 && (
              <div style={{display:'grid', gridTemplateColumns:'repeat(3, minmax(180px, 1fr))', gap:'8px', marginBottom:'10px'}}>
                {['orderNo','title','client','address','date','start','end','status','color','billingProvider','billingStatus','billingReference','fortnoxStatus','fortnoxInvoiceNo','fortnoxVoucherNo'].map(field => (
                  <label key={field} style={{display:'flex', flexDirection:'column', gap:'4px', fontSize:'12px'}}>
                    {field}
                    <select value={importMapping[field] || ''} onChange={e => onMappingChange(field, e.target.value)}>
                      <option value="">(none)</option>
                      {importHeaders.map(h => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            )}

            {importErrors.length > 0 && (
              <div style={{marginBottom:10, padding:'8px', border:'1px solid #f0c5c5', background:'#fff5f5', borderRadius:'6px', maxHeight:'100px', overflow:'auto'}}>
                {importErrors.map((er, i) => <div key={i} style={{fontSize:12, color:'#922'}}>{er}</div>)}
              </div>
            )}

            <div style={{fontSize:12, marginBottom:8}}>Preview: {importPreview.length} valid rows</div>
            <div style={{maxHeight:'280px', overflow:'auto', border:'1px solid #ddd', borderRadius:'6px'}}>
              <table style={{width:'100%', borderCollapse:'collapse'}}>
                <thead>
                  <tr>
                    <th>OrderNo</th><th>Title</th><th>Client</th><th>Address</th><th>Start</th><th>Status</th><th>Billing</th><th>Billing status</th><th>Fortnox</th>
                  </tr>
                </thead>
                <tbody>
                  {importPreview.slice(0, 100).map((r, i) => (
                    <tr key={i}>
                      <td>{r.orderNo}</td><td>{r.title}</td><td>{r.client}</td><td>{r.address}</td><td>{r.start}</td><td>{r.status}</td><td>{r.billingProvider || 'none'}</td><td>{r.billingStatus || 'not_invoiced'}</td><td>{r.fortnoxStatus || 'draft'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{display:'flex', justifyContent:'flex-end', marginTop:10}}>
              <button className="primary" onClick={applyImport}>Import</button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <OrderForm
          order={editing}
          onSave={saveOrder}
          onClose={() => setEditing(null)}
        />
      )}

      <div style={{display:'grid', gridTemplateColumns:selectedOrder ? `minmax(0, 1fr) 6px ${detailsPanelWidth}px` : '1fr', gap:'8px'}}>
        <div className="erp-table-wrap" style={{overflow:'auto'}}>
          <table className="erp-orders-table">
            <thead>
              <tr>
                <th style={{width:28}}>
                  <input type="checkbox" aria-label="select all" checked={allFilteredSelected} onChange={toggleSelectAllFiltered} />
                </th>
                <th>Order #</th>
                <th>Datum</th>
                <th>Levtid</th>
                <th>Status</th>
                <th>Faturim</th>
                <th>Fortnox</th>
                <th>Kund</th>
                <th>Assigned</th>
                <th>Adress</th>
                <th style={{width:110}}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map(order => (
                <tr
                  key={order.id}
                  className={selectedOrder?.id === order.id ? 'selected' : ''}
                  onClick={() => setSelectedOrder(order)}
                >
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(order.id)}
                      onClick={e => e.stopPropagation()}
                      onChange={() => toggleSelectOrder(order.id)}
                    />
                  </td>
                  <td>
                    <div style={{display:'flex',flexDirection:'column',gap:4}}>
                      <div style={{display:'flex',gap:6,alignItems:'center'}}>
                        <span style={{display:'inline-block',width:24,height:5,borderRadius:4,background:order.inCalendar ? '#1f9d3a' : '#dbe5ef',boxShadow:order.inCalendar ? '0 0 0 1px rgba(18,82,31,0.25)' : 'none'}}></span>
                        <span style={{display:'inline-block',width:24,height:5,borderRadius:4,background:order.inOptimization ? '#6a2fd1' : '#dbe5ef',boxShadow:order.inOptimization ? '0 0 0 1px rgba(58,25,120,0.28)' : 'none'}}></span>
                      </div>
                      <span
                        onMouseEnter={(e) => showOrderHover(e, order)}
                        onMouseLeave={() => setHoveredOrder(null)}
                        style={{textDecoration:'underline dotted', cursor:'help'}}
                      >
                        {order.orderNo || order.id}
                      </span>
                    </div>
                  </td>
                  <td>{formatDateOnly(order.start)}</td>
                  <td>{formatDateOnly(order.end)}</td>
                  <td>
                    <span className="erp-status-pill" style={{background: statusColors[order.status] || '#9E9E9E'}}>
                      {order.status || 'live'}
                    </span>
                  </td>
                  <td>{(order.billingProvider || 'none').toUpperCase()} / {order.billingStatus || 'not_invoiced'}</td>
                  <td>{order.fortnoxStatus || 'draft'}</td>
                  <td>{order.client || '-'}</td>
                  <td onClick={e => e.stopPropagation()}>
                    <div style={{display:'flex',alignItems:'center',gap:6}}>
                      <span style={{fontSize:12,color:'#36506b',maxWidth:120,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>
                        {parseAssignedNames(order).join(', ') || '-'}
                      </span>
                      <button className="secondary" style={{...btn.neutral,padding:'2px 6px'}} onClick={() => openAssignPicker(order)}>Assign</button>
                    </div>
                  </td>
                  <td title={order.address || ''}>{order.address || '-'}</td>
                  <td>
                    <div className="erp-actions" onClick={e => e.stopPropagation()}>
                      <button style={btn.blue} onClick={() => setEditing(order)} title="Edit">✏</button>
                      <button style={btn.neutral} onClick={() => setSelectedOrder(order)} title="View">👁</button>
                      <button
                        style={btn.purple}
                        onClick={() => {
                          setOrders(prev => ([
                            ...prev,
                            {
                              ...order,
                              id: 'o' + Date.now(),
                              orderNo: order.orderNo ? `${order.orderNo}-copy` : ''
                            }
                          ]))
                        }}
                        title="Duplicate"
                      >
                        📄
                      </button>
                      <button style={btn.red} onClick={() => deleteOrder(order.id)} title="Delete">🗑</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {hoveredOrder && (
            <div
              style={{
                position: 'fixed',
                left: `${hoverPos.x}px`,
                top: `${hoverPos.y}px`,
                zIndex: 1200,
                width: '320px',
                background: '#ffffff',
                border: '1px solid #c8d7e8',
                borderRadius: '8px',
                boxShadow: '0 8px 22px rgba(24,44,73,0.22)',
                padding: '10px',
                pointerEvents: 'none'
              }}
            >
              <div style={{fontWeight:700, color:'#1c3a59', marginBottom:6}}>{hoveredOrder.title || hoveredOrder.client || 'Order'}</div>
              <div style={{fontSize:12, marginBottom:4}}><strong>Client:</strong> {hoveredOrder.client || '-'}</div>
              <div style={{fontSize:12, marginBottom:4}}><strong>Work:</strong> {hoveredOrder.info || hoveredOrder.category || hoveredOrder.title || '-'}</div>
              <div style={{fontSize:12, marginBottom:4}}><strong>Assigned:</strong> {hoveredOrder.assignedTo || '-'}</div>
              <div style={{fontSize:12, marginBottom:4}}><strong>Address:</strong> {hoveredOrder.address || '-'}</div>
              <div style={{fontSize:12}}><strong>Status:</strong> {hoveredOrder.status || 'live'} | <strong>Billing:</strong> {hoveredOrder.billingStatus || 'not_invoiced'}</div>
            </div>
          )}
        </div>

        {selectedOrder && (
          <div
            onMouseDown={startDetailsWidthResize}
            title="Resize details panel"
            style={{
              cursor:'col-resize',
              background:'linear-gradient(90deg,#d5e0ec,#b9cada)',
              borderRadius:4
            }}
          />
        )}

        {selectedOrder && (
          <div style={{display:'flex',flexDirection:'column',height:`${detailsPanelHeight}px`,minHeight:0}}>
            <div
              onMouseDown={startDetailsHeightResize}
              title="Resize details height"
              style={{
                cursor:'row-resize',
                height:6,
                background:'linear-gradient(180deg,#d5e0ec,#b9cada)',
                borderRadius:4,
                marginBottom:6
              }}
            />
            <div style={{overflow:'auto',minHeight:0}}>
            <h3 style={{marginTop:0}}>Order Details</h3>
            <div style={{
              backgroundColor: '#f9f9f9',
              padding: '16px',
              borderRadius: '4px',
              border: '1px solid #ddd'
            }}>
              <table style={{width: '100%', marginBottom: '16px'}}>
                <tbody>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Order ID:</td>
                    <td style={{padding: '8px'}}>{selectedOrder.id}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Title:</td>
                    <td style={{padding: '8px'}}>{selectedOrder.title}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Client:</td>
                    <td style={{padding: '8px'}}>{selectedOrder.client}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Assigned:</td>
                    <td style={{padding: '8px'}}>
                      <div style={{display:'flex',alignItems:'center',gap:8}}>
                        <span>{parseAssignedNames(selectedOrder).join(', ') || '-'}</span>
                        <button className="secondary" style={btn.neutral} onClick={() => openAssignPicker(selectedOrder)}>Choose Worker(s)</button>
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Address:</td>
                    <td style={{padding: '8px'}}>{selectedOrder.address}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Start:</td>
                    <td style={{padding: '8px'}}>{selectedOrder.start ? selectedOrder.start.replace('T',' ') : ''}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>End:</td>
                    <td style={{padding: '8px'}}>{selectedOrder.end ? selectedOrder.end.replace('T',' ') : ''}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>All Day:</td>
                    <td style={{padding: '8px'}}>{selectedOrder.allDay ? 'Yes' : 'No'}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Reminder:</td>
                    <td style={{padding: '8px'}}>{selectedOrder.reminder || 'None'}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Color:</td>
                    <td style={{padding: '8px'}}><span className={`color-tag color-${selectedOrder.color}`} /></td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Status:</td>
                    <td style={{padding: '8px'}}>
                      <select value={selectedOrder.status} onChange={e => {
                        const updated = {...selectedOrder, status: e.target.value}
                        setSelectedOrder(updated)
                        saveOrder(updated)
                      }}>
                        <option value="live">Live</option>
                        <option value="inprogress">In Progress</option>
                        <option value="delay">Delayed</option>
                        <option value="done">Done</option>
                      </select>
                    </td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Planing options:</td>
                    <td style={{padding: '8px'}}>
                      <label style={{display:'inline-flex',alignItems:'center',gap:6,marginRight:12}}>
                        <input
                          type="checkbox"
                          checked={!!selectedOrder.inCalendar}
                          onChange={e => {
                            const updated = {
                              ...selectedOrder,
                              inCalendar: e.target.checked,
                              calendarPlannedAt: e.target.checked ? (selectedOrder.calendarPlannedAt || new Date().toISOString()) : null
                            }
                            setSelectedOrder(updated)
                            saveOrder(updated)
                          }}
                        />
                        In Calendar
                      </label>
                      <label style={{display:'inline-flex',alignItems:'center',gap:6}}>
                        <input
                          type="checkbox"
                          checked={!!selectedOrder.inOptimization}
                          onChange={e => {
                            const updated = {
                              ...selectedOrder,
                              inOptimization: e.target.checked,
                              optimizationSentAt: e.target.checked ? (selectedOrder.optimizationSentAt || new Date().toISOString()) : null
                            }
                            setSelectedOrder(updated)
                            saveOrder(updated)
                          }}
                        />
                        In Optimization
                      </label>
                    </td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Billing provider:</td>
                    <td style={{padding: '8px'}}>
                      <select value={selectedOrder.billingProvider || 'none'} onChange={e => {
                        const updated = {...selectedOrder, billingProvider: e.target.value}
                        setSelectedOrder(updated)
                        saveOrder(updated)
                      }}>
                        <option value="none">None</option>
                        <option value="qliro">Qliro</option>
                        <option value="svea">Svea</option>
                        <option value="klarna">Klarna</option>
                        <option value="manual">Manual</option>
                      </select>
                    </td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Billing status:</td>
                    <td style={{padding: '8px'}}>
                      <select value={selectedOrder.billingStatus || 'not_invoiced'} onChange={e => {
                        const updated = {...selectedOrder, billingStatus: e.target.value}
                        setSelectedOrder(updated)
                        saveOrder(updated)
                      }}>
                        <option value="not_invoiced">Not invoiced</option>
                        <option value="pending">Pending</option>
                        <option value="sent">Invoiced</option>
                        <option value="paid">Paid</option>
                        <option value="failed">Failed</option>
                      </select>
                    </td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Billing reference:</td>
                    <td style={{padding: '8px'}}>
                      <input
                        value={selectedOrder.billingReference || ''}
                        onChange={e => {
                          const updated = {...selectedOrder, billingReference: e.target.value}
                          setSelectedOrder(updated)
                          saveOrder(updated)
                        }}
                        placeholder="Invoice ref"
                      />
                    </td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Bookkeeping:</td>
                    <td style={{padding: '8px'}}>{(selectedOrder.bookkeepingProvider || 'fortnox').toUpperCase()}</td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Fortnox status:</td>
                    <td style={{padding: '8px'}}>
                      <select value={selectedOrder.fortnoxStatus || 'draft'} onChange={e => {
                        const updated = {...selectedOrder, fortnoxStatus: e.target.value, bookkeepingProvider: 'fortnox'}
                        setSelectedOrder(updated)
                        saveOrder(updated)
                      }}>
                        <option value="draft">Draft</option>
                        <option value="queued">Queued</option>
                        <option value="synced">Synced</option>
                        <option value="booked">Booked</option>
                        <option value="error">Error</option>
                      </select>
                    </td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Fortnox invoice #:</td>
                    <td style={{padding: '8px'}}>
                      <input
                        value={selectedOrder.fortnoxInvoiceNo || ''}
                        onChange={e => {
                          const updated = {...selectedOrder, fortnoxInvoiceNo: e.target.value, bookkeepingProvider: 'fortnox'}
                          setSelectedOrder(updated)
                          saveOrder(updated)
                        }}
                        placeholder="FN-INV-..."
                      />
                    </td>
                  </tr>
                  <tr>
                    <td style={{fontWeight: 'bold', padding: '8px'}}>Fortnox voucher #:</td>
                    <td style={{padding: '8px'}}>
                      <input
                        value={selectedOrder.fortnoxVoucherNo || ''}
                        onChange={e => {
                          const updated = {...selectedOrder, fortnoxVoucherNo: e.target.value, bookkeepingProvider: 'fortnox'}
                          setSelectedOrder(updated)
                          saveOrder(updated)
                        }}
                        placeholder="FN-V-..."
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
              <div style={{marginBottom:12, padding:'10px', border:'1px solid #d9e4ef', borderRadius:6, background:'#fff'}}>
                <h4 style={{margin:'0 0 8px 0'}}>Report Archive (PDF)</h4>
                {loadingReports && <div style={{fontSize:12}}>Loading reports...</div>}
                {!loadingReports && orderReports.length === 0 && <div style={{fontSize:12,color:'#607d98'}}>No reports saved yet for this order.</div>}
                {!loadingReports && orderReports.length > 0 && (
                  <div style={{display:'grid', gap:6}}>
                    {orderReports.map(r => (
                      <div key={r.key} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,border:'1px solid #e4edf5',borderRadius:6,padding:'6px 8px'}}>
                        <div style={{fontSize:12}}>
                          <div style={{fontWeight:600}}>{r.fileName || 'report.pdf'}</div>
                          <div style={{color:'#6c849b'}}>{r.createdAt ? new Date(r.createdAt).toLocaleString() : '-'}</div>
                        </div>
                        <div style={{display:'flex',gap:6}}>
                          <button className="secondary" style={btn.neutral} onClick={() => openReportByKey(r.key)}>View</button>
                          <button className="secondary" style={btn.teal} onClick={() => printReportByKey(r.key)}>Print</button>
                          <button className="secondary" style={btn.blue} onClick={() => downloadReportByKey(r.key)}>Download</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button
                style={{marginRight: '8px'}}
                onClick={() => setEditing(selectedOrder)}
              >
                Edit
              </button>
              <button
                className="secondary"
                onClick={() => deleteOrder(selectedOrder.id)}
                style={{color: 'red'}}
              >
                Delete
              </button>
            </div>
            </div>
          </div>
        )}
      </div>

      {assignPickerOrderId && (
        <div className="modal" onClick={() => setAssignPickerOrderId(null)}>
          <div className="modal-content" style={{maxWidth:'420px'}} onClick={e => e.stopPropagation()}>
            <h3>Assign Worker(s)</h3>
            <div style={{display:'grid',gap:6,maxHeight:'300px',overflow:'auto',marginTop:8}}>
              {workerOptions.length === 0 && <div style={{fontSize:12,color:'#6b8095'}}>No workers found. Add users in Admin panel.</div>}
              {workerOptions.map(name => (
                <label key={name} style={{display:'flex',alignItems:'center',gap:8,padding:'6px 8px',border:'1px solid #d8e3ef',borderRadius:6}}>
                  <input type="checkbox" checked={assignPickerSelected.includes(name)} onChange={() => toggleAssignPickerName(name)} />
                  {name}
                </label>
              ))}
            </div>
            <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:10}}>
              <button className="secondary" onClick={() => setAssignPickerOrderId(null)}>Cancel</button>
              <button className="primary" onClick={applyAssignPicker}>Apply</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
