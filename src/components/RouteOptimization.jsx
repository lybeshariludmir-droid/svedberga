import React, { useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Polyline, Tooltip, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { geocodeAddress } from '../utils/geocode'
import { readScopedJson } from '../utils/tenantStorage'
import { readBranding } from '../utils/branding'

function distanceKm(a, b){
  const R = 6371
  const dLat = (b[0] - a[0]) * Math.PI / 180
  const dLon = (b[1] - a[1]) * Math.PI / 180
  const s1 = Math.sin(dLat / 2)
  const s2 = Math.sin(dLon / 2)
  const aa = s1 * s1 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * s2 * s2
  const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1 - aa))
  return R * c
}

function optimizeNearest(startPoint, stops){
  const remaining = [...stops]
  const ordered = []
  let current = startPoint || null

  if(!current && remaining.length > 0){
    const first = remaining.shift()
    ordered.push({ ...first, legKm: 0 })
    current = first.pos
  }

  if(!current) return ordered

  while(remaining.length > 0){
    let nearestIdx = 0
    let nearestDist = distanceKm(current, remaining[0].pos)
    for(let i = 1; i < remaining.length; i++){
      const d = distanceKm(current, remaining[i].pos)
      if(d < nearestDist){
        nearestDist = d
        nearestIdx = i
      }
    }
    const picked = remaining.splice(nearestIdx, 1)[0]
    ordered.push({ ...picked, legKm: nearestDist })
    current = picked.pos
  }

  return ordered
}

function groupColor(index){
  const colors = ['#2563eb', '#16a34a', '#dc2626', '#f59e0b', '#7c3aed', '#db2777']
  return colors[index % colors.length]
}

function createDefaultGroups(){
  return Array.from({ length: 8 }).map((_, i) => ({
    id: `g${i + 1}`,
    name: `Group ${i + 1}`,
    startAddress: '',
    startPos: null
  }))
}

function normalizeExternalOrders(raw){
  if(!Array.isArray(raw)) return []
  return raw.map((o, idx) => {
    const lat = Number(o?.lat)
    const lon = Number(o?.lon)
    const hasPos = Number.isFinite(lat) && Number.isFinite(lon)
    return {
      id: o?.sourceOrderId ? `ext_${o.sourceOrderId}` : `ext_${Date.now()}_${idx}`,
      sourceOrderId: o?.sourceOrderId || null,
      orderNo: String(o?.orderNo || o?.sourceOrderId || `EXT-${idx + 1}`),
      address: String(o?.address || 'Unknown address'),
      display: String(o?.address || 'Unknown address'),
      pos: hasPos ? [lat, lon] : [59.3293, 18.0686],
      groupId: null,
      createdAt: Number(o?.createdAt || Date.now()),
      geocoded: hasPos
    }
  })
}

function MapViewSync({ center, zoom, resizeSignal }){
  const map = useMap()

  useEffect(() => {
    map.setView(center, zoom)
  }, [map, center, zoom])

  useEffect(() => {
    const id = window.requestAnimationFrame(() => map.invalidateSize())
    return () => window.cancelAnimationFrame(id)
  }, [map, resizeSignal])

  return null
}

