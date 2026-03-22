import React, { useEffect, useState } from 'react'
import { readScopedJson } from '../utils/tenantStorage'

const STORAGE_KEY = 'sved_orders'

export default function AlarmCenter(){
  const [alarms, setAlarms] = useState([])
  const [hoverAlarm, setHoverAlarm] = useState(null)
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 })

  function scan(){
    try{
      const raw = localStorage.getItem(STORAGE_KEY)
      const orders = readScopedJson(STORAGE_KEY, raw ? JSON.parse(raw) : [])
      const now = new Date()
      const warnings = orders
        .map((o) => {
          const dtStr = o.datetime || (o.start ? o.start.replace('T', ' ') : '')
          if (!dtStr) return null
          const d = new Date(dtStr.replace(' ', 'T'))
          if (Number.isNaN(d.getTime())) return null
          if (!(d < now) || o.status === 'done') return null
          return {
            id: o.id,
            ts: d.getTime(),
            order: o,
            text: `Overdue: ${o.client || o.title} (${o.start || o.datetime || ''})`
          }
        })
        .filter(Boolean)
        .sort((a, b) => b.ts - a.ts)
      setAlarms(warnings)
    }catch(e){ setAlarms([]) }
  }

  useEffect(()=>{
    scan()
    const id = setInterval(scan, 30000)
    return ()=> clearInterval(id)
  }, [])

  function openAlarmOrder(alarm){
    if(!alarm?.order) return
    window.dispatchEvent(new CustomEvent('sved-navigate', { detail: { view: 'calendar' } }))
    window.dispatchEvent(new CustomEvent('sved-open-order-details', { detail: alarm.order }))
  }

  function onEnterAlarm(ev, alarm){
    const rect = ev.currentTarget.getBoundingClientRect()
    setHoverPos({ x: Math.max(12, rect.left - 280), y: Math.max(12, rect.top) })
    setHoverAlarm(alarm)
  }

  return (
    <div className="alarm-center">
      <div className="alarm-head-row">
        <h4>Alarm Center</h4>
        <span className="alarm-badge">{alarms.length}</span>
      </div>
      <div style={{fontSize:12,color:'#7a5220'}}>Scans every 30s</div>
      <ul className="alarm-list-scroll">
        {alarms.length === 0 && <li className="alarm-empty">No recent alarms</li>}
        {alarms.map(a => (
          <li
            key={a.id}
            className="alarm-item"
            onMouseEnter={(ev) => onEnterAlarm(ev, a)}
            onMouseLeave={() => setHoverAlarm(null)}
            onClick={() => openAlarmOrder(a)}
            title="Click to open order in Calendar"
          >
            <div className="alarm-item-title">{a.text}</div>
            <div className="alarm-item-time">{new Date(a.ts).toLocaleString()}</div>
          </li>
        ))}
      </ul>

      {hoverAlarm?.order && (
        <div
          style={{
            position: 'fixed',
            left: hoverPos.x,
            top: hoverPos.y,
            zIndex: 1300,
            width: 260,
            background: '#fff',
            border: '1px solid #d5c59f',
            borderRadius: 8,
            boxShadow: '0 8px 24px rgba(60,40,10,0.2)',
            padding: 10,
            pointerEvents: 'none'
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 13, color: '#5a3a10' }}>Overdue Order</div>
          <div style={{ fontSize: 12, marginTop: 4 }}>#{hoverAlarm.order.orderNo || '-'}</div>
          <div style={{ fontSize: 12 }}>{hoverAlarm.order.title || hoverAlarm.order.client || '-'}</div>
          <div style={{ fontSize: 12, color: '#6c5731' }}>{hoverAlarm.order.address || '-'}</div>
          <div style={{ fontSize: 12, color: '#6c5731' }}>{hoverAlarm.order.start || hoverAlarm.order.datetime || '-'}</div>
        </div>
      )}
    </div>
  )
}
