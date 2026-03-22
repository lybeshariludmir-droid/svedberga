import React, { useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Polyline, Tooltip } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { geocodeAddress } from '../utils/geocode'
import { getActiveCompanyId, readScopedJson, writeScopedJson } from '../utils/tenantStorage'

const KEY_DELIVERIES = 'sved_optimo_simple_deliveries'
const KEY_DRIVERS = 'sved_optimo_simple_drivers'
const KEY_DRIVER_LOCATIONS = 'sved_optimo_simple_driver_locations'
const KEY_ROUTING_SETTINGS = 'sved_optimo_simple_routing_settings'

const AVG_SPEED_KMH = 35
const STOP_SERVICE_MIN = 8

function buildId(prefix = 'd') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

function buildToken() {
  return `trk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function todayYmd() {
  return new Date().toISOString().slice(0, 10)
}

function minutesToClock(totalMins) {
  const m = Math.max(0, Math.round(Number(totalMins || 0)))
  const hh = String(Math.floor(m / 60)).padStart(2, '0')
  const mm = String(m % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

function clockToMinutes(text, fallback = null) {
  const raw = String(text || '').trim()
  const m = raw.match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return fallback
  const h = Number(m[1])
  const mm = Number(m[2])
  if (h < 0 || h > 23 || mm < 0 || mm > 59) return fallback
  return h * 60 + mm
}

function distanceKm(a, b) {
  const R = 6371
  const dLat = (b[0] - a[0]) * Math.PI / 180
  const dLon = (b[1] - a[1]) * Math.PI / 180
  const s1 = Math.sin(dLat / 2)
  const s2 = Math.sin(dLon / 2)
  const aa = s1 * s1 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * s2 * s2
  const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1 - aa))
  return R * c
}

function travelMinutes(a, b) {
  const km = distanceKm(a, b)
  return (km / AVG_SPEED_KMH) * 60
}

function coordKey(pos) {
  return `${Number(pos?.[0] || 0).toFixed(5)},${Number(pos?.[1] || 0).toFixed(5)}`
}

async function googleDistanceMinutes(apiKey, from, to) {
  const o = `${from[0]},${from[1]}`
  const d = `${to[0]},${to[1]}`
  const url = `https://maps.googleapis.com/maps/api/distancematrix/json?units=metric&origins=${encodeURIComponent(o)}&destinations=${encodeURIComponent(d)}&departure_time=now&traffic_model=best_guess&mode=driving&key=${encodeURIComponent(apiKey)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error('Distance Matrix request failed')
  const data = await res.json()
  const el = data?.rows?.[0]?.elements?.[0]
  if (!el || el.status !== 'OK') throw new Error('Distance Matrix no route')
  const sec = Number(el?.duration_in_traffic?.value || el?.duration?.value || 0)
  if (!Number.isFinite(sec) || sec <= 0) throw new Error('Distance Matrix invalid duration')
  return sec / 60
}

function mapsDestination(delivery) {
  const lat = Number(delivery?.lat)
  const lon = Number(delivery?.lon)
  if (Number.isFinite(lat) && Number.isFinite(lon)) return `${lat},${lon}`
  return String(delivery?.address || '')
}

function openInMaps(delivery) {
  const destination = mapsDestination(delivery)
  if (!destination) return
  const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`
  window.open(url, '_blank', 'noopener,noreferrer')
}

function openRouteInMaps(deliveries) {
  if (!Array.isArray(deliveries) || deliveries.length === 0) return
  const points = deliveries.map((d) => mapsDestination(d)).filter(Boolean)
  if (points.length === 0) return
  if (points.length === 1) {
    openInMaps(deliveries[0])
    return
  }
  const origin = points[0]
  const destination = points[points.length - 1]
  const waypoints = points.slice(1, -1).map((x) => encodeURIComponent(x)).join('|')
  const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&waypoints=${waypoints}&travelmode=driving`
  window.open(url, '_blank', 'noopener,noreferrer')
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsDataURL(file)
  })
}

function defaultDrivers() {
  return Array.from({ length: 5 }).map((_, i) => ({
    id: `drv_${i + 1}`,
    name: `Driver ${i + 1}`,
    capacity: 5,
    startAddress: ''
  }))
}

