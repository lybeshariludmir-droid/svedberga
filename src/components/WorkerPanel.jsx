import React, { useEffect, useRef, useState } from 'react'
import jsPDF from 'jspdf'
import { saveOrderReportPdf, getOrderReportByKey } from '../utils/pdfStore'
import { readScopedJson } from '../utils/tenantStorage'
import { readBranding } from '../utils/branding'

function Signature({ onChange, initialValue }){
  const canvasRef = useRef()

  useEffect(()=>{
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0,0,canvas.width,canvas.height)

    if(initialValue){
      const img = new Image()
      img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      img.src = initialValue
    }

    let drawing = false
    function pointFromMouse(e){ return { x: e.offsetX, y: e.offsetY } }
    function pointFromTouch(e){
      const rect = canvas.getBoundingClientRect()
      const t = e.touches[0]
      return { x: t.clientX - rect.left, y: t.clientY - rect.top }
    }

    function start(p){ drawing = true; ctx.beginPath(); ctx.moveTo(p.x, p.y) }
    function move(p){ if(!drawing) return; ctx.lineTo(p.x, p.y); ctx.stroke() }
    function end(){
      if(!drawing) return
      drawing = false
      onChange(canvas.toDataURL('image/png'))
    }

    function md(e){ start(pointFromMouse(e)) }
    function mm(e){ move(pointFromMouse(e)) }
    function mu(){ end() }
    function ts(e){ e.preventDefault(); start(pointFromTouch(e)) }
    function tm(e){ e.preventDefault(); move(pointFromTouch(e)) }
    function te(e){ e.preventDefault(); end() }

    canvas.addEventListener('mousedown', md)
    canvas.addEventListener('mousemove', mm)
    canvas.addEventListener('mouseup', mu)
    canvas.addEventListener('mouseleave', mu)
    canvas.addEventListener('touchstart', ts, { passive: false })
    canvas.addEventListener('touchmove', tm, { passive: false })
    canvas.addEventListener('touchend', te, { passive: false })

    return ()=>{
      canvas.removeEventListener('mousedown', md)
      canvas.removeEventListener('mousemove', mm)
      canvas.removeEventListener('mouseup', mu)
      canvas.removeEventListener('mouseleave', mu)
      canvas.removeEventListener('touchstart', ts)
      canvas.removeEventListener('touchmove', tm)
      canvas.removeEventListener('touchend', te)
    }
  }, [onChange, initialValue])

  return <canvas ref={canvasRef} width={600} height={180} style={{width:'100%',border:'1px dashed #ccc',touchAction:'none'}} />
}

