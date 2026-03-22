import React, { useMemo, useState, useEffect } from 'react'
import OrderDetails from './OrderDetails'
import { startOfMonth, addDays, isoWeekNumber, formatYMD, swedishHolidays } from '../utils/dateUtils'
import OrderForm from './OrderForm'
import { readScopedJson, writeScopedJson, readScopedText, writeScopedText } from '../utils/tenantStorage'

const STORAGE_KEY = 'sved_orders'
const STORAGE_KEY_CAL_VIEW = 'sved_calendar_view_mode'

function generateOrderId(seed = ''){
  return 'o' + Date.now() + '_' + Math.floor(Math.random()*10000) + (seed ? '_' + seed : '')
}

function withOrderId(order, idx = 0){
  if(order?.id) return order
  return { ...order, id: generateOrderId(String(idx)) }
}

function buildCalendar(monthDate){
  // monthDate is first day of month
  const first = startOfMonth(monthDate)
  // ISO week starts Monday; find the Monday of the week containing the 1st
  const day = first.getDay() || 7 // 0 -> 7
  const start = addDays(first, 1 - day)
  const weeks = []
  for(let w=0; w<6; w++){
    const days = []
    for(let d=0; d<7; d++){
      days.push(addDays(start, w*7 + d))
    }
    weeks.push(days)
  }
  return weeks
}

function mondayOf(date){
  const d = new Date(date)
  const day = d.getDay() || 7
  return addDays(d, 1 - day)
}

function buildWeek(anchor){
  const start = mondayOf(anchor)
  return Array.from({ length: 7 }).map((_, i) => addDays(start, i))
}

const YEAR_DAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function orderDotColor(order){
  const colorMap = {
    green: '#2e9f55',
    orange: '#f59e0b',
    red: '#dc2626',
    blue: '#2563eb',
    purple: '#7c3aed',
    grey: '#6b7280'
  }
  const statusMap = {
    live: '#2e9f55',
    inprogress: '#f59e0b',
    delay: '#dc2626',
    done: '#6b7280'
  }
  if(order?.color && colorMap[order.color]) return colorMap[order.color]
  if(order?.status && statusMap[order.status]) return statusMap[order.status]
  return '#2563eb'
}