async function printLabelPdf(data) {
  try {
    const mod = await import('jspdf')
    const jsPDF = mod.jsPDF || mod.default?.jsPDF
    if (!jsPDF) throw new Error('jsPDF unavailable')

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [100, 150] })
    doc.setDrawColor(40)
    doc.rect(4, 4, 92, 142)

    doc.setFontSize(12)
    doc.text(`Carrier: ${data.carrier || '-'}`, 8, 12)
    doc.setFontSize(11)
    doc.text('Sender', 8, 20)
    doc.setFontSize(10)
    doc.text(String(data.sender || '-'), 8, 26, { maxWidth: 84 })

    doc.setFontSize(11)
    doc.text('Recipient', 8, 42)
    doc.setFontSize(12)
    doc.text(String(data.recipient || '-'), 8, 49, { maxWidth: 84 })

    doc.setFontSize(10)
    doc.text(`Weight: ${data.weight || '-'} kg`, 8, 68)
    doc.text(`Cargo: ${data.cargoType || '-'}`, 8, 74)
    doc.text(`Date: ${todayYmd()}`, 8, 80)

    doc.setFontSize(18)
    doc.text('SHIPMENT LABEL', 8, 96)
    doc.setFontSize(9)
    doc.text('Visual label format 10x15 cm (DSV/Schenker style)', 8, 105)

    doc.setFillColor(245, 245, 245)
    doc.rect(8, 118, 80, 20, 'F')
    doc.setTextColor(90)
    doc.text('Tracking placeholder', 12, 130)

    doc.save(`label_${Date.now()}.pdf`)
  } catch (_e) {
    const html = `
      <html><body style="font-family:Arial;padding:20px;">
        <div style="width:10cm;height:15cm;border:1px solid #333;padding:10px;">
          <h3 style="margin:0 0 8px 0;">${data.carrier || 'Carrier'}</h3>
          <div><strong>Sender:</strong> ${data.sender || '-'}</div>
          <div style="margin-top:8px;"><strong>Recipient:</strong> ${data.recipient || '-'}</div>
          <div style="margin-top:8px;"><strong>Weight:</strong> ${data.weight || '-'} kg</div>
          <div><strong>Cargo:</strong> ${data.cargoType || '-'}</div>
        </div>
      </body></html>
    `
    const w = window.open('', '_blank', 'width=700,height=900')
    if (!w) return
    w.document.write(html)
    w.document.close()
    w.focus()
    w.print()
  }
}

function parseCsvText(text, defaultDate) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return []

  const sep = lines[0].includes(';') ? ';' : ','
  const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase())
  const rows = []

  for (let i = 1; i < lines.length; i += 1) {
    const cells = lines[i].split(sep).map((c) => c.trim())
    const obj = {}
    headers.forEach((h, idx) => {
      obj[h] = cells[idx] || ''
    })

    rows.push({
      id: buildId('ship'),
      date: obj.date || defaultDate,
      clientName: obj.client || obj.clientname || obj.customer || '',
      recipient: obj.recipient || obj.receiver || '',
      address: obj.address || '',
      driver: obj.driver || '',
      weight: obj.weight || '',
      cargoType: obj.cargotype || obj.cargo || obj.type || '',
      loadUnits: Number(obj.load || obj.pallets || obj.units || 1) || 1,
      windowStart: obj.windowstart || obj.from || '',
      windowEnd: obj.windowend || obj.to || '',
      status: 'pending',
      routeOrder: 9999,
      eta: '',
      lat: null,
      lon: null,
      trackingToken: buildToken(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    })
  }

  return rows.filter((r) => r.address)
}

function buildLiveLink(token, companyId) {
  const base = `${window.location.origin}${window.location.pathname}`
  return `${base}?trackToken=${encodeURIComponent(token)}&trackCompany=${encodeURIComponent(companyId)}`
}

function driverColor(name = '') {
  const colors = ['#2563eb', '#16a34a', '#dc2626', '#f59e0b', '#7c3aed', '#db2777']
  const txt = String(name || '')
  let sum = 0
  for (let i = 0; i < txt.length; i += 1) sum += txt.charCodeAt(i)
  return colors[sum % colors.length]
}

