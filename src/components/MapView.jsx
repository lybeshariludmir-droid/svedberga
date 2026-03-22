import React, { useEffect, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Popup, Polyline } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { geocodeAddress } from '../utils/geocode'
import { readScopedJson, writeScopedJson } from '../utils/tenantStorage'

const STATUS_COLORS = {
  live: '#28a745',
  inprogress: '#ff9f00',
  delay: '#dc3545',
  done: '#6c757d'
}

const STORAGE_KEY_OPTIMIZATION = 'sved_optimization_orders'

function loadOptimizationOrders(){
  try{
    const raw = readScopedJson(STORAGE_KEY_OPTIMIZATION, [])
    if(!Array.isArray(raw)) return []
    return raw
      .map((item, idx) => {
        const lat = Number(item?.pos?.[0] ?? item?.lat ?? item?.latNum)
        const lon = Number(item?.pos?.[1] ?? item?.lon ?? item?.lonNum)
        if(!Number.isFinite(lat) || !Number.isFinite(lon)) return null
        return {
          ...item,
          id: item?.id || `opt_${Date.now()}_${idx}`,
          client: item?.client || item?.name || `Order ${idx + 1}`,
          address: item?.address || '',
          status: item?.status || 'live',
          pos: [lat, lon]
        }
      })
      .filter(Boolean)
  }catch(e){ return [] }
}

function saveOptimizationOrders(orders){
  try{
    writeScopedJson(STORAGE_KEY_OPTIMIZATION, orders)
  }catch(e){}
}

function mergeMarkers(baseMarkers, calendarMarkers){
  const byId = new Map()
  ;[...(baseMarkers || []), ...(calendarMarkers || [])].forEach(marker => {
    if(marker?.id) byId.set(marker.id, marker)
  })
  return Array.from(byId.values())
}

const sampleMarkers = [
  { id: 1, name: 'Client A', pos: [59.3293, 18.0686], status: 'live' }
]

function loadOrderMarkers(){
  try{
    const orders = readScopedJson('sved_orders', [])
    if(!Array.isArray(orders) || orders.length === 0) return sampleMarkers
    return orders.map(o=>({ ...o, latNum: Number(o.lat), lonNum: Number(o.lon) })).filter(o=>Number.isFinite(o.latNum) && Number.isFinite(o.lonNum)).map(o=>({ 
      id: o.id, 
      name: o.title || o.client, 
      title: o.title,
      pos: [o.latNum, o.lonNum], 
      status: o.status || 'live',
      address: o.address,
      client: o.client,
      start: o.start
    }))
  }catch(e){ return sampleMarkers }
}

function distance(pos1, pos2) {
  const R = 6371
  const dLat = (pos2[0] - pos1[0]) * Math.PI / 180
  const dLon = (pos2[1] - pos1[1]) * Math.PI / 180
  const a = Math.sin(dLat/2)**2 + Math.cos(pos1[0] * Math.PI / 180) * Math.cos(pos2[0] * Math.PI / 180) * Math.sin(dLon/2)**2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))
  return R * c
}

function optimizeRoute(markers) {
  if(markers.length <= 2) return markers
  const unvisited = [...markers]
  const route = [unvisited.shift()]
  
  while(unvisited.length > 0) {
    const last = route[route.length - 1]
    let nearest = unvisited[0]
    let minDist = distance(last.pos, nearest.pos)
    let nearestIdx = 0
    
    for(let i = 1; i < unvisited.length; i++) {
      const d = distance(last.pos, unvisited[i].pos)
      if(d < minDist) {
        minDist = d
        nearest = unvisited[i]
        nearestIdx = i
      }
    }
    
    route.push(nearest)
    unvisited.splice(nearestIdx, 1)
  }
  return route
}