export default function CalendarView({ monthOnly = false }){
  const HOVER_CARD_WIDTH = 290
  const HOVER_CARD_HEIGHT = 130
  const [currentMonth, setCurrentMonth] = useState(() => startOfMonth(new Date()))
  const [viewMode, setViewMode] = useState(() => {
    if(monthOnly) return 'month'
    try {
      const saved = readScopedText(STORAGE_KEY_CAL_VIEW, 'month')
      if (saved === 'month' || saved === 'week' || saved === 'year') return saved
    } catch (_e) {}
    return 'month'
  })
  const [weekAnchor, setWeekAnchor] = useState(() => new Date())
  const [orders, setOrders] = useState(() => {
    try{
      const parsed = readScopedJson(STORAGE_KEY, null)
      if(parsed){
        // ensure each order has a start field (migrate old date-based entries)
        return parsed.map((o, idx)=>({
          ...withOrderId(o, idx),
          start: o.start || (o.date ? o.date + 'T08:00' : ''),
        }))
      }
    }catch(e){}
    // example default orders
    return [
      { id: 'o1', title: 'Plantering — Anders', start: formatYMD(new Date()) + 'T08:00', status: 'inprogress', client:'Anders' },
      { id: 'o2', title: 'Delivery — Maria', start: formatYMD(addDays(new Date(), 2)) + 'T09:00', status: 'live', client:'Maria' },
      { id: 'o3', title: 'Return — Johan', start: formatYMD(addDays(new Date(), -3)) + 'T13:00', status: 'delay', client:'Johan' }
    ]
  })

  const [editing, setEditing] = useState(null)
  const [workerOpen, setWorkerOpen] = useState(null)

  useEffect(()=>{
    setOrders(prev => {
      let changed = false
      const next = prev.map((o, idx) => {
        if(o?.id) return o
        changed = true
        return withOrderId(o, idx)
      })
      return changed ? next : prev
    })
  }, [])

  useEffect(()=>{
    try{
      writeScopedJson(STORAGE_KEY, orders)
      window.dispatchEvent(new Event('sved-orders-updated'))
    }catch(e){}
  }, [orders])

  useEffect(() => {
    if(monthOnly && viewMode !== 'month'){
      setViewMode('month')
      return
    }
    try {
      writeScopedText(STORAGE_KEY_CAL_VIEW, viewMode)
    } catch (_e) {}
  }, [viewMode, monthOnly])

  const weeks = useMemo(()=> buildCalendar(currentMonth), [currentMonth])
  const weekDays = useMemo(() => buildWeek(weekAnchor), [weekAnchor])
  // compute holiday maps for all years visible in the calendar (prev/next month cells may cross years)
  const holidays = useMemo(()=>{
    const visibleDates = viewMode === 'month'
      ? weeks.flat()
      : viewMode === 'week'
        ? weekDays
        : [new Date(currentMonth.getFullYear(), 0, 1), new Date(currentMonth.getFullYear(), 11, 31)]
    const years = new Set(visibleDates.map(d => d.getFullYear()))
    const map = {}
    years.forEach(y => { map[y] = swedishHolidays(y) })
    return map
  }, [weeks, weekDays, viewMode, currentMonth])

  function prevPeriod(){
    if(viewMode === 'month'){
      setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth()-1, 1))
      return
    }
    if(viewMode === 'week'){
      setWeekAnchor(prev => addDays(prev, -7))
      return
    }
    setCurrentMonth(new Date(currentMonth.getFullYear()-1, 0, 1))
  }

  function nextPeriod(){
    if(viewMode === 'month'){
      setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth()+1, 1))
      return
    }
    if(viewMode === 'week'){
      setWeekAnchor(prev => addDays(prev, 7))
      return
    }
    setCurrentMonth(new Date(currentMonth.getFullYear()+1, 0, 1))
  }

  function labelText(){
    if(viewMode === 'month') {
      return currentMonth.toLocaleString('sv-SE', { month: 'long', year: 'numeric' })
    }
    if(viewMode === 'week') {
      const start = weekDays[0]
      const end = weekDays[6]
      return `Week ${isoWeekNumber(start)} • ${formatYMD(start)} - ${formatYMD(end)}`
    }
    return String(currentMonth.getFullYear())
  }

  function ordersForDay(day){
    const ymd = formatYMD(day)
    return orders.filter(o => {
      const od = o.date || (o.start ? o.start.split('T')[0] : '')
      return od === ymd
    })
  }

  function ordersForYmd(ymd){
    return orders.filter(o => {
      const od = o.date || (o.start ? o.start.split('T')[0] : '')
      return od === ymd
    })
  }

  function onDragStart(e, orderId){
    e.dataTransfer.setData('text/plain', orderId)
  }

  function onDrop(e, dayDate){
    e.preventDefault()
    const orderId = e.dataTransfer.getData('text/plain')
    if(!orderId) return
    const targetYMD = formatYMD(dayDate)
    const ok = window.confirm('A jeni të sigurt që doni të zhvendosni porosinë në '+ targetYMD + '?')
    if(!ok) return
    setOrders(prev => prev.map(o => {
      if(o.id !== orderId) return o
      const updated = { ...o }
      // update date field for compatibility
      updated.date = targetYMD
      if(o.start){
        const parts = o.start.split('T')
        const time = parts[1] || ''
        updated.start = targetYMD + (time ? 'T'+time : '')
      }
      if(o.end){
        const eparts = o.end.split('T')
        const etime = eparts[1] || ''
        updated.end = targetYMD + (etime ? 'T'+etime : '')
      }
      return updated
    }))
  }

  function onDragOver(e){ e.preventDefault() }

  function handleOrdersWheel(e){
    const el = e.currentTarget
    if(!el) return
    const delta = e.deltaY
    const atTop = el.scrollTop <= 0
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1

    if((delta < 0 && !atTop) || (delta > 0 && !atBottom)){
      e.preventDefault()
      e.stopPropagation()
      el.scrollTop += delta
    }
  }

  const [selectedOrder, setSelectedOrder] = useState(null)
  const [hoverOrder, setHoverOrder] = useState(null)
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 })
  const todayYmd = formatYMD(new Date())

  function computeHoverPosition(rect) {
    const pad = 12
    const vw = window.innerWidth || 1280
    const vh = window.innerHeight || 720

    let x = rect.left + 8
    let y = rect.bottom + 6

    if (x + HOVER_CARD_WIDTH + pad > vw) {
      x = Math.max(pad, rect.right - HOVER_CARD_WIDTH - 8)
    }
    if (y + HOVER_CARD_HEIGHT + pad > vh) {
      y = Math.max(pad, rect.top - HOVER_CARD_HEIGHT - 6)
    }

    return { x, y }
  }

  useEffect(()=>{
    function handler(e){
      // external edit request (from OrderDetails Edit button)
      const ord = e.detail
      setSelectedOrder(null)
      setEditing(ord)
    }
    window.addEventListener('open-edit-order', handler)
    return ()=> window.removeEventListener('open-edit-order', handler)
  }, [])

  useEffect(() => {
    function handleOpenOrderDetails(e){
      const ord = e?.detail
      if(!ord) return
      setEditing(null)
      setSelectedOrder(ord)
    }
    window.addEventListener('sved-open-order-details', handleOpenOrderDetails)
    return () => window.removeEventListener('sved-open-order-details', handleOpenOrderDetails)
  }, [])
  return (
    <div className="calendar-root">
      <div className="calendar-controls">
        <button onClick={prevPeriod}>&lt;</button>
        <div className="calendar-title">{labelText()}</div>
        <button onClick={nextPeriod}>&gt;</button>
        {!monthOnly && (
          <div style={{display:'flex', gap:6, marginLeft:8}}>
            <button className={viewMode === 'month' ? 'primary' : 'secondary'} onClick={() => setViewMode('month')}>Monthly</button>
            <button className={viewMode === 'week' ? 'primary' : 'secondary'} onClick={() => setViewMode('week')}>Weekly</button>
            <button className={viewMode === 'year' ? 'primary' : 'secondary'} onClick={() => setViewMode('year')}>Year</button>
          </div>
        )}
        <input placeholder="Sök porosi / adresë" className="calendar-search" />
        <button onClick={()=>setEditing({ start: formatYMD(currentMonth) + 'T08:00', end: formatYMD(currentMonth) + 'T09:00', title:'', client:'', address:'', color:'green', status:'live' })} style={{marginLeft:8}}>Add Order</button>
      </div>

      {viewMode === 'month' && <div className="calendar-grid">
        <div className="week-col-header">Vecka</div>
        {['Mån','Tis','Ons','Tor','Fre','Lör','Sön'].map(dh => <div className="days-header" key={dh}>{dh}</div>)}

        {weeks.map((week, wi) => (
          <React.Fragment key={wi}>
            <div className="week-number">{isoWeekNumber(week[0])}</div>
            {week.map((day, di) => {
              const ymd = formatYMD(day)
              const dayOrders = orders.filter(o => {
      const od = o.date || (o.start ? o.start.split('T')[0] : '')
      return od === ymd
    })
              const muted = day.getMonth() !== currentMonth.getMonth()
              const isWeekend = day.getDay() === 0 || day.getDay() === 6
              const h = holidays[day.getFullYear()] && holidays[day.getFullYear()][ymd]
              return (
                <div key={di} className={"day-cell" + (muted ? ' muted' : '') + (isWeekend ? ' weekend' : '') + (h ? ' holiday' : '')} onDrop={(e)=>onDrop(e, day)} onDragOver={onDragOver} onClick={()=> setEditing({ start: ymd + 'T08:00', end: ymd + 'T09:00', title:'', client:'', address:'', color:'green', status:'live' })}>
                  <div className="day-number">{day.getDate()}</div>
                  <div className="orders month-orders" onWheel={handleOrdersWheel}>
                    {h && <div className="order-item holiday-item">{h}</div>}
                    {dayOrders.map(o => (
                      <div
                        key={o.id}
                        className={"order-item status-" + (o.status || 'live') + " color-" + (o.color || 'green')}
                        draggable
                        onDragStart={(e)=>onDragStart(e,o.id)}
                        onMouseEnter={(ev)=>{
                          const rect = ev.currentTarget.getBoundingClientRect()
                          setHoverPos(computeHoverPosition(rect))
                          setHoverOrder(o)
                        }}
                        onMouseLeave={()=> setHoverOrder(null)}
                        onClick={(ev)=>{ ev.stopPropagation(); setSelectedOrder(o) }}
                      >
                        {o.orderNo ? `${o.orderNo} ` : ''}{o.title || o.client}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </React.Fragment>
        ))}
      </div>}

      {viewMode === 'week' && (
        <div className="calendar-grid calendar-grid-week">
          <div className="week-col-header">Vecka</div>
          {['Mån','Tis','Ons','Tor','Fre','Lör','Sön'].map(dh => <div className="days-header" key={`w-${dh}`}>{dh}</div>)}
          <div className="week-number">{isoWeekNumber(weekDays[0])}</div>
          {weekDays.map((day, di) => {
            const ymd = formatYMD(day)
            const dayOrders = ordersForDay(day)
            const isWeekend = day.getDay() === 0 || day.getDay() === 6
            const h = holidays[day.getFullYear()] && holidays[day.getFullYear()][ymd]
            return (
              <div key={`wk-${di}`} className={"day-cell week-day-cell" + (isWeekend ? ' weekend' : '') + (h ? ' holiday' : '')} onDrop={(e)=>onDrop(e, day)} onDragOver={onDragOver} onClick={()=> setEditing({ start: ymd + 'T08:00', end: ymd + 'T09:00', title:'', client:'', address:'', color:'green', status:'live' })}>
                <div className="day-number">{day.getDate()}</div>
                <div className="orders">
                  {h && <div className="order-item holiday-item">{h}</div>}
                  {dayOrders.map(o => (
                    <div
                      key={o.id}
                      className={"order-item status-" + (o.status || 'live') + " color-" + (o.color || 'green')}
                      draggable
                      onDragStart={(e)=>onDragStart(e,o.id)}
                      onMouseEnter={(ev)=>{
                        const rect = ev.currentTarget.getBoundingClientRect()
                        setHoverPos(computeHoverPosition(rect))
                        setHoverOrder(o)
                      }}
                      onMouseLeave={()=> setHoverOrder(null)}
                      onClick={(ev)=>{ ev.stopPropagation(); setSelectedOrder(o) }}
                    >
                      {o.orderNo ? `${o.orderNo} ` : ''}{o.title || o.client}
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {viewMode === 'year' && (
        <div className="calendar-year-grid">
          {Array.from({ length: 12 }).map((_, i) => {
            const monthDate = new Date(currentMonth.getFullYear(), i, 1)
            const monthWeeks = buildCalendar(monthDate)
            return (
              <div key={`year-${i}`} className="year-month-card">
                <button
                  type="button"
                  className="year-month-title"
                  onClick={() => {
                    setCurrentMonth(monthDate)
                    setViewMode('month')
                  }}
                >
                  {monthDate.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
                </button>

                <div className="year-month-head-row">
                  <span>WN</span>
                  {YEAR_DAY_HEADERS.map(h => <span key={`${i}-${h}`}>{h}</span>)}
                </div>

                {monthWeeks.map((week, wi) => (
                  <div className="year-month-week" key={`yw-${i}-${wi}`}>
                    <span className="year-month-weekno">{String(isoWeekNumber(week[0])).padStart(2, '0')}</span>
                    {week.map((day, di) => {
                      const ymd = formatYMD(day)
                      const muted = day.getMonth() !== i
                      const isToday = ymd === todayYmd
                      const isWeekend = day.getDay() === 0 || day.getDay() === 6
                      const holiday = holidays[day.getFullYear()] && holidays[day.getFullYear()][ymd]
                      const dayOrders = ordersForYmd(ymd)
                      const dotOrders = dayOrders.slice(0, 3)
                      const hiddenCount = Math.max(0, dayOrders.length - dotOrders.length)
                      return (
                        <div
                          key={`yd-${i}-${wi}-${di}`}
                          className={`year-day ${muted ? 'muted' : ''} ${isToday ? 'today' : ''} ${holiday ? 'holiday' : ''} ${isWeekend ? 'weekend' : ''}`}
                          title={holiday ? `${holiday}${dayOrders.length ? ` | ${dayOrders.length} order(s)` : ''}` : (dayOrders.length ? `${dayOrders.length} order(s)` : '')}
                        >
                          <button
                            type="button"
                            className="year-day-number"
                            onClick={() => {
                              setCurrentMonth(new Date(day.getFullYear(), day.getMonth(), 1))
                              setViewMode('month')
                            }}
                          >
                            {day.getDate()}
                          </button>

                          <div className="year-day-dots">
                            {dotOrders.map((o) => (
                              <span
                                key={`dot-${o.id}`}
                                className="year-order-dot"
                                style={{ background: orderDotColor(o) }}
                                onMouseEnter={(ev) => {
                                  const rect = ev.currentTarget.getBoundingClientRect()
                                  setHoverPos(computeHoverPosition(rect))
                                  setHoverOrder(o)
                                }}
                                onMouseLeave={() => setHoverOrder(null)}
                                onClick={(ev) => {
                                  ev.stopPropagation()
                                  setSelectedOrder(o)
                                }}
                              />
                            ))}
                            {hiddenCount > 0 && <span className="year-order-more">+{hiddenCount}</span>}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      )}

      {editing && <OrderForm order={editing.id ? editing : editing} onSave={(o)=>{
        // if existing id replace, else add
        setOrders(prev=>{
          const rawTitle = (o.title || '').trim()
          const rawClient = (o.client || '').trim()
          const normalized = {
            ...o,
            id: o.id || ('o' + Date.now()),
            title: rawTitle || rawClient,
            client: rawClient || rawTitle,
            date: o.start ? o.start.split('T')[0] : (o.date || formatYMD(currentMonth))
          }
          const exists = prev.find(x=>x.id===normalized.id)
          if(exists) return prev.map(x=> x.id===normalized.id ? normalized : x)
          return [...prev, normalized]
        })
        setEditing(null)
      }} onClose={()=>setEditing(null)} />}

      {selectedOrder && <OrderDetails order={selectedOrder} onClose={()=>setSelectedOrder(null)} onSave={(o)=>{
        setOrders(prev => prev.map(x=> x.id===o.id ? o : x))
      }} onDelete={(id)=>{
        setOrders(prev => prev.filter(x => x.id !== id))
        setSelectedOrder(null)
      }} onAddOrder={(ord)=> setOrders(prev=>[...prev, ord])} currentUser={JSON.parse(localStorage.getItem('sved_currentUser')||'null')} />}

      {workerOpen && <WorkerPanel order={workerOpen} onClose={()=>setWorkerOpen(null)} onSave={(o)=>{
        setOrders(prev=> prev.map(x=> x.id===o.id ? o : x))
      }} />}

      {hoverOrder && (
        <div
          style={{
            position: 'fixed',
            left: hoverPos.x,
            top: hoverPos.y,
            zIndex: 1200,
            width: 290,
            background: '#ffffff',
            border: '1px solid #c7d8ea',
            borderRadius: 8,
            boxShadow: '0 8px 26px rgba(15,40,70,0.18)',
            padding: 10,
            pointerEvents: 'none'
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: '#1f3d5b' }}>{hoverOrder.title || hoverOrder.client || 'Order'}</div>
          <div style={{ fontSize: 12, color: '#4f6c86', marginTop: 4 }}>Client: {hoverOrder.client || '-'}</div>
          <div style={{ fontSize: 12, color: '#4f6c86' }}>Address: {hoverOrder.address || '-'}</div>
          <div style={{ fontSize: 12, color: '#4f6c86' }}>Start: {hoverOrder.start || hoverOrder.date || '-'}</div>
          <div style={{ fontSize: 12, color: '#4f6c86' }}>Status: {hoverOrder.status || '-'}</div>
        </div>
      )}
    </div>
  )
}
