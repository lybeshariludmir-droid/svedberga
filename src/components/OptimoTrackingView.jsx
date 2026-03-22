import React, { useMemo } from 'react'
import { MapContainer, TileLayer, CircleMarker, Polyline, Tooltip } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { readScopedJson } from '../utils/tenantStorage'

const KEY_DELIVERIES = 'sved_optimo_simple_deliveries'
const KEY_DRIVER_LOCATIONS = 'sved_optimo_simple_driver_locations'

export default function OptimoTrackingView({ trackToken = '', trackCompany = 'jlb' }) {
  const deliveries = readScopedJson(KEY_DELIVERIES, [], trackCompany)
  const driverLocations = readScopedJson(KEY_DRIVER_LOCATIONS, {}, trackCompany)

  const delivery = useMemo(() => {
    const list = Array.isArray(deliveries) ? deliveries : []
    return list.find((d) => String(d?.trackingToken || '') === String(trackToken || '')) || null
  }, [deliveries, trackToken])

  const driverPos = useMemo(() => {
    if (!delivery?.driver) return null
    const loc = driverLocations?.[delivery.driver]
    const lat = Number(loc?.lat)
    const lon = Number(loc?.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
    return [lat, lon]
  }, [delivery, driverLocations])

  const dropPos = useMemo(() => {
    const lat = Number(delivery?.lat)
    const lon = Number(delivery?.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
    return [lat, lon]
  }, [delivery])

  const center = driverPos || dropPos || [59.3293, 18.0686]

  if (!trackToken) {
    return (
      <div style={{ padding: 20 }}>
        <h2>Tracking</h2>
        <div>Missing tracking token.</div>
      </div>
    )
  }

  if (!delivery) {
    return (
      <div style={{ padding: 20 }}>
        <h2>Tracking</h2>
        <div>Tracking entry not found.</div>
      </div>
    )
  }

  return (
    <section style={{ padding: 16, maxWidth: 980, margin: '0 auto' }}>
      <h2 style={{ marginTop: 0 }}>Live Delivery Tracking</h2>
      <div style={{ marginBottom: 10, color: '#35506d' }}>
        <strong>Client:</strong> {delivery.clientName || delivery.recipient || '-'} | <strong>Status:</strong> {delivery.status || 'pending'} | <strong>ETA:</strong> {delivery.eta || '-'}
      </div>
      <div style={{ marginBottom: 10, color: '#35506d' }}>
        <strong>Address:</strong> {delivery.address || '-'}
      </div>

      <div style={{ border: '1px solid #d5e2f1', borderRadius: 10, overflow: 'hidden', height: '62vh', minHeight: 360 }}>
        <MapContainer center={center} zoom={12} style={{ height: '100%', width: '100%' }}>
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />

          {dropPos && (
            <CircleMarker center={dropPos} radius={10} pathOptions={{ color: '#2563eb', fillColor: '#2563eb', fillOpacity: 0.9 }}>
              <Tooltip permanent direction="top">Drop</Tooltip>
            </CircleMarker>
          )}

          {driverPos && (
            <CircleMarker center={driverPos} radius={10} pathOptions={{ color: '#0b9f59', fillColor: '#0b9f59', fillOpacity: 0.9 }}>
              <Tooltip permanent direction="top">Driver</Tooltip>
            </CircleMarker>
          )}

          {driverPos && dropPos && (
            <Polyline positions={[driverPos, dropPos]} pathOptions={{ color: '#ff6b00', weight: 4 }} />
          )}
        </MapContainer>
      </div>
    </section>
  )
}
