import React, { useState, useRef, useEffect } from 'react'
import './app.css'
import { AuthProvider, useAuth } from './AuthContext'
import Login from './components/Login'
import AdminPanel from './components/AdminPanel'
import QuickNotes from './components/QuickNotes'
import SimpleMapView from './components/SimpleMapView'
import CalendarView from './components/CalendarView'
import WorkerPanel from './components/WorkerPanel'
import ChatPanel from './components/ChatPanel'
import AlarmCenter from './components/AlarmCenter'
import DropActionInbox from './components/DropActionInbox'
import CustomersCRM from './components/CustomersCRM'
import WorkSchedules from './components/WorkSchedules'
import RouteOptimization from './components/RouteOptimization'
import OptimoTrackingView from './components/OptimoTrackingView'
import OrdersManager from './components/OrdersManager'
import FieldWorkerMobile from './components/FieldWorkerMobile'
import { applyQuoteDecisionFromLink } from './utils/quotesStore'
import { readScopedJson, writeScopedJson } from './utils/tenantStorage'
import { readBranding } from './utils/branding'

function hasAccess(current, permissionKey) {
  if (!current) return false
  if (current.role === 'admin' || current.role === 'superadmin') return true
  return Boolean(current.permissions?.[permissionKey])
}

const VIEW_PERMS = {
  calendar: 'viewCalendar',
  orders: 'viewOrders',
  customers: 'viewCustomers',
  workers: 'viewWorkers',
  optimization: 'viewOptimization'
}

const WORKSPACE_KEY = 'sved_workspace_config'

const DEFAULT_WORKSPACE = {
  modules: {
    calendar: true,
    orders: true,
    customers: true,
    workers: true,
    optimization: true,
    map: true
  },
  widgets: {
    quickNotes: true,
    chat: true,
    alarm: true
  },
  mapDefaultOpen: false
}

function normalizeWorkspaceConfig(input) {
  const src = input || {}
  const srcModules = { ...(src.modules || {}) }
  delete srcModules.shipping
  return {
    modules: {
      ...DEFAULT_WORKSPACE.modules,
      ...srcModules
    },
    widgets: {
      ...DEFAULT_WORKSPACE.widgets,
      ...(src.widgets || {})
    },
    mapDefaultOpen: Boolean(src.mapDefaultOpen)
  }
}

function firstAllowedVisibleView(current, workspaceConfig) {
  const order = ['calendar', 'orders', 'customers', 'workers', 'optimization']
  return order.find((v) => hasAccess(current, VIEW_PERMS[v]) && workspaceConfig.modules?.[v] !== false) || 'calendar'
}

