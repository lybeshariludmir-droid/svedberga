import React, { useEffect, useState, useRef } from 'react'
import WorkerPanel from './WorkerPanel'
import jsPDF from 'jspdf'
import { readBranding } from '../utils/branding'
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { getOrderReportByKey } from '../utils/pdfStore'

const STATUS_META = {
  live: { label: 'Live', color: '#28a745' },
  inprogress: { label: 'In progress', color: '#ff9f00' },
  delay: { label: 'Delay', color: '#dc3545' },
  done: { label: 'Done', color: '#6c757d' }
}

export default function OrderDetails({ order, onClose, onSave, onDelete, onAddOrder, currentUser }){
  const [local, setLocal] = useState(order)
  const [showWorker, setShowWorker] = useState(false)
  const [comments, setComments] = useState(order.comments || [])
  const [mediaFiles, setMediaFiles] = useState(order.media || [])
  const [showClientSign, setShowClientSign] = useState(false)
  const [clientNumber, setClientNumber] = useState(order.personalNumber || '')
  const [clientSignature, setClientSignature] = useState(order.clientSignature || null)
  const canvasRef = useRef(null)

  useEffect(()=> setLocal(order), [order])

  function change(key, val){ setLocal(prev => ({...prev, [key]: val})) }

  function save(){ onSave(local) }

  function doCall(){ if(local.phone) window.open(`tel:${local.phone}`) }
  function doSMS(){ if(local.phone) window.open(`sms:${local.phone}`) }
  function doMail(){ if(local.email) window.open(`mailto:${local.email}?subject=${encodeURIComponent('Regarding your service')}&body=${encodeURIComponent('Hello')}`) }
  function doDrive(){ window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(local.address||'')}`) }

  function normalizeUrl(url){
    if(!url) return ''
    const value = String(url).trim()
    if(!value) return ''
    if(value.startsWith('http://') || value.startsWith('https://')) return value
    return `https://${value}`
  }

  function openLink(url){
    const ready = normalizeUrl(url)
    if(!ready){
      alert('Link nuk është vendosur')
      return
    }
    window.open(ready, '_blank', 'noopener,noreferrer')
  }

  function openPdfLink(){
    const pdfUrl = normalizeUrl(local.pdfLink || local.platLink)
    if(!pdfUrl){
      alert('Nuk ka PDF link të vendosur te kjo porosi')
      return
    }
    window.open(pdfUrl, '_blank', 'noopener,noreferrer')
  }

  function openBillingPortal(){
    const provider = String(local.billingProvider || 'none').toLowerCase()
    const providerUrls = {
      qliro: 'https://www.qliro.com/',
      svea: 'https://www.svea.com/se/sv/',
      klarna: 'https://www.klarna.com/se/foretag/'
    }
    const link = providerUrls[provider]
    if(!link){
      alert('No online billing portal configured for this order')
      return
    }
    window.open(link, '_blank', 'noopener,noreferrer')
  }

  async function openWorkReport(){
    if(local.reportPdfKey){
      try{
        const stored = await getOrderReportByKey(local.reportPdfKey)
        if(stored?.blob){
          const blobUrl = URL.createObjectURL(stored.blob)
          window.open(blobUrl, '_blank', 'noopener,noreferrer')
          return
        }
      }catch(_e){}
    }

    const reportUrl = local.reportPdfDataUrl || normalizeUrl(local.reportPdfLink)
    if(!reportUrl){
      alert('Nuk ka raport PDF të ruajtur për këtë porosi')
      return
    }
    window.open(reportUrl, '_blank', 'noopener,noreferrer')
  }

  function addComment(text){
    const c = { id: Date.now(), text, by: currentUser?.username || 'unknown', at: new Date().toISOString() }
    const next = [...comments, c]
    setComments(next)
    setLocal(prev => ({...prev, comments: next}))
    onSave({...local, comments: next})
  }

  function onFile(e){
    const f = e.target.files[0]
    if(!f) return
    const reader = new FileReader()
    reader.onload = ()=>{
      const next = [...mediaFiles, { id: Date.now(), name: f.name, data: reader.result }]
      setMediaFiles(next)
      setLocal(prev => ({...prev, media: next}))
      onSave({...local, media: next})
    }
    reader.readAsDataURL(f)
  }

  function copyOrder(){
    const copy = { ...local, id: 'o'+Date.now() }
    if(onAddOrder) onAddOrder(copy)
    alert('Order copied')
  }

  function extendOrder(){
    const days = parseInt(prompt('How many extra days to extend? (e.g., 1 for +1 day)', '1') || '0')
    if(!days || days <= 0) return
    // compute base start date/time and duration
    const baseStart = new Date(local.start || local.date)
    const baseEnd = local.end ? new Date(local.end) : null
    const duration = baseEnd ? (baseEnd.getTime() - baseStart.getTime()) : 0
    for(let i=1;i<=days;i++){
      const nd = new Date(baseStart)
      nd.setDate(nd.getDate() + i)
      const newOrder = { 
        ...local, 
        id: 'o'+(Date.now()+i), 
        start: nd.toISOString(), 
        end: duration ? new Date(nd.getTime() + duration).toISOString() : ''
      }
      if(onAddOrder) onAddOrder(newOrder)
    }
    alert('Order extended by '+days+' days')
  }

  function openClientSign(){
    setShowClientSign(true)
    setTimeout(()=>{
      const c = canvasRef.current
      if(!c) return
      const ctx = c.getContext('2d')
      ctx.fillStyle = '#fff'; ctx.fillRect(0,0,c.width,c.height)
      let drawing = false
      function down(e){ drawing = true; ctx.beginPath(); ctx.moveTo(e.offsetX, e.offsetY) }
      function move(e){ if(!drawing) return; ctx.lineTo(e.offsetX, e.offsetY); ctx.stroke() }
      function up(e){ drawing = false }
      c.addEventListener('mousedown', down)
      c.addEventListener('mousemove', move)
      c.addEventListener('mouseup', up)
    }, 50)
  }

  function saveClientSign(){
    const c = canvasRef.current
    if(c){
      const data = c.toDataURL('image/png')
      setClientSignature(data)
      const updated = { ...local, personalNumber: clientNumber, clientSignature: data, status: 'done' }
      onSave(updated)
      // generate minimal PDF
      try{
        const branding = readBranding()
        const doc = new jsPDF()
        doc.setFontSize(12)
        doc.text(branding.invoiceHeader || 'Client Approval', 14, 20)
        doc.text(`Client: ${local.client || ''}`, 14, 30)
        doc.text(`Personal Number: ${clientNumber}`, 14, 36)
        if(local.address) doc.text(`Address: ${local.address}`, 14, 42)
        if(local.media && local.media.length>0){ doc.text('Media attached', 14, 48) }
        doc.addImage(data, 'PNG', 14, 60, 80, 30)
        doc.save(`${local.id || 'report'}.pdf`)
      }catch(e){ console.error(e) }
      setShowClientSign(false)
      alert('Client approval recorded and PDF generated')
    }
  }

  function openEdit(){
    onClose?.()
    window.dispatchEvent(new CustomEvent('open-edit-order', { detail: local }))
  }

  function handleDelete(){
    const ok = window.confirm('A je i sigurt që don ta fshish këtë porosi?')
    if(!ok) return
    if(onDelete) onDelete(local.id)
  }

  const statusMeta = STATUS_META[local.status] || STATUS_META.live
  const hasCoords = Number.isFinite(Number(local.lat)) && Number.isFinite(Number(local.lon))
  const notesText = (local.info || '').trim()
  const noteOptions = notesText
    ? notesText.split(/\r?\n|[;,]/).map(x => x.trim()).filter(Boolean)
    : []

  return (
    <div className="modal">
      <div className="modal-content order-details">
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          <h3>📦 {local.title || local.client || 'Order'}</h3>
          <div>
            {(currentUser?.role === 'admin' || currentUser?.role === 'superadmin') && <button onClick={openEdit}>Edit</button>}
            {(currentUser?.role === 'admin' || currentUser?.role === 'superadmin') && <button onClick={handleDelete} style={{marginLeft:8, background:'#dc3545', color:'#fff'}}>Delete</button>}
            <button onClick={onClose} style={{marginLeft:8}}>Close</button>
          </div>
        </div>

        <div className="order-status-row">
          <span className="order-status-badge" style={{background:statusMeta.color}}>{statusMeta.label}</span>
          <span>👤 {local.client || '-'}</span>
          <span>🕒 {local.start ? new Date(local.start).toLocaleString() : '-'}</span>
        </div>

        <div style={{marginTop:8}}>
          <div className="order-info-grid">
            <div className="order-info-card">
              <div><strong>📍 Address:</strong> {local.address || '-'}</div>
              <div><strong>📞 Phone:</strong> {local.phone || '-'}</div>
              <div><strong>✉️ Email:</strong> {local.email || '-'}</div>
              <div><strong>📄 PDF Link:</strong> {(local.pdfLink || local.platLink) ? 'Set' : 'Not set'}</div>
              <div><strong>🏷️ Category:</strong> {local.category || '-'}</div>
              <div><strong>⚡ Priority:</strong> {local.priority || '-'}</div>
              <div><strong>👷 Assigned:</strong> {local.assignedTo || '-'}</div>
              <div><strong>🚚 Tracking code:</strong> {local.trackingCode || '-'}</div>
              <div><strong>💳 Billing provider:</strong> {(local.billingProvider || 'none').toUpperCase()}</div>
              <div><strong>🧾 Billing status:</strong> {local.billingStatus || 'not_invoiced'}</div>
              <div><strong>🔖 Billing ref:</strong> {local.billingReference || '-'}</div>
              <div><strong>🧾 Work Report:</strong> {local.reportPdfKey || local.reportPdfDataUrl || local.reportPdfLink ? 'Available' : 'Not available'}</div>
            </div>
            <div className="order-map-card">
              {hasCoords ? (
                <MapContainer center={[Number(local.lat), Number(local.lon)]} zoom={13} style={{height:'180px', width:'100%', borderRadius:'8px'}}>
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                  <CircleMarker center={[Number(local.lat), Number(local.lon)]} radius={8} pathOptions={{color:statusMeta.color}}>
                    <Popup>{local.client || local.title || 'Order location'}</Popup>
                  </CircleMarker>
                </MapContainer>
              ) : (
                <div className="order-map-placeholder">🗺️ No coordinates yet (use Geocode in Edit Order)</div>
              )}
            </div>
          </div>

          <div style={{marginTop:8,display:'flex',gap:8}}>
            <button onClick={doCall}>Call</button>
            <button onClick={doSMS}>SMS</button>
            <button onClick={doMail}>Send Mail</button>
            <button onClick={doDrive}>Drive / Maps</button>
            <button onClick={openPdfLink}>PDF Link</button>
            <button onClick={openBillingPortal}>Billing Portal</button>
            <button onClick={openWorkReport}>Work Report</button>
            <button onClick={()=>setShowWorker(true)}>Close Job</button>
          </div>

          <div className="order-link-row">
            <button className="order-link-btn" onClick={openWorkReport}>🧾 Work Report</button>
            <button className="order-link-btn" onClick={()=>openLink(local.pdfLink || local.platLink)}>📄 PDF</button>
            <button className="order-link-btn" onClick={()=>openLink(local.trackingLink || local.jordLink)}>🚚 Tracking</button>
            <button className="order-link-btn" onClick={()=>openLink(local.websiteLink)}>🌐 Website</button>
            <button className="order-link-btn" onClick={()=>openLink(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(local.address || '')}`)}>🗺️ Google Maps</button>
          </div>

          <div style={{marginTop:12}}>
            <h4>📝 Notes / Options</h4>
            {notesText ? (
              <>
                <div style={{fontSize:13, color:'#2b415f', marginBottom:8, whiteSpace:'pre-wrap'}}>{notesText}</div>
                {noteOptions.length > 1 && (
                  <ul style={{margin:'0 0 6px 18px'}}>
                    {noteOptions.map((item, idx) => <li key={idx}>{item}</li>)}
                  </ul>
                )}
              </>
            ) : (
              <div style={{fontSize:13,color:'#6a7f99'}}>No notes/options added</div>
            )}
          </div>

          <div style={{marginTop:12}}>
            <div style={{fontSize:13,color:'#666'}}>Comments & media enabled</div>
          </div>

          {
            <div style={{marginTop:12}}>
              <h4>💬 Comments</h4>
              <ul>
                {comments.map(c=> <li key={c.id}><strong>{c.by}</strong> ({new Date(c.at).toLocaleString()}): {c.text}</li>)}
              </ul>
              <div style={{display:'flex',gap:8,marginTop:8}}>
                <input id="comment-input" placeholder="Add comment" />
                <button onClick={()=>{ const el = document.getElementById('comment-input'); if(el && el.value) { addComment(el.value); el.value=''} }}>Add</button>
                <input type="file" accept="image/*,video/*" onChange={onFile} />
              </div>
              <div style={{display:'flex',gap:8,marginTop:8,flexWrap:'wrap'}}>
                {mediaFiles.map(m=> (
                  <div key={m.id} style={{width:120}}>
                    {m.data.startsWith('data:image') ? <img src={m.data} style={{width:120, borderRadius:'6px'}} /> : <video src={m.data} style={{width:120, borderRadius:'6px'}} controls />}
                    <div style={{fontSize:11}}>{m.name}</div>
                  </div>
                ))}
              </div>
            </div>
          }

          <div style={{marginTop:12,display:'flex',gap:8}}>
            <button onClick={copyOrder}>Copy Order</button>
            <button onClick={extendOrder}>Extend Order</button>
            {local.checklist && local.beforePhoto && local.afterPhotos && local.afterPhotos.length>=2 && local.status !== 'done' && (
              <button className="primary" onClick={openClientSign}>Godkänd (client)</button>
            )}
          </div>

          {showClientSign && (
            <div style={{marginTop:12}}>
              <h4>Client Approval</h4>
              <div>Personal Number: <input value={clientNumber} onChange={e=>setClientNumber(e.target.value)} /></div>
              <div style={{marginTop:8}}>Signature:</div>
              <canvas ref={canvasRef} width={600} height={180} style={{width:'100%',border:'1px dashed #ccc'}} />
              <div style={{marginTop:8}}>
                <button onClick={saveClientSign}>Save Approval</button>
                <button onClick={()=>setShowClientSign(false)} style={{marginLeft:8}}>Cancel</button>
              </div>
            </div>
          )}
        </div>

        {showWorker && <WorkerPanel order={local} onClose={()=>setShowWorker(false)} onSave={onSave} currentUser={currentUser} />}
      </div>
    </div>
  )
}