export default function RouteOptimization({ readOnly = false, allowAddOrderInReadOnly = false }){
  const canAddStop = !readOnly || allowAddOrderInReadOnly
  const [globalStartAddress, setGlobalStartAddress] = useState('')
  const [globalStartPoint, setGlobalStartPoint] = useState(null)
  const [orderNo, setOrderNo] = useState('')
  const [orderAddress, setOrderAddress] = useState('')
  const [orderTargetGroupId, setOrderTargetGroupId] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [orders, setOrders] = useState([])
  const [groups, setGroups] = useState(createDefaultGroups)
  const [collapsedGroupIds, setCollapsedGroupIds] = useState([])
  const [activeGroupId, setActiveGroupId] = useState('g1')
  const [mapShowMode, setMapShowMode] = useState('active')
  const [selectedGroupIds, setSelectedGroupIds] = useState(['g1'])
  const [optimizeScope, setOptimizeScope] = useState('active')
  const [optimizedStops, setOptimizedStops] = useState([])
  const [optimizedByGroup, setOptimizedByGroup] = useState({})
  const [draggingOrderId, setDraggingOrderId] = useState(null)
  const [draggingGroupId, setDraggingGroupId] = useState(null)
  const [groupDropTargetId, setGroupDropTargetId] = useState(null)
  const [mapPickedOrderId, setMapPickedOrderId] = useState(null)
  const [leftPaneWidth, setLeftPaneWidth] = useState(340)
  const [mapPaneHeight, setMapPaneHeight] = useState(280)
  const [activeResize, setActiveResize] = useState(null)
  const [mapZoom, setMapZoom] = useState(11)

  useEffect(() => {
    function loadExternalOrders(){
      try{
        const parsed = normalizeExternalOrders(readScopedJson('sved_optimization_orders', []))
        if(parsed.length === 0) return

        setOrders(prev => {
          const bySource = new Map(prev.map(x => [x.sourceOrderId || x.id, x]))
          const incoming = parsed.filter(x => !bySource.has(x.sourceOrderId || x.id))
          if(incoming.length === 0) return prev
          return [...prev, ...incoming]
        })
      }catch(_e){}
    }

    loadExternalOrders()
    window.addEventListener('sved-optimization-orders-updated', loadExternalOrders)
    window.addEventListener('storage', loadExternalOrders)
    return () => {
      window.removeEventListener('sved-optimization-orders-updated', loadExternalOrders)
      window.removeEventListener('storage', loadExternalOrders)
    }
  }, [])

  useEffect(() => {
    if(!activeResize) return

    function onMove(e){
      if(activeResize.type === 'left-pane'){
        const next = activeResize.startWidth + (e.clientX - activeResize.startX)
        setLeftPaneWidth(Math.max(280, Math.min(620, next)))
      }
      if(activeResize.type !== 'map-pane') return
      const next = activeResize.startHeight + (e.clientY - activeResize.startY)
      setMapPaneHeight(Math.max(220, Math.min(760, next)))
    }

    function onUp(){
      setActiveResize(null)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [activeResize])

  function startMapResize(e){
    e.preventDefault()
    setActiveResize({ type: 'map-pane', startY: e.clientY, startHeight: mapPaneHeight })
  }

  function startLeftResize(e){
    e.preventDefault()
    setActiveResize({ type: 'left-pane', startX: e.clientX, startWidth: leftPaneWidth })
  }

  const firstGroupId = groups[0]?.id || 'g1'

  useEffect(() => {
    setSelectedGroupIds(prev => {
      const allowed = new Set(groups.map(g => g.id))
      const filtered = prev.filter(id => allowed.has(id))
      return filtered.length > 0 ? filtered : [groups[0]?.id || 'g1']
    })
  }, [groups])

  const visibleOrders = useMemo(() => {
    if(mapShowMode === 'all') return orders
    if(mapShowMode === 'multi') return orders.filter(o => selectedGroupIds.includes(o.groupId))
    return orders.filter(o => o.groupId === activeGroupId)
  }, [orders, mapShowMode, activeGroupId, selectedGroupIds])

  const optimizationOrders = useMemo(() => {
    if(optimizeScope === 'all') return orders
    if(optimizeScope === 'multi') return orders.filter(o => selectedGroupIds.includes(o.groupId))
    return orders.filter(o => o.groupId === activeGroupId)
  }, [orders, optimizeScope, activeGroupId, selectedGroupIds])

  const orderedVisibleForPolyline = useMemo(() => {
    if(mapShowMode !== 'active') return visibleOrders
    const activeList = optimizedByGroup[activeGroupId] || []
    if(activeList.length === 0) return visibleOrders
    const orderMap = new Map(visibleOrders.map(o => [o.id, o]))
    return activeList.map(s => orderMap.get(s.id)).filter(Boolean)
  }, [mapShowMode, visibleOrders, optimizedByGroup, activeGroupId])

  const activeGroup = groups.find(g => g.id === activeGroupId) || groups[0]
  const activeGroupStart = activeGroup?.startPos || null
  const routeStartPoint = activeGroupStart || globalStartPoint

  const routePolyline = useMemo(() => {
    if(orderedVisibleForPolyline.length === 0) return []
    if(routeStartPoint) return [routeStartPoint, ...orderedVisibleForPolyline.map(s => s.pos)]
    return orderedVisibleForPolyline.map(s => s.pos)
  }, [routeStartPoint, orderedVisibleForPolyline])

  const mapCenter = useMemo(() => {
    if(routeStartPoint) return routeStartPoint
    if(visibleOrders[0]) return visibleOrders[0].pos
    return [59.3293, 18.0686]
  }, [routeStartPoint, visibleOrders])

  const totalDistance = useMemo(() => {
    return optimizedStops.reduce((sum, s) => sum + (s.legKm || 0), 0)
  }, [optimizedStops])

  async function resolveGlobalStart(){
    if(globalStartPoint) return globalStartPoint
    if(!globalStartAddress.trim()) return null
    const startGeo = await geocodeAddress(globalStartAddress.trim())
    if(!startGeo) throw new Error('Nisja globale nuk u gjet')
    const pos = [Number(startGeo.lat), Number(startGeo.lon)]
    setGlobalStartPoint(pos)
    return pos
  }

  async function resolveGroupStart(groupId){
    const group = groups.find(g => g.id === groupId)
    if(!group) return null
    if(group.startPos) return group.startPos
    if(!group.startAddress.trim()) return null
    const startGeo = await geocodeAddress(group.startAddress.trim())
    if(!startGeo) throw new Error(`Nisja per ${group.name} nuk u gjet`)
    const pos = [Number(startGeo.lat), Number(startGeo.lon)]
    setGroups(prev => prev.map(g => g.id === groupId ? { ...g, startPos: pos } : g))
    return pos
  }

  async function addOrder(){
    setError('')
    if(!orderNo.trim()){
      setError('Vendos numrin e porosise')
      return
    }
    if(!orderAddress.trim()){
      setError('Vendos adresen e porosise')
      return
    }

    setLoading(true)
    try{
      let g = null
      try{
        g = await geocodeAddress(orderAddress.trim())
      }catch(_err){
        g = null
      }

      const fallbackPos = routeStartPoint || mapCenter || [59.3293, 18.0686]
      const pickedPos = g ? [Number(g.lat), Number(g.lon)] : fallbackPos

      const newOrder = {
        id: `o_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        orderNo: orderNo.trim(),
        address: orderAddress.trim(),
        display: g?.display_name || orderAddress.trim(),
        pos: pickedPos,
        groupId: orderTargetGroupId || null,
        createdAt: Date.now(),
        geocoded: Boolean(g)
      }

      setOrders(prev => [...prev, newOrder])
      setOrderNo('')
      setOrderAddress('')
      setOptimizedStops([])

      if(!g){
        setError('Adresa nuk u gjet sakte. Porosia u shtua me pozicion provizor.')
      }
    }catch(e){
      setError(e.message || 'Gabim gjate shtimit te porosise')
    } finally {
      setLoading(false)
    }
  }

  async function calculateRoute(){
    setError('')
    if(optimizationOrders.length === 0){
      setError('Nuk ka porosi per t\'u optimizuar ne pamjen aktuale')
      return
    }

    setLoading(true)
    try{
      const globalStart = await resolveGlobalStart()
      const targetGroupIds = optimizeScope === 'active'
        ? [activeGroupId]
        : optimizeScope === 'multi'
          ? selectedGroupIds
          : groups.map(g => g.id)

      const nextByGroup = {}
      for(const gid of targetGroupIds){
        const groupOrders = orders.filter(o => o.groupId === gid)
        if(groupOrders.length === 0) continue
        const groupStart = await resolveGroupStart(gid)
        const start = groupStart || globalStart || null
        const optimized = optimizeNearest(start, groupOrders)
        nextByGroup[gid] = optimized.map(x => ({ ...x, id: x.id }))
      }

      setOptimizedByGroup(prev => ({ ...prev, ...nextByGroup }))
      setOptimizedStops(nextByGroup[activeGroupId] || [])
    }catch(e){
      setError(e.message || 'Gabim gjate optimizimit')
    } finally {
      setLoading(false)
    }
  }

  function moveOrderToGroup(orderId, groupId){
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, groupId } : o))
    setOptimizedStops([])
    setOptimizedByGroup({})
  }

  function onDropGroup(groupId){
    if(draggingGroupId){
      if(draggingGroupId !== groupId){
        setGroups(prev => {
          const from = prev.findIndex(g => g.id === draggingGroupId)
          const to = prev.findIndex(g => g.id === groupId)
          if(from < 0 || to < 0) return prev
          const next = [...prev]
          const [moved] = next.splice(from, 1)
          next.splice(to, 0, moved)
          return next
        })
      }
      setDraggingGroupId(null)
      setGroupDropTargetId(null)
      return
    }

    if(!draggingOrderId) return
    moveOrderToGroup(draggingOrderId, groupId)
    setDraggingOrderId(null)
    setMapPickedOrderId(null)
  }

  function onDropUnassigned(){
    if(!draggingOrderId) return
    moveOrderToGroup(draggingOrderId, null)
    setDraggingOrderId(null)
    setMapPickedOrderId(null)
  }

  function onGroupDragStart(e, groupId){
    e.dataTransfer.effectAllowed = 'move'
    setDraggingGroupId(groupId)
  }

  function onGroupDragEnd(){
    setDraggingGroupId(null)
    setGroupDropTargetId(null)
  }

  function addGroup(){
    if(readOnly) return
    const nextNumber = groups.length + 1
    setGroups(prev => [...prev, {
      id: `g_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: `Group ${nextNumber}`,
      startAddress: '',
      startPos: null
    }])
  }

  function removeGroup(groupId){
    if(readOnly) return
    const group = groups.find(g => g.id === groupId)
    if(!group || groups.length <= 1) return
    if(!window.confirm(`Delete ${group.name}? Porosite do kalojne pa grup.`)) return

    setGroups(prev => {
      const next = prev.filter(g => g.id !== groupId)
      if(activeGroupId === groupId){
        setActiveGroupId(next[0]?.id || 'g1')
      }
      return next
    })
    setCollapsedGroupIds(prev => prev.filter(id => id !== groupId))
    if(orderTargetGroupId === groupId) setOrderTargetGroupId('')
    setOrders(prev => prev.map(o => o.groupId === groupId ? { ...o, groupId: null } : o))
    setOptimizedStops([])
  }

  function toggleGroupCollapsed(groupId){
    setCollapsedGroupIds(prev => prev.includes(groupId) ? prev.filter(id => id !== groupId) : [...prev, groupId])
  }

  function updateGroupName(groupId, value){
    if(readOnly) return
    setGroups(prev => prev.map(g => g.id === groupId ? { ...g, name: value } : g))
  }

  function updateGroupStartAddress(groupId, value){
    if(readOnly) return
    setGroups(prev => prev.map(g => g.id === groupId ? { ...g, startAddress: value, startPos: null } : g))
    if(groupId === activeGroupId) setOptimizedStops([])
    setOptimizedByGroup({})
  }

  function sendGroupPlanByEmail(groupId){
    const branding = readBranding()
    const group = groups.find(g => g.id === groupId)
    if(!group) return
    const groupOrders = orders.filter(o => o.groupId === groupId)
    const optimized = optimizedByGroup[groupId] || []
    const byId = new Map(groupOrders.map(o => [o.id, o]))
    const ordered = optimized.length > 0
      ? optimized.map(s => byId.get(s.id)).filter(Boolean)
      : groupOrders

    const startText = group.startAddress?.trim() || globalStartAddress?.trim() || 'N/A'
    const lines = ordered.map((o, i) => `${i + 1}. #${o.orderNo} - ${o.address}`)
    const body = [
      `Plan ditor per ${group.name}`,
      `Nisja: ${startText}`,
      '',
      'Rradha e ndalesave:',
      ...(lines.length > 0 ? lines : ['(nuk ka porosi ne kete grup)']),
      '',
      `Ky plan u gjenerua nga ${branding.companyName || 'JLB'}.`
    ].join('\n')

    const subject = encodeURIComponent(`Plan ditor - ${group.name}`)
    const encodedBody = encodeURIComponent(body)
    window.location.href = `mailto:?subject=${subject}&body=${encodedBody}`
  }

  function onMarkerClick(orderId){
    setMapPickedOrderId(orderId)
    setError('Porosia u zgjodh nga harta. Kliko ne nje grup per ta kaluar atje.')
  }

  function toggleSelectedGroup(groupId){
    setSelectedGroupIds(prev => {
      if(prev.includes(groupId)){
        const next = prev.filter(id => id !== groupId)
        return next.length > 0 ? next : prev
      }
      return [...prev, groupId]
    })
  }

  function markerIndex(orderId){
    const groupId = orders.find(o => o.id === orderId)?.groupId || null
    const list = groupId ? (optimizedByGroup[groupId] || []) : []
    const optIdx = list.findIndex(x => x.id === orderId)
    if(optIdx >= 0) return optIdx + 1
    const idx = visibleOrders.findIndex(x => x.id === orderId)
    return idx >= 0 ? idx + 1 : 0
  }

  const unassignedOrders = orders.filter(o => !o.groupId)
  const sequenceMap = useMemo(() => {
    const map = new Map()
    Object.values(optimizedByGroup).forEach(list => {
      list.forEach((o, i) => map.set(o.id, i + 1))
    })
    return map
  }, [optimizedByGroup])
  const resizeSignal = `${visibleOrders.length}-${routePolyline.length}-${mapShowMode}-${mapZoom}-${mapPaneHeight}`

  return (
    <section className="orders-manager route-opt-page">
      <div className="route-opt-layout" style={{ '--route-left-width': `${leftPaneWidth}px` }}>
        <aside className="route-opt-left">
          <div className="route-opt-inline-title">Route Optimization</div>
          {readOnly && (
            <div style={{ fontSize: 12, color: '#7a5c1a', background: '#fff5da', border: '1px solid #f0d492', borderRadius: 6, padding: '6px 8px', marginBottom: 8 }}>
              Read-only mode: route edit actions are locked.
              {allowAddOrderInReadOnly ? ' You can add a stop only.' : ''}
            </div>
          )}

          <div className="route-opt-card">
            <h3>Add Order</h3>
            <div className="route-opt-row2">
              <input disabled={!canAddStop} placeholder="Numri i porosise" value={orderNo} onChange={e => setOrderNo(e.target.value)} />
              <input disabled={!canAddStop} placeholder="Adresa e porosise" value={orderAddress} onChange={e => setOrderAddress(e.target.value)} />
              <select disabled={!canAddStop} value={orderTargetGroupId} onChange={e => setOrderTargetGroupId(e.target.value)}>
                <option value="">Shto pa grup (opsionale)</option>
                {groups.map(g => <option key={g.id} value={g.id}>Shto te {g.name}</option>)}
              </select>
            </div>
            <button className="primary" onClick={addOrder} disabled={loading || !canAddStop}>{loading ? 'Duke shtuar...' : 'Shto Porosi'}</button>
          </div>

          <div className="route-opt-card">
            <h3>Route Settings</h3>
            <input placeholder="Pika e nisjes globale (opsionale)" value={globalStartAddress} onChange={e => { setGlobalStartAddress(e.target.value); setGlobalStartPoint(null) }} />
            <div className="route-opt-group-filter">
              <label>Shfaq ne harte:</label>
              <select value={mapShowMode} onChange={e => setMapShowMode(e.target.value)}>
                <option value="active">Vetem grupi aktiv</option>
                <option value="multi">Nje ose me shume grupe</option>
                <option value="all">Te gjitha porosite</option>
              </select>
            </div>
            {mapShowMode === 'multi' && (
              <div className="route-opt-multi-groups">
                {groups.map(g => (
                  <label key={g.id}>
                    <input type="checkbox" checked={selectedGroupIds.includes(g.id)} onChange={() => toggleSelectedGroup(g.id)} />
                    {g.name}
                  </label>
                ))}
              </div>
            )}

            <div className="route-opt-group-filter">
              <label>Optimering:</label>
              <select value={optimizeScope} onChange={e => setOptimizeScope(e.target.value)}>
                <option value="active">Vetem grupi aktiv</option>
                <option value="multi">Nje ose me shume grupe</option>
                <option value="all">Te gjitha porosite</option>
              </select>
            </div>

            {optimizeScope === 'multi' && (
              <div className="route-opt-multi-groups">
                {groups.map(g => (
                  <label key={g.id}>
                    <input type="checkbox" checked={selectedGroupIds.includes(g.id)} onChange={() => toggleSelectedGroup(g.id)} />
                    {g.name}
                  </label>
                ))}
              </div>
            )}

            <button className="primary" onClick={calculateRoute} disabled={loading || optimizationOrders.length === 0 || readOnly}>{loading ? 'Duke llogaritur...' : 'Optimering'}</button>
            <button className="route-opt-delete-active" type="button" onClick={() => removeGroup(activeGroupId)} disabled={groups.length <= 1 || readOnly}>Delete Group Aktiv</button>
          </div>

          <div className="route-opt-card">
            <h3>Orders Summary</h3>
            <div><strong>Total:</strong> {orders.length} porosi</div>
            <div><strong>Ne harte:</strong> {visibleOrders.length}</div>
            <div><strong>Pa grup:</strong> {unassignedOrders.length}</div>
            <div><strong>Distanca (opt):</strong> {totalDistance.toFixed(1)} km</div>
            <div className="route-opt-order-table all-orders" onDragOver={e => e.preventDefault()} onDrop={onDropUnassigned}>
              {unassignedOrders.map(o => (
                <div key={o.id} className="route-opt-order-row" draggable={!readOnly} onDragStart={() => !readOnly && setDraggingOrderId(o.id)}>
                  <span className="orderno">{(sequenceMap.get(o.id) || '-')} • #{o.orderNo}</span>
                  <span className="addr">{o.address}</span>
                  <span className="legkm">{optimizedStops.find(x => x.id === o.id)?.legKm?.toFixed(1) || '-'} km</span>
                </div>
              ))}
              {unassignedOrders.length === 0 && <div className="route-opt-empty">Nuk ka porosi pa grup</div>}
            </div>
          </div>
        </aside>

        <div className="route-opt-splitter route-opt-splitter-v" onMouseDown={startLeftResize} title="Resize left panel" />

        <main className="route-opt-main" style={{ '--route-map-height': `${mapPaneHeight}px` }}>
          {error && <div className="route-opt-error">{error}</div>}

          <div className="route-opt-main-split">
            <div className="route-opt-card route-opt-map-panel">
              <div className="route-opt-map">
                <div className="route-opt-map-tools">
                  <span className="route-opt-map-title">Map</span>
                  <div className="route-opt-zoom-controls">
                    <button title="Make map panel taller" onClick={() => setMapPaneHeight(h => Math.min(760, h + 60))}>[]+</button>
                    <button title="Make map panel smaller" onClick={() => setMapPaneHeight(h => Math.max(220, h - 60))}>[]-</button>
                    <button onClick={() => setMapZoom(z => Math.min(18, z + 1))}>+</button>
                    <button onClick={() => setMapZoom(z => Math.max(3, z - 1))}>-</button>
                  </div>
                </div>
                <MapContainer center={mapCenter} zoom={mapZoom} style={{ height: '100%', width: '100%' }} zoomControl={false}>
                  <MapViewSync center={mapCenter} zoom={mapZoom} resizeSignal={resizeSignal} />
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />

                  {routeStartPoint && (
                    <CircleMarker center={routeStartPoint} radius={10} pathOptions={{ color: '#0b5', fillColor: '#0b5', fillOpacity: 0.9 }}>
                      <Tooltip permanent direction="top">Start</Tooltip>
                    </CircleMarker>
                  )}

                  {visibleOrders.map(stop => {
                    const groupIdx = groups.findIndex(g => g.id === stop.groupId)
                    const color = groupColor(groupIdx >= 0 ? groupIdx : 0)
                    return (
                      <CircleMarker key={stop.id} center={stop.pos} radius={9} eventHandlers={{ click: () => onMarkerClick(stop.id) }} pathOptions={{ color, fillColor: color, fillOpacity: 0.9 }}>
                        <Tooltip permanent direction="top">{markerIndex(stop.id)}</Tooltip>
                        <Tooltip direction="right" offset={[10, 0]}>
                          <div style={{minWidth:180}}>
                            <div style={{fontWeight:700}}>#{stop.orderNo || '-'}</div>
                            <div style={{fontSize:12}}>{stop.address || '-'}</div>
                            <div style={{fontSize:12, color:'#4f6f8b'}}>Group: {(groups.find(g => g.id === stop.groupId)?.name) || 'Unassigned'}</div>
                          </div>
                        </Tooltip>
                      </CircleMarker>
                    )
                  })}

                  {routePolyline.length > 1 && <Polyline positions={routePolyline} pathOptions={{ color: '#ff6b00', weight: 4 }} />}
                </MapContainer>
              </div>
            </div>
            <div className="route-opt-splitter route-opt-splitter-h" onMouseDown={startMapResize} title="Resize map and groups" />

            <div className="route-opt-card route-opt-groups-panel">
              <div className="route-opt-card-head">
                <h3>Groups</h3>
                <span>{groups.length} groups</span>
              </div>

              <div className="route-opt-groups-grid">
              {groups.map((group, groupIdx) => {
                const groupOrders = orders.filter(o => o.groupId === group.id)
                const isActive = activeGroupId === group.id
                const isDragging = draggingGroupId === group.id
                const isDropTarget = groupDropTargetId === group.id && draggingGroupId && draggingGroupId !== group.id
                const isCollapsed = collapsedGroupIds.includes(group.id)

                return (
                  <div
                    key={group.id}
                    className={`route-opt-group ${isActive ? 'active' : ''} ${isDragging ? 'dragging' : ''} ${isDropTarget ? 'drop-target' : ''} ${isCollapsed ? 'collapsed' : ''}`}
                    onClick={() => {
                      if(mapPickedOrderId){
                        moveOrderToGroup(mapPickedOrderId, group.id)
                        setMapPickedOrderId(null)
                        setError('')
                      }
                      setActiveGroupId(group.id)
                    }}
                    onDragOver={(e) => {
                      if(readOnly) return
                      e.preventDefault()
                      if(draggingGroupId && draggingGroupId !== group.id) setGroupDropTargetId(group.id)
                    }}
                    onDrop={() => !readOnly && onDropGroup(group.id)}
                  >
                    <div className="route-opt-group-head">
                      <span className="route-opt-dot" style={{ background: groupColor(groupIdx) }}></span>
                      <span
                        className="route-opt-group-handle"
                        draggable={!readOnly}
                        onDragStart={(e) => !readOnly && onGroupDragStart(e, group.id)}
                        onDragEnd={onGroupDragEnd}
                        onClick={e => e.stopPropagation()}
                        title="Drag per renditje"
                      >
                        ::
                      </span>
                      <input disabled={readOnly} className="route-opt-group-name" value={group.name} onChange={e => updateGroupName(group.id, e.target.value)} />
                      <span>({groupOrders.length})</span>
                      <button type="button" className="route-opt-group-collapse" onClick={(e) => { e.stopPropagation(); toggleGroupCollapsed(group.id) }}>
                        {isCollapsed ? '+' : '-'}
                      </button>
                      <button type="button" className="route-opt-group-email" onClick={(e) => { e.stopPropagation(); sendGroupPlanByEmail(group.id) }}>Email</button>
                      <button type="button" className="route-opt-group-remove" onClick={(e) => { e.stopPropagation(); removeGroup(group.id) }} disabled={groups.length <= 1 || readOnly}>x</button>
                    </div>

                    <div className="route-opt-group-body">
                      <input disabled={readOnly} className="route-opt-group-start" placeholder="Nisja e grupit (opsionale)" value={group.startAddress} onChange={e => updateGroupStartAddress(group.id, e.target.value)} />
                      <div className="route-opt-order-table">
                        {groupOrders.map(o => (
                          <div key={o.id} className="route-opt-order-row" draggable={!readOnly} onDragStart={() => !readOnly && setDraggingOrderId(o.id)}>
                            <span className="orderno">{(sequenceMap.get(o.id) || '-')} • #{o.orderNo}</span>
                            <span className="addr">{o.address}</span>
                          </div>
                        ))}
                        {groupOrders.length === 0 && <div className="route-opt-empty">Drop ketu</div>}
                      </div>
                    </div>
                  </div>
                )
              })}

              <button type="button" className="route-opt-group-add" disabled={readOnly} onClick={addGroup}>+ Group</button>
              </div>
            </div>
          </div>
        </main>
      </div>

    </section>
  )
}
