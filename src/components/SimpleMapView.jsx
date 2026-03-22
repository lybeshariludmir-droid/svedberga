import React, { useEffect, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { geocodeAddress } from '../utils/geocode'
import { readScopedJson, writeScopedJson } from '../utils/tenantStorage'

const STATUS_COLORS = {
  live: '#28a745',
  inprogress: '#ff9f00',
  delay: '#dc3545',
  done: '#6c757d'
}

const sampleMarkers = [
  { id: 1, name: 'Client A', pos: [59.3293, 18.0686], status: 'live' }
]

function readOrders(){
  try{
    const orders = readScopedJson('sved_orders', [])
    return Array.isArray(orders) ? orders : []
  }catch(e){ return sampleMarkers }
}

function toMarkers(orders){
  const markers = orders
    .map(o => ({ ...o, latNum: Number(o.lat), lonNum: Number(o.lon) }))
    .filter(o => Number.isFinite(o.latNum) && Number.isFinite(o.lonNum))
    .map(o=>({ id: o.id, name: o.title || o.client, pos: [o.latNum, o.lonNum], status: o.status || 'live' }))
  return markers.length ? markers : sampleMarkers
}

function MapResizeHandler(){
  const map = useMap()

  useEffect(() => {
    const container = map.getContainer()
    if(!container) return

    const refreshMap = () => map.invalidateSize(false)

    refreshMap()
    const rafId = requestAnimationFrame(refreshMap)
    window.addEventListener('resize', refreshMap)

    let observer
    if(typeof ResizeObserver !== 'undefined'){
      observer = new ResizeObserver(() => refreshMap())
      observer.observe(container)
      if(container.parentElement) observer.observe(container.parentElement)
    }

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', refreshMap)
      if(observer) observer.disconnect()
    }
  }, [map])

  return null
}

export default function SimpleMapView(){
  const [markers, setMarkers] = useState(() => toMarkers(readOrders()))
  const [extraMarkers, setExtraMarkers] = useState([])

  useEffect(() => {
    let cancelled = false

    async function reloadAndFillCoordinates(){
      const orders = readOrders()
      const missing = orders.filter(o =>
        !Number.isFinite(Number(o?.lat)) || !Number.isFinite(Number(o?.lon))
      )

      if(missing.length === 0){
        if(!cancelled) setMarkers(toMarkers(orders))
        return
      }

      let changed = false
      const nextOrders = [...orders]

      for(const order of missing){
        const address = String(order?.address || '').trim()
        if(!address) continue
        try{
          const geo = await geocodeAddress(address)
          if(!geo) continue
          const idx = nextOrders.findIndex(x => x.id === order.id)
          if(idx === -1) continue
          nextOrders[idx] = { ...nextOrders[idx], lat: geo.lat, lon: geo.lon }
          changed = true
        }catch(_e){}
      }

      if(changed){
        writeScopedJson('sved_orders', nextOrders)
        window.dispatchEvent(new Event('sved-orders-updated'))
      }

      if(!cancelled) setMarkers(toMarkers(changed ? nextOrders : orders))
    }

    const onOrdersUpdated = () => { reloadAndFillCoordinates() }
    window.addEventListener('sved-orders-updated', onOrdersUpdated)
    reloadAndFillCoordinates()

    return () => {
      cancelled = true
      window.removeEventListener('sved-orders-updated', onOrdersUpdated)
    }
  }, [])

  useEffect(() => {
    function onWorkerLocation(e){
      const lat = Number(e?.detail?.lat)
      const lon = Number(e?.detail?.lon)
      if(!Number.isFinite(lat) || !Number.isFinite(lon)) return
      setExtraMarkers([
        {
          id: 'worker-live',
          name: 'Your live position',
          pos: [lat, lon],
          status: 'live',
          isWorker: true
        }
      ])
    }

    window.addEventListener('sved-worker-location', onWorkerLocation)
    return () => window.removeEventListener('sved-worker-location', onWorkerLocation)
  }, [])
  
  return (
    <MapContainer center={[59.3293,18.0686]} zoom={13} style={{height:'100%',width:'100%'}}>
      <MapResizeHandler />
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
      {markers.map(m=> (
        <CircleMarker key={m.id} center={m.pos} radius={8} pathOptions={{color: STATUS_COLORS[m.status]}}>
          <Popup>
            <div><strong>{m.name}</strong></div>
            <div>Status: {m.status}</div>
          </Popup>
        </CircleMarker>
      ))}
      {extraMarkers.map(m => (
        <CircleMarker key={m.id} center={m.pos} radius={10} pathOptions={{color:'#1d4ed8', fillColor:'#2563eb', fillOpacity:0.95}}>
          <Popup>
            <div><strong>{m.name}</strong></div>
            <div>Live GPS</div>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  )
}