export default function MapView(){
  const [optimizationOrders, setOptimizationOrders] = useState(() => {
    const saved = loadOptimizationOrders()
    if(saved.length > 0) return saved
    const fromCalendar = loadOrderMarkers()
    saveOptimizationOrders(fromCalendar)
    return fromCalendar
  })
  const [selectedOrders, setSelectedOrders] = useState(new Set())
  const [optimized, setOptimized] = useState(null)
  const [activeTab, setActiveTab] = useState('orders')
  const [showNewOrder, setShowNewOrder] = useState(false)
  const [newOrder, setNewOrder] = useState({client: '', address: '', status: 'live'})
  const [isGeocodingNewOrder, setIsGeocodingNewOrder] = useState(false)
  const [newOrderGeocodeError, setNewOrderGeocodeError] = useState('')
  const [savedPlans, setSavedPlans] = useState([])
  const [startingPoint, setStartingPoint] = useState('auto')
  const [customStart, setCustomStart] = useState({lat: 59.3293, lon: 18.0686})
  const [routeOptions, setRouteOptions] = useState({
    preferTime: false,
    avoidHighways: false,
    includeBreaks: false
  })
  const allMarkers = optimizationOrders
  const [leftWidth, setLeftWidth] = useState(380)
  const isDragging = React.useRef(false)
  const startX = React.useRef(0)
  const startWidth = React.useRef(0)
  const [bottomHeight, setBottomHeight] = useState(180)
  const isDraggingBottom = React.useRef(false)
  const startY = React.useRef(0)
  const startBottom = React.useRef(0)

  useEffect(() => {
    function syncFromCalendar(){
      const calendarMarkers = loadOrderMarkers()
      setOptimizationOrders(prev => {
        const merged = mergeMarkers(prev, calendarMarkers)
        saveOptimizationOrders(merged)
        return merged
      })
    }

    window.addEventListener('focus', syncFromCalendar)
    window.addEventListener('storage', syncFromCalendar)
    return () => {
      window.removeEventListener('focus', syncFromCalendar)
      window.removeEventListener('storage', syncFromCalendar)
    }
  }, [])

  function onMouseDownDivider(e){
    isDragging.current = true
    startX.current = e.clientX
    startWidth.current = leftWidth
    window.addEventListener('mousemove', onMouseMoveDivider)
    window.addEventListener('mouseup', onMouseUpDivider)
    e.preventDefault()
  }

  function onMouseMoveDivider(e){
    if(!isDragging.current) return
    const dx = e.clientX - startX.current
    let newWidth = startWidth.current + dx
    if(newWidth < 220) newWidth = 220
    if(newWidth > 700) newWidth = 700
    setLeftWidth(newWidth)
  }

  function onMouseUpDivider(){
    isDragging.current = false
    window.removeEventListener('mousemove', onMouseMoveDivider)
    window.removeEventListener('mouseup', onMouseUpDivider)
  }

  function onMouseDownBottom(e){
    isDraggingBottom.current = true
    startY.current = e.clientY
    startBottom.current = bottomHeight
    window.addEventListener('mousemove', onMouseMoveBottom)
    window.addEventListener('mouseup', onMouseUpBottom)
    e.preventDefault()
  }

  function onMouseMoveBottom(e){
    if(!isDraggingBottom.current) return
    const dy = startY.current - e.clientY
    let nh = startBottom.current + dy
    if(nh < 100) nh = 100
    if(nh > 600) nh = 600
    setBottomHeight(nh)
  }

  function onMouseUpBottom(){
    isDraggingBottom.current = false
    window.removeEventListener('mousemove', onMouseMoveBottom)
    window.removeEventListener('mouseup', onMouseUpBottom)
  }
  
  function toggleOrder(id) {
    const updated = new Set(selectedOrders)
    if(updated.has(id)) updated.delete(id)
    else updated.add(id)
    setSelectedOrders(updated)
  }
  
  function toggleAllOrders() {
    if(selectedOrders.size === allMarkers.length) {
      setSelectedOrders(new Set())
    } else {
      setSelectedOrders(new Set(allMarkers.map(m => m.id)))
    }
  }
  
  function doOptimize() {
    const selected = allMarkers.filter(m => selectedOrders.has(m.id))
    if(selected.length < 2) {
      alert('Select at least 2 orders to optimize')
      return
    }
    const route = optimizeRoute(selected)
    setOptimized(route)
  }
  
  async function addNewOptimizationOrder() {
    if(!newOrder.client || !newOrder.address) {
      alert('Enter client name and address')
      return
    }

    setNewOrderGeocodeError('')
    setIsGeocodingNewOrder(true)

    let geocode
    try{
      geocode = await geocodeAddress(newOrder.address)
    }catch(_e){
      setNewOrderGeocodeError('Failed to geocode address. Try a more specific address.')
      setIsGeocodingNewOrder(false)
      return
    }

    if(!geocode || !Number.isFinite(Number(geocode.lat)) || !Number.isFinite(Number(geocode.lon))){
      setNewOrderGeocodeError('Address not found. Please refine the address.')
      setIsGeocodingNewOrder(false)
      return
    }

    const tempOrder = {
      id: 'opt_' + Date.now(),
      name: newOrder.client,
      client: newOrder.client,
      title: 'Order ' + (optimizationOrders.length + 1),
      address: newOrder.address,
      status: newOrder.status,
      pos: [Number(geocode.lat), Number(geocode.lon)]
    }
    const updated = [...optimizationOrders, tempOrder]
    setOptimizationOrders(updated)
    saveOptimizationOrders(updated)
    setNewOrder({client: '', address: '', status: 'live'})
    setShowNewOrder(false)
    setIsGeocodingNewOrder(false)
  }
  
  function deleteOptimizationOrder(id) {
    const updated = optimizationOrders.filter(o => o.id !== id)
    setOptimizationOrders(updated)
    saveOptimizationOrders(updated)
    setSelectedOrders(new Set([...selectedOrders].filter(sid => sid !== id)))
  }
  
  function clearAllOptimizationOrders() {
    if(window.confirm('Clear all optimization orders?')) {
      setOptimizationOrders([])
      saveOptimizationOrders([])
      setSelectedOrders(new Set())
      setOptimized(null)
    }
  }
  
  function savePlan() {
    if(!optimized || optimized.length < 2) {
      alert('Optimize at least 2 orders first')
      return
    }
    const name = prompt('Enter plan name:', 'Plan ' + (savedPlans.length + 1))
    if(!name) return
    
    try {
      const calendarOrders = readScopedJson('sved_orders', [])
      const baseDate = new Date()
      optimized.forEach((o, idx) => {
        const orderToAdd = {
          id: o.id.startsWith('opt_') ? 'o_' + Date.now() + '_' + idx : o.id,
          client: o.client,
          title: o.title,
          address: o.address,
          status: o.status,
          date: baseDate.toISOString().split('T')[0],
          start: baseDate.toISOString().split('T')[0] + 'T09:00',
          lat: o.pos[0],
          lon: o.pos[1]
        }
        if(!calendarOrders.find(co => co.id === orderToAdd.id)) {
          calendarOrders.push(orderToAdd)
        }
      })
      writeScopedJson('sved_orders', calendarOrders)
      
      const plan = {
        id: 'plan_' + Date.now(),
        name: name,
        orders: optimized,
        date: new Date().toISOString(),
        addedToCalendar: true
      }
      setSavedPlans([...savedPlans, plan])
      alert('✓ Plan saved! ' + optimized.length + ' orders added to calendar.')
      setOptimized(null)
    } catch(e) {
      alert('Error: ' + e.message)
    }
  }
  
  function calculateDistance(route) {
    let total = 0
    for(let i = 0; i < route.length - 1; i++) {
      total += distance(route[i].pos, route[i+1].pos)
    }
    return total.toFixed(2)
  }
  
  const displayRoute = optimized || []
  const routeDistance = displayRoute.length > 0 ? calculateDistance(displayRoute) : 0
  
  return (
    <div style={{display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#f5f5f5'}}>
      {/* Main Content Area */}
      <div style={{display: 'flex', flex: 1, gap: '0px', overflow: 'hidden'}}>
        {/* Left Panel - Expanded Width (resizable) */}
        <div style={{width: leftWidth + 'px', minWidth: 220, backgroundColor: '#fff', borderRight: '1px solid #ddd', display: 'flex', flexDirection: 'column', overflowY: 'auto', fontSize: '13px', transition: isDragging.current ? 'none' : 'width 120ms'}}>
          <div style={{padding: '16px', borderBottom: '2px solid #ddd', backgroundColor: '#f9f9f9'}}>
            <h3 style={{margin: '0 0 14px 0', fontSize: '15px', fontWeight: 'bold', color: '#333'}}>⚙️ Route Options</h3>
            
            <div style={{marginBottom: '12px'}}>
              <label style={{display: 'block', marginBottom: '6px', fontSize: '12px', fontWeight: 'bold', color: '#555'}}>📍 Starting Point:</label>
              <select value={startingPoint} onChange={e => { setStartingPoint(e.target.value); if(e.target.value === 'custom') setShowNewOrder(true) }} style={{width: '100%', padding: '8px', marginBottom: '10px', border: '1px solid #bbb', borderRadius: '4px', fontSize: '12px', backgroundColor: '#fff'}}>
                <option value="auto">Auto (First Order)</option>
                <option value="stockholm">🏢 Stockholm Depot (59.33°N, 18.07°E)</option>
                <option value="custom">📌 Custom Coordinates</option>
              </select>
            </div>
            
            <div style={{backgroundColor: '#f5f5f5', padding: '10px', borderRadius: '4px', marginBottom: '12px'}}>
              <label style={{display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', fontSize: '12px', cursor: 'pointer'}}>
                <input type="checkbox" checked={routeOptions.preferTime} onChange={e => setRouteOptions({...routeOptions, preferTime: e.target.checked})} style={{width: '16px', height: '16px', cursor: 'pointer'}} />
                <span>⏰ Prefer Time Windows</span>
              </label>
              
              <label style={{display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', fontSize: '12px', cursor: 'pointer'}}>
                <input type="checkbox" checked={routeOptions.avoidHighways} onChange={e => setRouteOptions({...routeOptions, avoidHighways: e.target.checked})} style={{width: '16px', height: '16px', cursor: 'pointer'}} />
                <span>🛣️ Avoid Highways</span>
              </label>
              
              <label style={{display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer'}}>
                <input type="checkbox" checked={routeOptions.includeBreaks} onChange={e => setRouteOptions({...routeOptions, includeBreaks: e.target.checked})} style={{width: '16px', height: '16px', cursor: 'pointer'}} />
                <span>☕ Include Breaks</span>
              </label>
            </div>
            
            <button onClick={clearAllOptimizationOrders} style={{width: '100%', padding: '8px', backgroundColor: '#f44336', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold'}}>
              🗑️ Clear All Orders
            </button>
          </div>
          
          <div style={{flex: 1, overflowY: 'auto', padding: '12px'}}>
            <div style={{padding: '8px', backgroundColor: '#e3f2fd', borderRadius: '4px', marginBottom: '10px', fontSize: '12px', fontWeight: 'bold', color: '#1565c0'}}>
              📦 ORDERS IN WORKSPACE ({optimizationOrders.length})
            </div>
            {optimizationOrders.length === 0 ? (
              <div style={{padding: '20px', color: '#999', fontSize: '13px', textAlign: 'center', backgroundColor: '#f5f5f5', borderRadius: '4px'}}>
                ➕ No orders yet<br/>Click "Add Order" to start
              </div>
            ) : (
              optimizationOrders.map((m, idx) => (
                <div key={m.id} style={{
                  padding: '10px',
                  marginBottom: '8px',
                  backgroundColor: selectedOrders.has(m.id) ? '#e3f2fd' : '#f9f9f9',
                  border: '2px solid ' + (selectedOrders.has(m.id) ? '#2196F3' : '#ddd'),
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '12px',
                  position: 'relative',
                  transition: 'all 0.2s'
                }} onClick={() => toggleOrder(m.id)}>
                  <div style={{display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px'}}>
                    <input type="checkbox" checked={selectedOrders.has(m.id)} onChange={() => {}} style={{cursor: 'pointer', width: '16px', height: '16px'}} />
                    <span style={{fontWeight: 'bold', flex: 1, fontSize: '13px'}}>#{idx + 1} · {m.client}</span>
                    <button onClick={e => { e.stopPropagation(); deleteOptimizationOrder(m.id) }} style={{padding: '4px 8px', backgroundColor: '#f44336', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer', fontSize: '11px', fontWeight: 'bold'}}>✕</button>
                  </div>
                  <div style={{color: '#666', fontSize: '11px'}}>📍 {m.address}</div>
                  <div style={{color: '#999', fontSize: '10px', marginTop: '2px'}}>Status: <span style={{color: STATUS_COLORS[m.status] || '#666'}}>{m.status}</span></div>
                </div>
              ))
            )}
          </div>
          
          <div style={{padding: '16px', borderTop: '2px solid #ddd', backgroundColor: '#f9f9f9', display: 'flex', flexDirection: 'column', gap: '12px'}}>
            <button onClick={() => setShowNewOrder(!showNewOrder)} style={{width: '100%', padding: '12px', backgroundColor: '#ff9f00', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', fontWeight: '700'}}>
              ➕ Add Order
            </button>
            <button onClick={toggleAllOrders} style={{width: '100%', padding: '10px', backgroundColor: selectedOrders.size === optimizationOrders.length && optimizationOrders.length > 0 ? '#2196F3' : '#f0f0f0', color: selectedOrders.size === optimizationOrders.length && optimizationOrders.length > 0 ? 'white' : '#333', border: '1px solid #ccc', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: '700'}}>
              {selectedOrders.size === optimizationOrders.length && optimizationOrders.length > 0 ? '✓ All Selected' : 'Select All'}
            </button>
            <button onClick={doOptimize} disabled={selectedOrders.size < 2} style={{width: '100%', padding: '12px', backgroundColor: selectedOrders.size < 2 ? '#ccc' : '#28a745', color: 'white', border: 'none', borderRadius: '6px', cursor: selectedOrders.size < 2 ? 'not-allowed' : 'pointer', fontWeight: '700', fontSize: '14px'}}>
              🚗 Optimize Route
            </button>
            {optimized && optimized.length > 0 && (
              <button onClick={savePlan} style={{width: '100%', padding: '12px', backgroundColor: '#2196F3', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: '700', fontSize: '14px'}}>
                💾 Save Plan to Calendar
              </button>
            )}
          </div>
          
          {showNewOrder && (
            <div style={{padding: '14px', borderTop: '2px solid #ddd', backgroundColor: '#f5f5f5'}}>
              <h4 style={{margin: '0 0 12px 0', fontSize: '13px', fontWeight: 'bold', color: '#333'}}>Create New Order</h4>
              <input 
                type="text" 
                placeholder="Client Name" 
                value={newOrder.client} 
                onChange={e => setNewOrder({...newOrder, client: e.target.value})}
                style={{width: '100%', padding: '8px', marginBottom: '8px', border: '1px solid #bbb', borderRadius: '4px', fontSize: '12px', boxSizing: 'border-box'}}
              />
              <input 
                type="text" 
                placeholder="Address / Location" 
                value={newOrder.address} 
                onChange={e => setNewOrder({...newOrder, address: e.target.value})}
                style={{width: '100%', padding: '8px', marginBottom: '8px', border: '1px solid #bbb', borderRadius: '4px', fontSize: '12px', boxSizing: 'border-box'}}
              />
              {newOrderGeocodeError && (
                <div style={{fontSize:'11px', color:'#b23a3a', marginBottom:'8px'}}>{newOrderGeocodeError}</div>
              )}
              <select value={newOrder.status} onChange={e => setNewOrder({...newOrder, status: e.target.value})} style={{width: '100%', padding: '8px', marginBottom: '10px', border: '1px solid #bbb', borderRadius: '4px', fontSize: '12px', backgroundColor: '#fff', boxSizing: 'border-box'}}>
                <option value="live">🟢 Live</option>
                <option value="inprogress">🟠 In Progress</option>
              </select>
              <div style={{display: 'flex', gap: '8px'}}>
                <button onClick={addNewOptimizationOrder} disabled={isGeocodingNewOrder} style={{flex: 1, padding: '8px', backgroundColor: isGeocodingNewOrder ? '#9ecaa7' : '#28a745', color: 'white', border: 'none', borderRadius: '4px', cursor: isGeocodingNewOrder ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold'}}>
                  {isGeocodingNewOrder ? 'Geocoding...' : '✓ Add'}
                </button>
                <button onClick={() => setShowNewOrder(false)} style={{flex: 1, padding: '8px', backgroundColor: '#ccc', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold'}}>
                  ✕ Cancel
                </button>
              </div>
            </div>
          )}
        </div>
        
        {/* Divider (draggable) */}
        <div onMouseDown={onMouseDownDivider} style={{width: '8px', cursor: 'col-resize', background: 'linear-gradient(90deg, rgba(0,0,0,0.03), rgba(0,0,0,0.07))'}} title="Drag to resize panel" />

        {/* Map Area - Full */}
        <div style={{flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column'}}>
          <MapContainer center={[59.3293,18.0686]} zoom={13} style={{height:'100%',width:'100%'}}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
            
            {displayRoute.length > 1 && (
              <Polyline positions={displayRoute.map(m => m.pos)} color="#2196F3" weight={3} opacity={0.8} />
            )}
            
            {allMarkers.map((m) => (
              <CircleMarker key={m.id} center={m.pos} radius={selectedOrders.has(m.id) ? 10 : 7} pathOptions={{color: selectedOrders.has(m.id) ? '#2196F3' : STATUS_COLORS[m.status], fillColor: selectedOrders.has(m.id) ? '#2196F3' : STATUS_COLORS[m.status]}}>
                <Popup>
                  <div><strong>{m.client || m.name}</strong></div>
                  <div style={{fontSize: '11px', marginTop: '4px'}}>
                    <div>Status: {m.status}</div>
                    <div>Address: {m.address}</div>
                  </div>
                </Popup>
              </CircleMarker>
            ))}
          </MapContainer>
        </div>
      </div>
      
      {/* Horizontal divider for bottom panel (draggable) */}
      <div onMouseDown={onMouseDownBottom} style={{height: '6px', cursor: 'row-resize', background: 'linear-gradient(180deg, rgba(0,0,0,0.03), rgba(0,0,0,0.07))'}} />

      {/* Bottom Panel */}
      <div style={{height: bottomHeight + 'px', backgroundColor: '#fff', borderTop: '1px solid #ddd', display: 'flex', flexDirection: 'column'}}>
        <div style={{display: 'flex', gap: '0px', borderBottom: '1px solid #ddd', backgroundColor: '#f9f9f9'}}>
          <button onClick={() => setActiveTab('orders')} style={{padding: '10px 16px', backgroundColor: activeTab === 'orders' ? '#fff' : '#f9f9f9', color: '#000', border: activeTab === 'orders' ? '2px solid #2196F3' : '1px solid #ddd', borderBottom: activeTab === 'orders' ? 'none' : '1px solid #ddd', cursor: 'pointer', fontSize: '12px', fontWeight: activeTab === 'orders' ? 'bold' : 'normal'}}>
            📦 Orders
          </button>
          <button onClick={() => setActiveTab('routes')} style={{padding: '10px 16px', backgroundColor: activeTab === 'routes' ? '#fff' : '#f9f9f9', color: '#000', border: activeTab === 'routes' ? '2px solid #2196F3' : '1px solid #ddd', borderBottom: activeTab === 'routes' ? 'none' : '1px solid #ddd', cursor: 'pointer', fontSize: '12px', fontWeight: activeTab === 'routes' ? 'bold' : 'normal'}}>
            🛣️ Routes
          </button>
          <button onClick={() => setActiveTab('timeline')} style={{padding: '10px 16px', backgroundColor: activeTab === 'timeline' ? '#fff' : '#f9f9f9', color: '#000', border: activeTab === 'timeline' ? '2px solid #2196F3' : '1px solid #ddd', borderBottom: activeTab === 'timeline' ? 'none' : '1px solid #ddd', cursor: 'pointer', fontSize: '12px', fontWeight: activeTab === 'timeline' ? 'bold' : 'normal'}}>
            📅 Timeline
          </button>
          <button onClick={() => setActiveTab('plans')} style={{padding: '10px 16px', backgroundColor: activeTab === 'plans' ? '#fff' : '#f9f9f9', color: '#000', border: activeTab === 'plans' ? '2px solid #2196F3' : '1px solid #ddd', borderBottom: activeTab === 'plans' ? 'none' : '1px solid #ddd', cursor: 'pointer', fontSize: '12px', fontWeight: activeTab === 'plans' ? 'bold' : 'normal'}}>
            📋 Saved Plans ({savedPlans.length})
          </button>
          <div style={{marginLeft: 'auto', padding: '10px 16px', display: 'flex', gap: '8px', alignItems: 'center'}}>
            <button style={{padding: '4px 8px', backgroundColor: '#f0f0f0', border: '1px solid #ddd', borderRadius: '3px', cursor: 'pointer', fontSize: '11px'}}>
              📋 Copy
            </button>
            <button style={{padding: '4px 8px', backgroundColor: '#f0f0f0', border: '1px solid #ddd', borderRadius: '3px', cursor: 'pointer', fontSize: '11px'}}>
              ⚙️ Filter
            </button>
          </div>
        </div>
        
        <div style={{flex: 1, overflowY: 'auto', padding: '0px'}}>
          {activeTab === 'orders' && (
            <table style={{width: '100%', fontSize: '11px', borderCollapse: 'collapse'}}>
              <thead>
                <tr style={{backgroundColor: '#f5f5f5', borderBottom: '1px solid #ddd'}}>
                  <th style={{padding: '8px', textAlign: 'left', fontWeight: 'bold', borderRight: '1px solid #e0e0e0'}}>Order ID</th>
                  <th style={{padding: '8px', textAlign: 'left', fontWeight: 'bold', borderRight: '1px solid #e0e0e0'}}>Priority</th>
                  <th style={{padding: '8px', textAlign: 'left', fontWeight: 'bold', borderRight: '1px solid #e0e0e0'}}>Location</th>
                  <th style={{padding: '8px', textAlign: 'left', fontWeight: 'bold', borderRight: '1px solid #e0e0e0'}}>Address</th>
                  <th style={{padding: '8px', textAlign: 'left', fontWeight: 'bold'}}>Status</th>
                </tr>
              </thead>
              <tbody>
                {displayRoute.length > 0 ? displayRoute.map((m, idx) => (
                  <tr key={m.id} style={{borderBottom: '1px solid #e0e0e0', backgroundColor: idx % 2 === 0 ? '#fff' : '#f9f9f9'}}>
                    <td style={{padding: '8px', borderRight: '1px solid #e0e0e0'}}>{m.id}</td>
                    <td style={{padding: '8px', borderRight: '1px solid #e0e0e0'}}>Normal</td>
                    <td style={{padding: '8px', borderRight: '1px solid #e0e0e0'}}>{m.client}</td>
                    <td style={{padding: '8px', borderRight: '1px solid #e0e0e0'}}>{m.address?.substring(0, 35)}</td>
                    <td style={{padding: '8px'}}><span style={{backgroundColor: STATUS_COLORS[m.status], color: 'white', padding: '2px 6px', borderRadius: '2px', fontSize: '10px'}}>{m.status}</span></td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="5" style={{padding: '20px', textAlign: 'center', color: '#999'}}>Select and optimize orders to see them here</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
          
          {activeTab === 'routes' && (
            <div style={{padding: '12px'}}>
              {displayRoute.length > 0 ? (
                <div>
                  <div style={{marginBottom: '12px', fontSize: '12px', fontWeight: 'bold', paddingBottom: '8px', borderBottom: '1px solid #ddd'}}>
                    ✓ Route: {displayRoute.length} stops • 📏 {routeDistance} km
                  </div>
                  <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))', gap: '6px'}}>
                    {displayRoute.map((m, idx) => (
                      <div key={m.id} style={{padding: '8px', backgroundColor: '#e3f2fd', border: '1px solid #2196F3', borderRadius: '3px', textAlign: 'center', fontSize: '10px'}}>
                        <div style={{fontWeight: 'bold', color: '#2196F3', fontSize: '12px'}}>{idx + 1}</div>
                        <div>{m.client}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{color: '#999', fontSize: '12px', padding: '12px'}}>No route optimized yet</div>
              )}
            </div>
          )}
          
          {activeTab === 'timeline' && (
            <div style={{padding: '12px', fontSize: '11px'}}>
              {displayRoute.length > 0 ? (
                displayRoute.map((m, idx) => (
                  <div key={m.id} style={{padding: '8px', borderBottom: '1px solid #e0e0e0', borderLeft: '3px solid #2196F3', paddingLeft: '10px'}}>
                    <strong>{idx + 1}. {m.client}</strong>
                    <div style={{color: '#666', fontSize: '10px', marginTop: '2px'}}>
                      {m.start ? new Date(m.start).toLocaleString() : 'N/A'}
                    </div>
                  </div>
                ))
              ) : (
                <div style={{color: '#999', fontSize: '12px'}}>No timeline available</div>
              )}
            </div>
          )}
          
          {activeTab === 'plans' && (
            <div style={{padding: '12px'}}>
              {savedPlans.length === 0 ? (
                <div style={{color: '#999', fontSize: '12px', textAlign: 'center', padding: '20px'}}>
                  No saved plans yet. Optimize orders and click "Save Plan to Calendar" to create one.
                </div>
              ) : (
                <div>
                  {savedPlans.map((plan, idx) => (
                    <div key={plan.id} style={{padding: '10px', marginBottom: '8px', backgroundColor: '#f5f5f5', border: '1px solid #ddd', borderRadius: '3px'}}>
                      <div style={{fontWeight: 'bold', marginBottom: '4px'}}>📋 {plan.name}</div>
                      <div style={{fontSize: '10px', color: '#666', marginBottom: '6px'}}>
                        {plan.orders.length} orders • {new Date(plan.date).toLocaleDateString()} • 
                        <span style={{color: plan.addedToCalendar ? '#28a745' : '#ff9f00', fontWeight: 'bold', marginLeft: '4px'}}>
                          {plan.addedToCalendar ? '✓ In Calendar' : '⏳ Pending'}
                        </span>
                      </div>
                      <div style={{display: 'flex', gap: '4px'}}>
                        <button style={{flex: 1, padding: '4px 6px', backgroundColor: '#2196F3', color: 'white', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '10px'}}>
                          View
                        </button>
                        {!plan.addedToCalendar && (
                          <button style={{flex: 1, padding: '4px 6px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '10px'}}>
                            Add to Calendar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