function Left({ currentView, setCurrentView, width, workspaceConfig, panelPrefs, setPanelPrefs }) {
  const { current, logout, activeCompany, companies, setActiveCompany } = useAuth()
  const [showAdmin, setShowAdmin] = useState(false)
  const [showUserPanel, setShowUserPanel] = useState(false)

  const menuItems = [
    { id: 'calendar', label: 'Calendar & Orders', icon: '📅', permission: 'viewCalendar' },
    { id: 'orders', label: 'Orders', icon: '📦', permission: 'viewOrders' },
    { id: 'customers', label: 'Customers (CRM)', icon: '👥', permission: 'viewCustomers' },
    { id: 'workers', label: 'Worker Schedules', icon: '👷', permission: 'viewWorkers' },
    { id: 'optimization', label: 'Route Optimization', icon: '🧭', permission: 'viewOptimization' }
  ]

  const visibleMenuItems = menuItems.filter((item) => {
    const moduleEnabled = workspaceConfig.modules?.[item.id] !== false
    return moduleEnabled && hasAccess(current, item.permission)
  })

  return (
    <aside className="sidebar left" style={{width: typeof width === 'number' ? width + 'px' : width}}>
      <div className="logo">
        <img src={activeCompany?.logoUrl || '/logo.svg'} alt={activeCompany?.name || 'JLB'} style={{height: '50px', width: 'auto'}} />
      </div>
      <div style={{ textAlign: 'center', marginTop: -6, marginBottom: 8, color: '#b9d6ff', fontWeight: 700 }}>
        {activeCompany?.name || 'JLB'}
      </div>
      {current?.role === 'superadmin' && (
        <div style={{ marginBottom: 10 }}>
          <select
            value={activeCompany?.id || ''}
            onChange={(e) => setActiveCompany(e.target.value)}
            style={{ width: '100%', padding: '6px 8px', borderRadius: 6 }}
          >
            {(companies || []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}
      <div>
        {!current ? (
          <Login />
        ) : (
          <div style={{marginBottom:8}}>
            <div>Logged as: <strong>{current.username}</strong></div>
            <div>Role: {current.role}</div>
            <div style={{display:'flex',gap:8,marginTop:8}}>
              {hasAccess(current, 'openAdmin') && <button className="secondary" onClick={()=>setShowAdmin(true)}>Admin</button>}
              <button className="secondary" onClick={()=>setShowUserPanel(true)}>User Panel</button>
              <button className="secondary" onClick={logout}>Logout</button>
            </div>
          </div>
        )}
      </div>

      <nav style={{marginTop: 16, marginBottom: 12}}>
        <h4 style={{marginBottom: 8}}>Navigation</h4>
        <div style={{display: 'flex', flexDirection: 'column', gap: 4}}>
          {visibleMenuItems.map(item => (
            <button
              key={item.id}
              onClick={() => setCurrentView(item.id)}
              style={{
                textAlign: 'left',
                padding: '8px 12px',
                backgroundColor: currentView === item.id ? '#2196F3' : 'transparent',
                color: currentView === item.id ? 'white' : 'inherit',
                border: 'none',
                cursor: 'pointer',
                borderRadius: '4px',
                fontSize: '13px'
              }}
            >
              {item.icon} {item.label}
            </button>
          ))}
          {current && visibleMenuItems.length === 0 && (
            <div style={{fontSize:12, color:'#c6d5e8'}}>No modules assigned. Ask admin for access.</div>
          )}
        </div>
      </nav>

      {current && workspaceConfig.widgets?.quickNotes && panelPrefs.quickNotes !== false ? <QuickNotes username={current?.username} /> : null}

      {showAdmin && <AdminPanel onClose={()=>setShowAdmin(false)} />}
      {showUserPanel && current && (
        <div className="modal" onClick={() => setShowUserPanel(false)}>
          <div className="modal-content" style={{maxWidth: 520}} onClick={(e) => e.stopPropagation()}>
            <h3 style={{marginTop: 0}}>User Panel Settings</h3>
            <p style={{marginTop: 0, color: '#556'}}>Personal controls for your visible panels and route workspace.</p>

            {workspaceConfig.widgets?.quickNotes && (
              <label style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={panelPrefs.quickNotes !== false}
                  onChange={(e) => setPanelPrefs((prev) => ({ ...prev, quickNotes: e.target.checked }))}
                />{' '}
                Show Quick Notes
              </label>
            )}
            {workspaceConfig.widgets?.chat && hasAccess(current, 'useChat') && (
              <label style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={panelPrefs.chat !== false}
                  onChange={(e) => setPanelPrefs((prev) => ({ ...prev, chat: e.target.checked }))}
                />{' '}
                Show Chat Panel
              </label>
            )}
            {workspaceConfig.widgets?.alarm && hasAccess(current, 'useAlarm') && (
              <label style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={panelPrefs.alarm !== false}
                  onChange={(e) => setPanelPrefs((prev) => ({ ...prev, alarm: e.target.checked }))}
                />{' '}
                Show Alarm Center
              </label>
            )}
            {workspaceConfig.modules?.map && hasAccess(current, 'viewMap') && (
              <label style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={panelPrefs.mapOpen === true}
                  onChange={(e) => setPanelPrefs((prev) => ({ ...prev, mapOpen: e.target.checked }))}
                />{' '}
                Open top map in Calendar view
              </label>
            )}

            {workspaceConfig.modules?.optimization && hasAccess(current, 'viewOptimization') && (
              <div style={{marginTop: 10, marginBottom: 14}}>
                <button
                  className="secondary"
                  onClick={() => {
                    setCurrentView('optimization')
                    setShowUserPanel(false)
                  }}
                >
                  Open Route Optimization
                </button>
              </div>
            )}

            <div style={{display:'flex', justifyContent:'flex-end'}}>
              <button className="secondary" onClick={() => setShowUserPanel(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}

function Center({ currentView, setCurrentView, workspaceConfig, panelPrefs, setPanelPrefs }) {
  const { current } = useAuth()
  const [mapHeight, setMapHeight] = useState(120)
  const [ordersMapHeight, setOrdersMapHeight] = useState(130)
  const isDraggingMap = useRef(false)
  const isDraggingOrdersMap = useRef(false)
  const startY = useRef(0)
  const startHeight = useRef(0)

  function onMouseDownMap(e){
    isDraggingMap.current = true
    startY.current = e.clientY
    startHeight.current = mapHeight
    window.addEventListener('mousemove', onMouseMoveMap)
    window.addEventListener('mouseup', onMouseUpMap)
    e.preventDefault()
  }
  function onMouseMoveMap(e){
    if(!isDraggingMap.current) return
    const dy = e.clientY - startY.current
    let nh = startHeight.current + dy
    if(nh < 100) nh = 100
    if(nh > 620) nh = 620
    setMapHeight(nh)
  }
  function onMouseUpMap(){
    isDraggingMap.current = false
    window.removeEventListener('mousemove', onMouseMoveMap)
    window.removeEventListener('mouseup', onMouseUpMap)
  }

  function onMouseDownOrdersMap(e){
    isDraggingOrdersMap.current = true
    startY.current = e.clientY
    startHeight.current = ordersMapHeight
    window.addEventListener('mousemove', onMouseMoveOrdersMap)
    window.addEventListener('mouseup', onMouseUpOrdersMap)
    e.preventDefault()
  }
  function onMouseMoveOrdersMap(e){
    if(!isDraggingOrdersMap.current) return
    const dy = e.clientY - startY.current
    let nh = startHeight.current + dy
    if(nh < 90) nh = 90
    if(nh > 620) nh = 620
    setOrdersMapHeight(nh)
  }
  function onMouseUpOrdersMap(){
    isDraggingOrdersMap.current = false
    window.removeEventListener('mousemove', onMouseMoveOrdersMap)
    window.removeEventListener('mouseup', onMouseUpOrdersMap)
  }

  return (
    <main className="center" style={{overflowY: 'auto', padding: '0'}}>
      {currentView === 'calendar' && hasAccess(current, 'viewCalendar') && (
        <section>
          {workspaceConfig.modules?.map && hasAccess(current, 'viewMap') && (
            <div className="map" style={{marginBottom:0, height: mapHeight + 'px', position:'relative'}}>
              <div className="map-canvas" style={{height: '100%'}}><SimpleMapView /></div>
              <div onMouseDown={onMouseDownMap} style={{position:'absolute',bottom:0,left:0,right:0,height:'6px',cursor:'row-resize'}} />
            </div>
          )}
          <section>
            <div className="calendar-header"></div>
            <div className="calendar-body"><CalendarView /></div>
          </section>
        </section>
      )}
      {currentView === 'orders' && workspaceConfig.modules?.orders && hasAccess(current, 'viewOrders') && (
        <section style={{padding: '8px'}}>
          {workspaceConfig.modules?.map && hasAccess(current, 'viewMap') && (
            <div className="orders-map-strip" style={{ height: ordersMapHeight + 'px' }}>
              <div className="orders-map-strip-head">
                <strong style={{ fontSize: 12 }}>Live Map</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="secondary"
                    onClick={() => setOrdersMapHeight((h) => Math.max(90, h - 80))}
                    style={{ padding: '2px 8px', fontSize: 12, marginTop: 0 }}
                    title="Make map strip smaller"
                  >
                    -
                  </button>
                  <button
                    className="secondary"
                    onClick={() => setOrdersMapHeight((h) => Math.min(620, h + 120))}
                    style={{ padding: '2px 8px', fontSize: 12, marginTop: 0 }}
                    title="Expand map strip"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="orders-map-strip-canvas">
                <SimpleMapView />
              </div>
              <div
                onMouseDown={onMouseDownOrdersMap}
                className="orders-map-strip-resize"
                title="Drag to resize map"
              />
            </div>
          )}
          <OrdersManager readOnly={!hasAccess(current, 'manageOrders')} />
        </section>
      )}
      {currentView === 'customers' && workspaceConfig.modules?.customers && hasAccess(current, 'viewCustomers') && (
        <CustomersCRM onNavigate={setCurrentView} readOnly={!hasAccess(current, 'manageCustomers')} />
      )}
      {currentView === 'workers' && workspaceConfig.modules?.workers && hasAccess(current, 'viewWorkers') && (
        <WorkSchedules readOnly={!hasAccess(current, 'manageWorkers')} />
      )}
      {currentView === 'optimization' && workspaceConfig.modules?.optimization && hasAccess(current, 'viewOptimization') && (
        <RouteOptimization readOnly={!hasAccess(current, 'manageOptimization')} />
      )}
      {current && (!workspaceConfig.modules?.[currentView] || !hasAccess(current, VIEW_PERMS[currentView] || 'viewCalendar')) && (
        <section style={{padding:'16px'}}>
          <div style={{border:'1px solid #d8d8d8', borderRadius:8, padding:16, background:'#fff8f1', color:'#5f431d'}}>
            Access denied for this module. Contact admin to enable permission.
          </div>
        </section>
      )}
    </main>
  )
}

function Right({ width, currentView, isCollapsed, workspaceConfig, panelPrefs }) {
  const { current } = useAuth()
  if(isCollapsed) return null
  if(currentView === 'orders') return null
  if(!current) return null

  return (
    <aside className="sidebar right" style={{width: typeof width === 'number' ? width + 'px' : width}}>
      {workspaceConfig.widgets?.chat && panelPrefs.chat !== false && hasAccess(current, 'useChat') && (
        <div style={{marginBottom:12}}>
          <ChatPanel />
        </div>
      )}
      {workspaceConfig.widgets?.alarm && panelPrefs.alarm !== false && hasAccess(current, 'useAlarm') && (
        <div>
          <AlarmCenter />
          <div style={{ marginTop: 10 }}>
            <DropActionInbox />
          </div>
        </div>
      )}
    </aside>
  )
}

function AppInner(){
  const { current, activeCompany, logout } = useAuth()
  const [currentView, setCurrentView] = useState('calendar')
  const [workspaceConfig, setWorkspaceConfig] = useState(DEFAULT_WORKSPACE)
  const [panelPrefs, setPanelPrefs] = useState({ quickNotes: true, chat: true, alarm: true, mapOpen: false })
  const [isNarrowViewport, setIsNarrowViewport] = useState(() => window.innerWidth <= 980)
  const [leftWidth, setLeftWidth] = useState(240)
  const [rightWidth, setRightWidth] = useState(280)
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [rightCollapsed, setRightCollapsed] = useState(false)
  const isDraggingLeft = useRef(false)
  const isDraggingRight = useRef(false)
  const startX = useRef(0)
  const startWidthRef = useRef(0)
  const [trackingParams] = useState(() => {
    const p = new URLSearchParams(window.location.search)
    return {
      token: String(p.get('trackToken') || ''),
      company: String(p.get('trackCompany') || '')
    }
  })

  useEffect(() => {
    document.title = `${activeCompany?.name || 'JLB'} - ERP`
  }, [activeCompany])

  useEffect(() => {
    function onResize(){
      setIsNarrowViewport(window.innerWidth <= 980)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    const brand = readBranding(activeCompany?.id)
    document.documentElement.style.setProperty('--brand-primary', brand.themePrimary || '#11c56b')
    document.documentElement.style.setProperty('--brand-secondary', brand.themeSecondary || '#123327')
  }, [activeCompany])

  useEffect(() => {
    // Cleanup for accidentally imported duplicate orders.
    try{
      const list = readScopedJson('sved_orders', [])
      if(!Array.isArray(list) || list.length === 0) return

      const seen = new Set()
      const deduped = []
      for(const o of list){
        const orderNoKey = String(o?.orderNo || '').trim().toLowerCase()
        const fallbackKey = [
          String(o?.title || '').trim().toLowerCase(),
          String(o?.client || '').trim().toLowerCase(),
          String(o?.address || '').trim().toLowerCase(),
          String(o?.start || o?.date || '').trim().toLowerCase()
        ].join('|')
        const key = orderNoKey ? `orderno:${orderNoKey}` : `fallback:${fallbackKey}`
        if(seen.has(key)) continue
        seen.add(key)
        deduped.push(o)
      }

      if(deduped.length !== list.length){
        writeScopedJson('sved_orders', deduped)
      }
    }catch(_e){}
  }, [])

  useEffect(() => {
    const config = normalizeWorkspaceConfig(readScopedJson(WORKSPACE_KEY, DEFAULT_WORKSPACE))
    setWorkspaceConfig(config)
  }, [activeCompany])

  useEffect(() => {
    if(!current) return
    const key = `sved_user_panels_${current.username}`
    const saved = readScopedJson(key, {})
    setPanelPrefs({
      quickNotes: saved.quickNotes !== false,
      chat: saved.chat !== false,
      alarm: saved.alarm !== false,
      mapOpen: Boolean(workspaceConfig.mapDefaultOpen)
    })
  }, [current, activeCompany, workspaceConfig.mapDefaultOpen])

  useEffect(() => {
    if(!current) return
    const key = `sved_user_panels_${current.username}`
    writeScopedJson(key, {
      quickNotes: panelPrefs.quickNotes,
      chat: panelPrefs.chat,
      alarm: panelPrefs.alarm
    })
  }, [panelPrefs, current, activeCompany])

  useEffect(() => {
    if(!current) return
    const permission = VIEW_PERMS[currentView]
    const enabled = workspaceConfig.modules?.[currentView] !== false
    if(permission && enabled && hasAccess(current, permission)) return
    setCurrentView(firstAllowedVisibleView(current, workspaceConfig))
  }, [current, currentView, workspaceConfig])

  useEffect(() => {
    function handleNavigate(e){
      const view = e?.detail?.view
      if(!view) return
      if(workspaceConfig.modules?.[view] === false) return
      if(!hasAccess(current, VIEW_PERMS[view] || 'viewCalendar')) return
      setCurrentView(view)
    }
    window.addEventListener('sved-navigate', handleNavigate)
    return () => window.removeEventListener('sved-navigate', handleNavigate)
  }, [current, workspaceConfig])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const quoteId = params.get('quoteId') || ''
    const quoteToken = params.get('quoteToken') || ''
    const quoteAction = params.get('quoteAction') || ''
    if(!quoteId || !quoteToken || !quoteAction) return

    let refusalReason = ''
    if(String(quoteAction).toLowerCase() === 'refuse'){
      const entered = window.prompt('Optional: reason for refusal', '')
      if(entered !== null) refusalReason = entered
    }

    const result = applyQuoteDecisionFromLink({ quoteId, quoteToken, quoteAction, refusalReason })
    if(result.ok){
      alert(`Quote ${result.quote?.quoteNo || result.quote?.id || ''}: ${quoteAction === 'approve' ? 'Godkand' : 'Refused'}`)
      setCurrentView('customers')
    } else if(result.reason === 'expired'){
      alert('Quote link has expired. Please request a new offer.')
    } else if(result.reason === 'already_final'){
      alert('This quote has already been processed and cannot be clicked again.')
    } else {
      alert('Invalid or unavailable quote link.')
    }

    window.dispatchEvent(new Event('sved-quotes-updated'))
    const clean = `${window.location.origin}${window.location.pathname}${window.location.hash || ''}`
    window.history.replaceState({}, '', clean)
  }, [])

  function onMouseDownLeft(e){
    isDraggingLeft.current = true
    startX.current = e.clientX
    startWidthRef.current = leftWidth
    window.addEventListener('mousemove', onMouseMoveLeft)
    window.addEventListener('mouseup', onMouseUpLeft)
    e.preventDefault()
  }
  function onMouseMoveLeft(e){
    if(!isDraggingLeft.current) return
    const dx = e.clientX - startX.current
    let nw = startWidthRef.current + dx
    if(nw < 160) nw = 160
    if(nw > 600) nw = 600
    setLeftWidth(nw)
  }
  function onMouseUpLeft(){
    isDraggingLeft.current = false
    window.removeEventListener('mousemove', onMouseMoveLeft)
    window.removeEventListener('mouseup', onMouseUpLeft)
  }

  function onMouseDownRight(e){
    isDraggingRight.current = true
    startX.current = e.clientX
    startWidthRef.current = rightWidth
    window.addEventListener('mousemove', onMouseMoveRight)
    window.addEventListener('mouseup', onMouseUpRight)
    e.preventDefault()
  }
  function onMouseMoveRight(e){
    if(!isDraggingRight.current) return
    const dx = startX.current - e.clientX
    let nw = startWidthRef.current + dx
    if(nw < 120) nw = 120
    if(nw > 700) nw = 700
    setRightWidth(nw)
  }
  function onMouseUpRight(){
    isDraggingRight.current = false
    window.removeEventListener('mousemove', onMouseMoveRight)
    window.removeEventListener('mouseup', onMouseUpRight)
  }

  const showFieldWorkerMobile = Boolean(
    current &&
    current.role === 'user' &&
    (current.platform === 'mobile' || isNarrowViewport)
  )

  if(trackingParams.token){
    return (
      <div className="app-root">
        <OptimoTrackingView trackToken={trackingParams.token} trackCompany={trackingParams.company || 'jlb'} />
      </div>
    )
  }

  if(!current && isNarrowViewport){
    return (
      <div className="app-root">
        <main className="center" style={{padding: 12}}>
          <section style={{maxWidth: 460, margin: '10vh auto 0 auto', background: '#ffffff', border: '1px solid #d5e2f1', borderRadius: 10, padding: 14}}>
            <h3 style={{marginTop: 0, marginBottom: 8}}>Login</h3>
            <div style={{fontSize: 12, color: '#4a6785', marginBottom: 10}}>Sign in to open your mobile workspace.</div>
            <Login />
          </section>
        </main>
        <footer className="footer">Status legend: <span className="dot green"></span> Live • <span className="dot orange"></span> In progress • <span className="dot red"></span> Delay • <span className="dot grey"></span> Done</footer>
      </div>
    )
  }

  if(showFieldWorkerMobile){
    return (
      <div className="app-root">
        <FieldWorkerMobile workspaceConfig={workspaceConfig} panelPrefs={panelPrefs} setPanelPrefs={setPanelPrefs} />
      </div>
    )
  }

  return (
    <div className="app-root">
      {isNarrowViewport && current && (
        <div style={{position:'fixed', top:8, right:8, zIndex:1500}}>
          <button className="secondary" onClick={logout} style={{marginTop:0, padding:'6px 10px'}}>Logout</button>
        </div>
      )}
      <div className="app" style={{display:'flex', alignItems:'stretch'}}>
        {!leftCollapsed && <Left currentView={currentView} setCurrentView={setCurrentView} width={leftWidth} workspaceConfig={workspaceConfig} panelPrefs={panelPrefs} setPanelPrefs={setPanelPrefs} />}

        {!leftCollapsed && <div onMouseDown={onMouseDownLeft} style={{width:6, cursor:'col-resize', background:'linear-gradient(90deg, rgba(0,0,0,0.03), rgba(0,0,0,0.06))'}} />}

        <Center currentView={currentView} setCurrentView={setCurrentView} workspaceConfig={workspaceConfig} panelPrefs={panelPrefs} setPanelPrefs={setPanelPrefs} />

        {!rightCollapsed && currentView !== 'orders' && <div onMouseDown={onMouseDownRight} style={{width:6, cursor:'col-resize', background:'linear-gradient(90deg, rgba(0,0,0,0.03), rgba(0,0,0,0.06))'}} />}

        <Right width={rightWidth} currentView={currentView} isCollapsed={rightCollapsed} workspaceConfig={workspaceConfig} panelPrefs={panelPrefs} />
      </div>
      <footer className="footer">Status legend: <span className="dot green"></span> Live • <span className="dot orange"></span> In progress • <span className="dot red"></span> Delay • <span className="dot grey"></span> Done</footer>
    </div>
  )
}

export default function App(){
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  )
}