export default function OptimoSimpleApp({ readOnly = false }) {
  const [labelForm, setLabelForm] = useState({ sender: '', recipient: '', weight: '', cargoType: '', carrier: 'DSV' })
  const [deliveryForm, setDeliveryForm] = useState({
    date: todayYmd(),
    clientName: '',
    recipient: '',
    address: '',
    driver: '',
    weight: '',
    cargoType: '',
    loadUnits: 1,
    windowStart: '',
    windowEnd: ''
  })
  const [depotAddress, setDepotAddress] = useState('')
  const [planDate, setPlanDate] = useState(todayYmd())
  const [historyQuery, setHistoryQuery] = useState('')
  const [historyDate, setHistoryDate] = useState('')
  const [optimizing, setOptimizing] = useState(false)
  const [driverDate, setDriverDate] = useState(todayYmd())
  const [importText, setImportText] = useState('')
  const [routingSettings, setRoutingSettings] = useState(() => {
    const raw = readScopedJson(KEY_ROUTING_SETTINGS, {
      useGoogleMatrix: false,
      googleApiKey: String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '')
    })
    return {
      useGoogleMatrix: Boolean(raw?.useGoogleMatrix),
      googleApiKey: String(raw?.googleApiKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '')
    }
  })

  const companyId = getActiveCompanyId()

  const [deliveries, setDeliveries] = useState(() => {
    const list = readScopedJson(KEY_DELIVERIES, [])
    return Array.isArray(list) ? list : []
  })
  const [driversConfig, setDriversConfig] = useState(() => {
    const list = readScopedJson(KEY_DRIVERS, defaultDrivers())
    return Array.isArray(list) ? list : defaultDrivers()
  })
  const [driverLocations, setDriverLocations] = useState(() => {
    const map = readScopedJson(KEY_DRIVER_LOCATIONS, {})
    return map && typeof map === 'object' ? map : {}
  })

  useEffect(() => { writeScopedJson(KEY_DELIVERIES, deliveries) }, [deliveries])
  useEffect(() => { writeScopedJson(KEY_DRIVERS, driversConfig) }, [driversConfig])
  useEffect(() => { writeScopedJson(KEY_DRIVER_LOCATIONS, driverLocations) }, [driverLocations])
  useEffect(() => { writeScopedJson(KEY_ROUTING_SETTINGS, routingSettings) }, [routingSettings])

  const drivers = useMemo(() => driversConfig.map((d) => d.name).filter(Boolean), [driversConfig])
  const [selectedDriver, setSelectedDriver] = useState('')

  useEffect(() => {
    if (!selectedDriver && drivers[0]) setSelectedDriver(drivers[0])
    if (selectedDriver && !drivers.includes(selectedDriver)) setSelectedDriver(drivers[0] || '')
  }, [drivers, selectedDriver])

  const dayDeliveries = useMemo(() => deliveries
    .filter((d) => String(d.date || '') === String(planDate || ''))
    .sort((a, b) => {
      const ad = String(a.driver || '')
      const bd = String(b.driver || '')
      if (ad !== bd) return ad.localeCompare(bd)
      return Number(a.routeOrder || 9999) - Number(b.routeOrder || 9999)
    }), [deliveries, planDate])

  const dayMapStops = useMemo(() => {
    return dayDeliveries.filter((d) => Number.isFinite(Number(d.lat)) && Number.isFinite(Number(d.lon)))
  }, [dayDeliveries])

  const mapCenter = useMemo(() => {
    if (dayMapStops[0]) return [Number(dayMapStops[0].lat), Number(dayMapStops[0].lon)]
    return [59.3293, 18.0686]
  }, [dayMapStops])

  const dayPolylines = useMemo(() => {
    const groups = new Map()
    dayMapStops.forEach((d) => {
      const key = String(d.driver || 'Unassigned')
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(d)
    })
    return Array.from(groups.entries()).map(([driver, list]) => {
      const sorted = [...list].sort((a, b) => Number(a.routeOrder || 9999) - Number(b.routeOrder || 9999))
      return {
        driver,
        color: driverColor(driver),
        points: sorted.map((x) => [Number(x.lat), Number(x.lon)])
      }
    }).filter((x) => x.points.length > 1)
  }, [dayMapStops])

  const driverDeliveries = useMemo(() => deliveries
    .filter((d) => String(d.driver || '') === String(selectedDriver || ''))
    .filter((d) => String(d.date || '') === String(driverDate || ''))
    .sort((a, b) => Number(a.routeOrder || 9999) - Number(b.routeOrder || 9999)), [deliveries, selectedDriver, driverDate])

  const archiveRows = useMemo(() => {
    const q = String(historyQuery || '').trim().toLowerCase()
    return [...deliveries]
      .filter((d) => (historyDate ? String(d.date || '') === historyDate : true))
      .filter((d) => {
        if (!q) return true
        const hay = [d.clientName, d.recipient, d.address, d.driver].map((x) => String(x || '').toLowerCase()).join(' ')
        return hay.includes(q)
      })
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  }, [deliveries, historyQuery, historyDate])

  function updateDelivery(id, patch) {
    setDeliveries((prev) => prev.map((d) => d.id === id ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d))
  }

  function updateDriverConfig(index, patch) {
    if (readOnly) return
    setDriversConfig((prev) => prev.map((d, i) => i === index ? { ...d, ...patch } : d))
  }

  async function addDelivery() {
    if (readOnly) return
    if (!deliveryForm.address.trim()) {
      alert('Address is required.')
      return
    }

    let lat = null
    let lon = null
    try {
      const geo = await geocodeAddress(deliveryForm.address.trim())
      if (geo) {
        lat = Number(geo.lat)
        lon = Number(geo.lon)
      }
    } catch (_e) {}

    const item = {
      id: buildId('ship'),
      date: deliveryForm.date || todayYmd(),
      clientName: deliveryForm.clientName.trim(),
      recipient: deliveryForm.recipient.trim(),
      address: deliveryForm.address.trim(),
      driver: deliveryForm.driver.trim(),
      weight: deliveryForm.weight.trim(),
      cargoType: deliveryForm.cargoType.trim(),
      loadUnits: Number(deliveryForm.loadUnits || 1) || 1,
      windowStart: deliveryForm.windowStart,
      windowEnd: deliveryForm.windowEnd,
      status: 'pending',
      routeOrder: 9999,
      eta: '',
      lat,
      lon,
      proofPhoto: '',
      trackingToken: buildToken(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }

    setDeliveries((prev) => [...prev, item])
    setDeliveryForm((prev) => ({ ...prev, clientName: '', recipient: '', address: '', weight: '', cargoType: '' }))
  }

  function importOrders() {
    if (readOnly) return
    const rows = parseCsvText(importText, planDate)
    if (rows.length === 0) {
      alert('No valid rows found in import.')
      return
    }
    setDeliveries((prev) => [...prev, ...rows])
    setImportText('')
  }

  async function geocodeIfNeeded(rows) {
    const out = []
    for (const row of rows) {
      if (Number.isFinite(Number(row.lat)) && Number.isFinite(Number(row.lon))) {
        out.push(row)
        continue
      }
      try {
        const g = await geocodeAddress(String(row.address || ''))
        if (g) out.push({ ...row, lat: Number(g.lat), lon: Number(g.lon) })
        else out.push(row)
      } catch (_e) {
        out.push(row)
      }
    }
    return out
  }

  async function optimizeDay() {
    if (readOnly) return
    const dayRowsRaw = deliveries.filter((d) => d.date === planDate)
    if (dayRowsRaw.length === 0) {
      alert('No deliveries for selected date.')
      return
    }

    const activeDrivers = driversConfig.filter((d) => String(d.name || '').trim())
    if (activeDrivers.length === 0) {
      alert('Add at least one driver in dispatcher settings.')
      return
    }

    setOptimizing(true)
    try {
      let depotPos = null
      if (depotAddress.trim()) {
        const g = await geocodeAddress(depotAddress.trim())
        if (g) depotPos = [Number(g.lat), Number(g.lon)]
      }

      const dayRows = await geocodeIfNeeded(dayRowsRaw)
      const driversState = []
      const travelCache = new Map()

      async function estimateTravelMins(from, to) {
        if (!from || !to) return 0
        const k = `${coordKey(from)}->${coordKey(to)}`
        if (travelCache.has(k)) return travelCache.get(k)

        let mins = travelMinutes(from, to)
        const key = String(routingSettings.googleApiKey || '').trim()
        if (routingSettings.useGoogleMatrix && key) {
          try {
            mins = await googleDistanceMinutes(key, from, to)
          } catch (_e) {
            mins = travelMinutes(from, to)
          }
        }
        travelCache.set(k, mins)
        return mins
      }

      for (const d of activeDrivers) {
        let startPos = depotPos
        if (d.startAddress?.trim()) {
          try {
            const g = await geocodeAddress(d.startAddress.trim())
            if (g) startPos = [Number(g.lat), Number(g.lon)]
          } catch (_e) {}
        }
        driversState.push({
          name: d.name,
          capacity: Number(d.capacity || 0),
          used: 0,
          route: [],
          pos: startPos,
          currentMins: 8 * 60
        })
      }

      const sorted = [...dayRows].sort((a, b) => {
        const aw = clockToMinutes(a.windowStart, 9999)
        const bw = clockToMinutes(b.windowStart, 9999)
        if (aw !== bw) return aw - bw
        return String(a.address || '').localeCompare(String(b.address || ''))
      })

      const unassigned = []
      for (const order of sorted) {
        const load = Math.max(1, Number(order.loadUnits || 1) || 1)
        const orderPos = Number.isFinite(Number(order.lat)) && Number.isFinite(Number(order.lon))
          ? [Number(order.lat), Number(order.lon)]
          : null

        let best = null
        for (const drv of driversState) {
          if (drv.capacity > 0 && (drv.used + load) > drv.capacity) continue

          const from = drv.pos || orderPos
          const travel = from && orderPos ? await estimateTravelMins(from, orderPos) : 0
          const arrivalRaw = drv.currentMins + travel
          const wStart = clockToMinutes(order.windowStart, null)
          const wEnd = clockToMinutes(order.windowEnd, null)
          const arrival = wStart !== null ? Math.max(arrivalRaw, wStart) : arrivalRaw
          const lateness = wEnd !== null && arrival > wEnd ? (arrival - wEnd) : 0
          const score = travel + (lateness * 9) + ((drv.used / Math.max(1, drv.capacity || 1)) * 3)

          if (!best || score < best.score) {
            best = { drv, arrival, score, travel, lateness }
          }
        }

        if (!best) {
          unassigned.push(order.id)
          continue
        }

        best.drv.route.push({
          id: order.id,
          eta: minutesToClock(best.arrival)
        })
        best.drv.used += load
        best.drv.currentMins = best.arrival + STOP_SERVICE_MIN
        if (orderPos) best.drv.pos = orderPos
      }

      const routeMap = new Map()
      for (const drv of driversState) {
        drv.route.forEach((r, i) => {
          routeMap.set(r.id, {
            driver: drv.name,
            routeOrder: i + 1,
            eta: r.eta
          })
        })
      }

      setDeliveries((prev) => prev.map((d) => {
        if (d.date !== planDate) return d
        const found = dayRows.find((x) => x.id === d.id) || d
        const assigned = routeMap.get(d.id)
        if (!assigned) {
          return {
            ...d,
            lat: Number.isFinite(Number(found.lat)) ? Number(found.lat) : d.lat,
            lon: Number.isFinite(Number(found.lon)) ? Number(found.lon) : d.lon,
            driver: '',
            routeOrder: 9999,
            eta: '',
            scheduleIssue: 'unassigned-capacity',
            updatedAt: new Date().toISOString()
          }
        }
        return {
          ...d,
          lat: Number.isFinite(Number(found.lat)) ? Number(found.lat) : d.lat,
          lon: Number.isFinite(Number(found.lon)) ? Number(found.lon) : d.lon,
          driver: assigned.driver,
          routeOrder: assigned.routeOrder,
          eta: assigned.eta,
          scheduleIssue: '',
          updatedAt: new Date().toISOString()
        }
      }))

      if (unassigned.length > 0) {
        alert(`${unassigned.length} deliveries could not be assigned due to capacity limits.`)
      }
    } catch (e) {
      alert(e?.message || 'Optimization failed')
    } finally {
      setOptimizing(false)
    }
  }

  async function attachProof(deliveryId, file) {
    if (!file) return
    try {
      const dataUrl = await fileToDataUrl(file)
      updateDelivery(deliveryId, { proofPhoto: dataUrl, proofAt: new Date().toISOString() })
    } catch (_e) {
      alert('Failed to read image')
    }
  }

  async function updateDriverGps() {
    if (!selectedDriver) return
    if (!navigator.geolocation) {
      alert('Geolocation not supported on this device.')
      return
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDriverLocations((prev) => ({
          ...prev,
          [selectedDriver]: {
            lat: Number(pos.coords.latitude),
            lon: Number(pos.coords.longitude),
            at: new Date().toISOString()
          }
        }))
      },
      () => alert('Unable to get current location.'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 3000 }
    )
  }

  async function copyLiveLink(delivery) {
    const token = delivery.trackingToken || buildToken()
    if (!delivery.trackingToken) updateDelivery(delivery.id, { trackingToken: token })
    const link = buildLiveLink(token, companyId)
    try {
      await navigator.clipboard.writeText(link)
      alert('Live link copied.')
    } catch (_e) {
      window.prompt('Copy live link:', link)
    }
  }

  function markCheckIn(delivery) {
    updateDelivery(delivery.id, {
      status: 'enroute',
      checkInAt: new Date().toISOString()
    })
  }

  function markCheckOut(delivery) {
    updateDelivery(delivery.id, {
      status: 'delivered',
      checkOutAt: new Date().toISOString()
    })
  }

  return (
    <section className="optimo-simple optimo-vertical">
      <h2>OptimoRoute Workspace</h2>

      <article className="optimo-card">
        <div className="optimo-map-head">
          <strong>Optimization Map</strong>
          <span>{dayMapStops.length} mapped stops</span>
        </div>
        <div className="optimo-map-canvas optimo-map-canvas-lg">
          <MapContainer center={mapCenter} zoom={11} style={{ height: '100%', width: '100%' }}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
            {dayPolylines.map((pl) => (
              <Polyline key={`line-${pl.driver}`} positions={pl.points} pathOptions={{ color: pl.color, weight: 4 }} />
            ))}
            {dayMapStops.map((d) => (
              <CircleMarker
                key={d.id}
                center={[Number(d.lat), Number(d.lon)]}
                radius={8}
                pathOptions={{ color: driverColor(d.driver), fillColor: driverColor(d.driver), fillOpacity: 0.9 }}
              >
                <Tooltip direction="right" offset={[8, 0]}>
                  <div style={{ minWidth: 180 }}>
                    <div style={{ fontWeight: 700 }}>#{Number(d.routeOrder || 9999) < 9999 ? d.routeOrder : '-'} {d.clientName || d.recipient || 'Delivery'}</div>
                    <div style={{ fontSize: 12 }}>{d.address || '-'}</div>
                    <div style={{ fontSize: 12 }}>Driver: {d.driver || 'Unassigned'} | ETA: {d.eta || '-'}</div>
                  </div>
                </Tooltip>
              </CircleMarker>
            ))}
          </MapContainer>
        </div>
        <div className="optimo-inline-row optimo-actions-compact">
          <input type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} />
          <input placeholder="Depot / Start address" value={depotAddress} onChange={(e) => setDepotAddress(e.target.value)} />
          <button className="primary" disabled={readOnly || optimizing} onClick={optimizeDay}>{optimizing ? 'Scheduling...' : 'Auto-Schedule'}</button>
          <button className="secondary" onClick={() => openRouteInMaps(dayDeliveries)}>Open Day Route</button>
        </div>
      </article>

      <article className="optimo-card">
        <h3>Planning Panel</h3>
        <div className="optimo-form-grid optimo-form-grid-3">
          <input type="date" value={deliveryForm.date} onChange={(e) => setDeliveryForm((p) => ({ ...p, date: e.target.value }))} />
          <input placeholder="Client Name" value={deliveryForm.clientName} onChange={(e) => setDeliveryForm((p) => ({ ...p, clientName: e.target.value }))} />
          <input placeholder="Recipient" value={deliveryForm.recipient} onChange={(e) => setDeliveryForm((p) => ({ ...p, recipient: e.target.value }))} />
          <input placeholder="Address" value={deliveryForm.address} onChange={(e) => setDeliveryForm((p) => ({ ...p, address: e.target.value }))} />
          <input placeholder="Weight" value={deliveryForm.weight} onChange={(e) => setDeliveryForm((p) => ({ ...p, weight: e.target.value }))} />
          <input placeholder="Cargo Type" value={deliveryForm.cargoType} onChange={(e) => setDeliveryForm((p) => ({ ...p, cargoType: e.target.value }))} />
          <input type="number" min="1" placeholder="Load units (paleta)" value={deliveryForm.loadUnits} onChange={(e) => setDeliveryForm((p) => ({ ...p, loadUnits: Number(e.target.value || 1) }))} />
          <input type="time" placeholder="Window start" value={deliveryForm.windowStart} onChange={(e) => setDeliveryForm((p) => ({ ...p, windowStart: e.target.value }))} />
          <input type="time" placeholder="Window end" value={deliveryForm.windowEnd} onChange={(e) => setDeliveryForm((p) => ({ ...p, windowEnd: e.target.value }))} />
          <button className="primary" disabled={readOnly} onClick={addDelivery}>Add Delivery</button>
        </div>

        <div className="optimo-inline-row optimo-actions-compact">
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <input
              type="checkbox"
              checked={routingSettings.useGoogleMatrix}
              onChange={(e) => setRoutingSettings((p) => ({ ...p, useGoogleMatrix: e.target.checked }))}
            />
            Google ETA
          </label>
          <input
            placeholder="Google API Key (optional)"
            value={routingSettings.googleApiKey}
            onChange={(e) => setRoutingSettings((p) => ({ ...p, googleApiKey: e.target.value }))}
          />
        </div>

        <div className="optimo-import-box">
          <div className="optimo-import-title">Import Orders (CSV)</div>
          <textarea
            placeholder="date,clientName,recipient,address,windowStart,windowEnd,load,driver"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          <button className="secondary" disabled={readOnly} onClick={importOrders}>Import</button>
        </div>

        <div className="optimo-table-wrap">
          <table className="optimo-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Driver</th>
                <th>#</th>
                <th>ETA</th>
                <th>Window</th>
                <th>Load</th>
                <th>Client</th>
                <th>Address</th>
                <th>Status</th>
                <th>Map</th>
              </tr>
            </thead>
            <tbody>
              {dayDeliveries.map((d) => (
                <tr key={d.id}>
                  <td>{d.date || '-'}</td>
                  <td>{d.driver || (d.scheduleIssue ? 'UNASSIGNED' : '-')}</td>
                  <td>{Number(d.routeOrder || 9999) < 9999 ? d.routeOrder : '-'}</td>
                  <td>{d.eta || '-'}</td>
                  <td>{d.windowStart || '-'} {d.windowEnd ? `- ${d.windowEnd}` : ''}</td>
                  <td>{d.loadUnits || 1}</td>
                  <td>{d.clientName || d.recipient || '-'}</td>
                  <td>{d.address || '-'}</td>
                  <td>
                    <select value={d.status || 'pending'} onChange={(e) => updateDelivery(d.id, { status: e.target.value })}>
                      <option value="pending">Ne pritje</option>
                      <option value="enroute">Ne rruge</option>
                      <option value="delivered">U dorezua</option>
                    </select>
                  </td>
                  <td><button className="secondary" onClick={() => openInMaps(d)}>Maps</button></td>
                </tr>
              ))}
              {dayDeliveries.length === 0 && (<tr><td colSpan={10}>No deliveries for this date.</td></tr>)}
            </tbody>
          </table>
        </div>
      </article>

      <article className="optimo-card">
        <h3>Driver App</h3>
        <div className="optimo-inline-row optimo-actions-compact">
          <select value={selectedDriver} onChange={(e) => setSelectedDriver(e.target.value)}>
            <option value="">Select driver</option>
            {drivers.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <input type="date" value={driverDate} onChange={(e) => setDriverDate(e.target.value)} />
          <button className="secondary" onClick={() => openRouteInMaps(driverDeliveries)}>Open Route</button>
          <button className="secondary" onClick={updateDriverGps}>Update GPS</button>
        </div>

        <div className="optimo-driver-list">
          {driverDeliveries.map((d) => (
            <div key={d.id} className="optimo-driver-item">
              <div className="optimo-driver-head">
                <strong>{Number(d.routeOrder || 9999) < 9999 ? `${d.routeOrder}. ` : ''}{d.clientName || d.recipient || 'Delivery'}</strong>
                <span>ETA {d.eta || '-'}</span>
              </div>
              <div>{d.address || '-'}</div>
              <div className="optimo-inline-row">
                <button className="primary" onClick={() => openInMaps(d)}>Hap ne Maps</button>
                <button className="secondary" onClick={() => markCheckIn(d)}>Fillova dorezimin</button>
                <button className="secondary" onClick={() => markCheckOut(d)}>E mbarova</button>
                <button className="secondary" onClick={() => copyLiveLink(d)}>Copy Live Link</button>
                <label className="field-mobile-file-btn" style={{ marginTop: 0 }}>
                  Bej Foto
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (f) await attachProof(d.id, f)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
              {d.checkInAt && <div>Check-in: {new Date(d.checkInAt).toLocaleString()}</div>}
              {d.checkOutAt && <div>Check-out: {new Date(d.checkOutAt).toLocaleString()}</div>}
              {d.proofPhoto && <img src={d.proofPhoto} alt="Proof" className="optimo-proof" />}
            </div>
          ))}
          {driverDeliveries.length === 0 && <div>No deliveries for this driver/date.</div>}
        </div>
      </article>

      <article className="optimo-card">
        <h3>Archive (History)</h3>
        <div className="optimo-inline-row">
          <input placeholder="Search by client, recipient, driver" value={historyQuery} onChange={(e) => setHistoryQuery(e.target.value)} />
          <input type="date" value={historyDate} onChange={(e) => setHistoryDate(e.target.value)} />
          <button className="secondary" onClick={() => { setHistoryQuery(''); setHistoryDate('') }}>Clear</button>
        </div>

        <div className="optimo-table-wrap">
          <table className="optimo-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Client</th>
                <th>Recipient</th>
                <th>Driver</th>
                <th>Status</th>
                <th>Proof</th>
              </tr>
            </thead>
            <tbody>
              {archiveRows.map((r) => (
                <tr key={r.id}>
                  <td>{r.date || '-'}</td>
                  <td>{r.clientName || '-'}</td>
                  <td>{r.recipient || '-'}</td>
                  <td>{r.driver || '-'}</td>
                  <td>{r.status || 'pending'}</td>
                  <td>{r.proofPhoto ? 'Yes' : 'No'}</td>
                </tr>
              ))}
              {archiveRows.length === 0 && <tr><td colSpan={6}>No rows found.</td></tr>}
            </tbody>
          </table>
        </div>
      </article>

      <article className="optimo-card">
        <h3>Label Generator (10x15 cm)</h3>
        <div className="optimo-form-grid">
          <input placeholder="Sender" value={labelForm.sender} onChange={(e) => setLabelForm((p) => ({ ...p, sender: e.target.value }))} />
          <input placeholder="Recipient" value={labelForm.recipient} onChange={(e) => setLabelForm((p) => ({ ...p, recipient: e.target.value }))} />
          <input placeholder="Weight (kg)" value={labelForm.weight} onChange={(e) => setLabelForm((p) => ({ ...p, weight: e.target.value }))} />
          <input placeholder="Cargo Type" value={labelForm.cargoType} onChange={(e) => setLabelForm((p) => ({ ...p, cargoType: e.target.value }))} />
          <select value={labelForm.carrier} onChange={(e) => setLabelForm((p) => ({ ...p, carrier: e.target.value }))}>
            <option value="DSV">DSV</option>
            <option value="Schenker">Schenker</option>
          </select>
          <button className="primary" onClick={() => printLabelPdf(labelForm)}>Print</button>
        </div>
      </article>
    </section>
  )
}