function readAsDataUrl(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function imageType(dataUrl){
  return String(dataUrl || '').startsWith('data:image/png') ? 'PNG' : 'JPEG'
}

function renderChecklistTwoColumns(doc, checklist, startY){
  const pageWidth = doc.internal.pageSize.getWidth()
  const leftX = 40
  const gap = 14
  const colWidth = (pageWidth - leftX*2 - gap)
  const singleCol = colWidth / 2
  const rightX = leftX + singleCol + gap
  const rowHeight = 12
  const maxRows = 16

  doc.setFontSize(9)
  doc.text('Checklist:', leftX, startY)
  let y = startY + 12

  const maxItems = maxRows * 2
  const visible = checklist.slice(0, maxItems)
  for(let i=0; i<visible.length; i++){
    const item = visible[i]
    const row = i % maxRows
    const isRight = i >= maxRows
    const x = isRight ? rightX : leftX
    const yy = y + row * rowHeight
    const prefix = item.ok ? '[x] ' : '[ ] '
    const text = `${prefix}${item.text}`
    const clipped = text.length > 38 ? text.slice(0, 37) + '…' : text
    doc.text(clipped, x, yy)
  }

  if(checklist.length > maxItems){
    doc.text(`... +${checklist.length - maxItems} more`, rightX, y + (maxRows-1)*rowHeight)
  }

  return y + maxRows * rowHeight + 4
}

export default function WorkerPanel({ order, onClose, onSave, currentUser }){
  const [checklist, setChecklist] = useState(() => {
    if(order.checklist && Array.isArray(order.checklist) && order.checklist.length > 0) return order.checklist
    try{
      const parsed = readScopedJson('sved_checklist_template', [])
      if(parsed) {
        if(Array.isArray(parsed)) {
          return parsed.map((t, i) => {
            if(t && typeof t === 'object') {
              return {
                id: t.id || ('tpl' + i),
                text: String(t.text || t.label || `Item ${i + 1}`),
                color: t.color || '',
                icon: t.icon || '',
                ok: false
              }
            }
            return { id: 'tpl' + i, text: String(t), ok: false }
          })
        }
      }
    }catch(e){}
    return [ {id:'c1', text:'Ujitja', ok:false}, {id:'c2', text:'Pastrimi', ok:false}, {id:'c3', text:'Kontroll', ok:false} ]
  })
  const [beforePhoto, setBeforePhoto] = useState(order.beforePhoto || null)
  const [afterPhotos, setAfterPhotos] = useState(order.afterPhotos || [])
  const [clientApproved, setClientApproved] = useState(!!order.clientApproved)
  const [personalNumber, setPersonalNumber] = useState(order.personalNumber || '')
  const [signature, setSignature] = useState(order.signature || order.clientSignature || null)
  const [location, setLocation] = useState(order.location || null)
  const [geoMeta, setGeoMeta] = useState(order.geoMeta || null)
  const [saving, setSaving] = useState(false)
  const [reportDataUrl, setReportDataUrl] = useState(order.reportPdfDataUrl || null)
  const [reportBlob, setReportBlob] = useState(null)
  const [reportName, setReportName] = useState(order.reportPdfName || '')
  const [reportOnlyMode, setReportOnlyMode] = useState(false)

  useEffect(() => {
    let active = true
    async function loadPersisted(){
      if(!order.reportPdfKey) return
      try{
        const stored = await getOrderReportByKey(order.reportPdfKey)
        if(!active || !stored?.blob) return
        setReportBlob(stored.blob)
        setReportName(stored.fileName || order.reportPdfName || 'report.pdf')
        const blobUrl = URL.createObjectURL(stored.blob)
        setReportDataUrl(blobUrl)
      }catch(_e){}
    }
    loadPersisted()
    return () => { active = false }
  }, [order.reportPdfKey, order.reportPdfName])

  function toggle(id){ setChecklist(prev => prev.map(c => c.id===id ? {...c, ok: !c.ok} : c)) }

  async function onBeforePhoto(e){
    const f = e.target.files && e.target.files[0]
    if(!f) return
    const data = await readAsDataUrl(f)
    setBeforePhoto(data)
  }

  async function onAfterPhotos(e){
    const files = Array.from(e.target.files || [])
    if(files.length === 0) return
    const loaded = await Promise.all(files.map(readAsDataUrl))
    setAfterPhotos(prev => [...prev, ...loaded])
  }

  function removeAfterPhoto(index){
    setAfterPhotos(prev => prev.filter((_, i) => i !== index))
  }

  function captureGeo(silent = false){
    return new Promise(resolve => {
      if(!navigator.geolocation){
        if(!silent) alert('Geolocation not available')
        resolve(null)
        return
      }

      navigator.geolocation.getCurrentPosition(pos=>{
        const loc = { lat: pos.coords.latitude, lon: pos.coords.longitude }
        const meta = {
          capturedAtIso: new Date().toISOString(),
          capturedAtLocal: new Date().toLocaleString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '-',
          locale: navigator.language || '-',
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          altitude: Number.isFinite(pos.coords.altitude) ? Number(pos.coords.altitude).toFixed(1) : null,
          speed: Number.isFinite(pos.coords.speed) ? Number(pos.coords.speed).toFixed(2) : null,
          heading: Number.isFinite(pos.coords.heading) ? Number(pos.coords.heading).toFixed(1) : null,
          userAgent: navigator.userAgent || '-'
        }
        setLocation(loc)
        setGeoMeta(meta)
        if(!silent) alert('Location captured')
        resolve({ loc, meta })
      }, err=> {
        if(!silent) alert('Location error: '+err.message)
        resolve(null)
      }, { enableHighAccuracy: true, maximumAge: 20000, timeout: 10000 })
    })
  }

  useEffect(() => {
    captureGeo(true)
  }, [])

  function validateFinish(){
    if(!beforePhoto){
      alert('Foto Para është e detyrueshme (1 foto)')
      return false
    }
    if(afterPhotos.length < 2){
      alert('Duhet minimum 2 foto Pas (aktualisht: ' + afterPhotos.length + ')')
      return false
    }
    if(clientApproved && !personalNumber.trim()){
      alert('Vendosni Personal Number kur klikohet Godkänd')
      return false
    }
    if(clientApproved && !signature){
      alert('Firma e klientit kërkohet kur klikohet Godkänd')
      return false
    }
    return true
  }

  async function buildReport(updatedOrder){
    const branding = readBranding()
    const doc = new jsPDF({ unit: 'pt', format: 'a4' })
    const pageWidth = doc.internal.pageSize.getWidth()
    const pageHeight = doc.internal.pageSize.getHeight()
    const margin = 40
    const contentWidth = pageWidth - margin*2

    doc.setFontSize(14)
    doc.text(branding.invoiceHeader || 'Service Report', margin, 34)
    doc.setFontSize(9)
    doc.text(`Generated: ${new Date().toLocaleString()}`, margin, 48)

    doc.setFontSize(9)
    let y = 62
    const infoLines = [
      `Order #: ${updatedOrder.id || '-'}`,
      `Client: ${updatedOrder.client || '-'}`,
      `Title: ${updatedOrder.title || '-'}`,
      `Address: ${updatedOrder.address || '-'}`,
      `Phone: ${updatedOrder.phone || '-'}`,
      `Email: ${updatedOrder.email || '-'}`,
      `Category: ${updatedOrder.category || '-'}`,
      `Assigned: ${updatedOrder.assignedTo || '-'}`,
      `Status: done`,
      `Completed by: ${updatedOrder.completedBy || '-'}`,
      `Completed at: ${updatedOrder.completedAt ? new Date(updatedOrder.completedAt).toLocaleString() : '-'}`
    ]
    infoLines.forEach(line => { doc.text(line, margin, y); y += 11 })
    if(location){
      doc.text(`GPS: ${location.lat}, ${location.lon}`, margin, y)
      y += 11
    }

    y = renderChecklistTwoColumns(doc, checklist, y + 2)

    doc.setFontSize(10)
    doc.text('Photos:', margin, y)
    y += 8
    const photoHeight = 82
    const photoWidth = 116
    const photoGap = 10
    const secondX = margin + photoWidth + photoGap
    const thirdX = secondX + photoWidth + photoGap

    try{
      if(beforePhoto){
        doc.setFontSize(8)
        doc.text('Before', margin, y + 9)
        doc.addImage(beforePhoto, imageType(beforePhoto), margin, y + 12, photoWidth, photoHeight)
      }
      if(afterPhotos[0]){
        doc.setFontSize(8)
        doc.text('After 1', secondX, y + 9)
        doc.addImage(afterPhotos[0], imageType(afterPhotos[0]), secondX, y + 12, photoWidth, photoHeight)
      }
      if(afterPhotos[1]){
        doc.setFontSize(8)
        doc.text('After 2', thirdX, y + 9)
        doc.addImage(afterPhotos[1], imageType(afterPhotos[1]), thirdX, y + 12, photoWidth, photoHeight)
      }
      if(afterPhotos.length > 2){
        doc.setFontSize(8)
        doc.text(`+${afterPhotos.length - 2} extra photos saved with order`, margin, y + photoHeight + 24)
      }
    }catch(e){}
    y += photoHeight + 30

    const footerY = Math.min(pageHeight - 150, y)
    doc.setFontSize(10)
    doc.text(`Godkand: ${clientApproved ? 'Yes' : 'No'}`, margin, footerY)
    doc.text(`Personal Number: ${clientApproved ? personalNumber : '-'}`, margin, footerY + 14)
    if(clientApproved && signature){
      doc.text('Client Signature:', margin, footerY + 28)
      doc.addImage(signature, 'PNG', margin, footerY + 34, Math.min(220, contentWidth), 50)
    }

    const verifyY = pageHeight - 44
    doc.setFontSize(8)
    const verifyText = [
      `Geo captured: ${geoMeta?.capturedAtLocal || '-'}`,
      `Timezone: ${geoMeta?.timezone || '-'}`,
      `Accuracy(m): ${geoMeta?.accuracyMeters ?? '-'}`,
      `Coordinates: ${location ? `${location.lat}, ${location.lon}` : '-'}`
    ].join(' | ')
    doc.text(verifyText, margin, verifyY)
    if(geoMeta?.userAgent){
      const ua = geoMeta.userAgent.length > 110 ? geoMeta.userAgent.slice(0, 110) + '…' : geoMeta.userAgent
      doc.text(`Device: ${ua}`, margin, verifyY + 10)
    }

    const fileName = `${updatedOrder.id || 'order'}-report.pdf`
    const blob = doc.output('blob')
    const dataUrl = doc.output('datauristring')
    return { blob, dataUrl, fileName }
  }

  async function ensureReportBlob(){
    if(reportBlob) return reportBlob
    if(order.reportPdfKey){
      try{
        const stored = await getOrderReportByKey(order.reportPdfKey)
        if(stored?.blob){
          setReportBlob(stored.blob)
          setReportName(stored.fileName || reportName || 'report.pdf')
          if(!reportDataUrl){
            const blobUrl = URL.createObjectURL(stored.blob)
            setReportDataUrl(blobUrl)
          }
          return stored.blob
        }
      }catch(_e){}
    }
    return null
  }

  async function shareReport(){
    const blobToShare = await ensureReportBlob()
    if(!blobToShare || !reportName){
      alert('Raporti PDF nuk është gati')
      return
    }
    try{
      const file = new File([blobToShare], reportName, { type: 'application/pdf' })
      if(navigator.canShare && navigator.canShare({ files: [file] })){
        const branding = readBranding()
        await navigator.share({ files: [file], title: reportName, text: `${branding.companyName || 'JLB'} work report` })
        return
      }
    }catch(e){}
    alert('Share nuk suportohen në këtë pajisje/browser.')
  }

  async function finish(){
    if(!validateFinish()) return
    if(saving) return
    setSaving(true)

    let finalLocation = location
    let finalGeoMeta = geoMeta
    const freshGeo = await captureGeo(true)
    if(freshGeo?.loc){
      finalLocation = freshGeo.loc
      finalGeoMeta = freshGeo.meta
    }

    try{
      const updated = {
        ...order,
        checklist,
        beforePhoto,
        afterPhotos,
        clientApproved,
        personalNumber: clientApproved ? personalNumber : '',
        signature: clientApproved ? signature : null,
        clientSignature: clientApproved ? signature : null,
        location: finalLocation || null,
        geoMeta: finalGeoMeta || null,
        completedBy: currentUser?.username || 'unknown',
        completedAt: new Date().toISOString(),
        status: 'done'
      }

      const report = await buildReport(updated)
      let persisted = null
      try{
        persisted = await saveOrderReportPdf(updated.id, report.blob, report.fileName)
      }catch(_e){}

      updated.reportPdfDataUrl = report.dataUrl
      updated.reportPdfKey = persisted?.key || updated.reportPdfKey || null
      updated.reportPdfName = report.fileName
      updated.reportPdfCreatedAt = new Date().toISOString()
      updated.reportPdfLink = persisted?.key ? `idb:${persisted.key}` : (updated.reportPdfLink || '')

      onSave(updated)
      setReportDataUrl(report.dataUrl)
      setReportBlob(report.blob)
      setReportName(report.fileName)
      setReportOnlyMode(true)
      alert('Puna u mbyll dhe raporti PDF u krijua me sukses')
    } finally {
      setSaving(false)
    }
  }

  if(reportOnlyMode){
    return (
      <div className="modal">
        <div className="modal-content" style={{maxWidth:'900px'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <h3>Raporti PDF — {reportName || (order.id + '-report.pdf')}</h3>
            <div style={{display:'flex',gap:8}}>
              <button onClick={shareReport}>Share PDF</button>
              <button onClick={onClose}>Close</button>
            </div>
          </div>
          {reportDataUrl ? (
            <iframe title="Raporti PDF" src={reportDataUrl} style={{width:'100%',height:'75vh',border:'1px solid #ddd',borderRadius:'6px',marginTop:10}} />
          ) : (
            <div style={{marginTop:12}}>Duke ngarkuar raportin...</div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="modal">
      <div className="modal-content">
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          <h3>Paneli i Punëtorit — {order.client || order.title}</h3>
          <button onClick={onClose}>Close</button>
        </div>

        <div style={{marginTop:8}}>
          <div style={{display:'flex',gap:8}}>
            <button onClick={()=>window.open(`tel:${order.phone}`)}>Call</button>
            <button onClick={()=>window.open(`sms:${order.phone}`)}>SMS</button>
            <button onClick={()=>window.open(`mailto:${order.email}`)}>Email</button>
            <button onClick={()=>window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.address || '')}`)}>Maps</button>
          </div>

          <h4 style={{marginTop:10}}>Checklist</h4>
          {checklist.map(c => (
            <label key={c.id} style={{display:'block'}}>
              <input type="checkbox" checked={!!c.ok} onChange={()=>toggle(c.id)} /> {c.text}
            </label>
          ))}

          <h4 style={{marginTop:10}}>Fotos</h4>
          <div>Para (detyrueshme 1) <input type="file" accept="image/*" onChange={onBeforePhoto} /></div>
          <div style={{marginTop:8}}>Pas (detyrueshme minimum 2, të tjerat opsionale) <input type="file" accept="image/*" multiple onChange={onAfterPhotos} /></div>
          <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}>
            {beforePhoto && <img src={beforePhoto} style={{width:120,height:80,objectFit:'cover',border:'2px solid #28a745'}} />}
            {afterPhotos.map((p,i)=>(
              <div key={i} style={{position:'relative'}}>
                <img src={p} style={{width:120,height:80,objectFit:'cover'}} />
                <button type="button" onClick={()=>removeAfterPhoto(i)} style={{position:'absolute',top:2,right:2,fontSize:11}}>x</button>
              </div>
            ))}
          </div>

          <h4 style={{marginTop:10}}>Mbyllja</h4>
          <label style={{display:'block',marginBottom:8}}>
            <input type="checkbox" checked={clientApproved} onChange={e=>setClientApproved(e.target.checked)} /> Godkänd (Klienti e aprovon punën)
          </label>

          {clientApproved && (
            <>
              <div>Personal Number: <input value={personalNumber} onChange={e=>setPersonalNumber(e.target.value)} /></div>
              <div style={{marginTop:8}}>Firma e klientit:</div>
              <Signature onChange={setSignature} initialValue={signature} />
            </>
          )}

          <div style={{marginTop:8, display:'flex', gap:8, flexWrap:'wrap'}}>
            <button onClick={()=>captureGeo(false)}>Capture GPS</button>
            <button className="primary" onClick={finish} disabled={saving}>{saving ? 'Duke mbyllur...' : 'Mbyll Punën'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
