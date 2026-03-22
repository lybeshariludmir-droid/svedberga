import React, { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../AuthContext'
import { readScopedJson, writeScopedJson, scopedKey } from '../utils/tenantStorage'
import { sendEmail } from '../utils/emailDelivery'

const KEY_SYSTEM = 'sved_system_settings'
const KEY_CUSTOMERS = 'sved_customers'
const KEY_CHECKLIST = 'sved_checklist_template'
const KEY_CATEGORY = 'sved_category_template'
const KEY_AUDIT = 'sved_admin_audit_log'
const KEY_WORKSPACE = 'sved_workspace_config'

const DEFAULT_WORKSPACE = {
  modules: {
    calendar: true,
    orders: true,
    customers: true,
    workers: true,
    optimization: true
  },
  widgets: {
    quickNotes: true,
    chat: true,
    alarm: true
  },
  mapDefaultOpen: false
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch (_e) {
    return fallback
  }
}

function systemKeyFor(companyId) {
  const suffix = String(companyId || 'global').trim() || 'global'
  return `${KEY_SYSTEM}_${suffix}`
}

function prettyPermissionName(key) {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (s) => s.toUpperCase())
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString()
  } catch (_e) {
    return '-'
  }
}

function normalizeChecklistTemplate(raw) {
  const source = Array.isArray(raw) ? raw : ['Ujitja', 'Pastrimi', 'Kontroll']
  return source.map((item, idx) => {
    if (item && typeof item === 'object') {
      return {
        id: item.id || `chk_${Date.now()}_${idx}`,
        text: String(item.text || item.label || `Checklist ${idx + 1}`),
        color: String(item.color || '#2e84d8'),
        icon: String(item.icon || '')
      }
    }
    return {
      id: `chk_${Date.now()}_${idx}`,
      text: String(item || `Checklist ${idx + 1}`),
      color: '#2e84d8',
      icon: ''
    }
  })
}

function normalizeCategoryTemplate(raw) {
  const source = Array.isArray(raw) ? raw : ['Installation', 'Delivery', 'Service', 'Inspection', 'Repair']
  return source.map((item, idx) => {
    if (item && typeof item === 'object') {
      return {
        id: item.id || `cat_${Date.now()}_${idx}`,
        name: String(item.name || item.text || `Category ${idx + 1}`),
        color: String(item.color || '#4caf50'),
        icon: String(item.icon || '')
      }
    }
    return {
      id: `cat_${Date.now()}_${idx}`,
      name: String(item || `Category ${idx + 1}`),
      color: '#4caf50',
      icon: ''
    }
  })
}

function normalizeWorkspaceConfig(raw) {
  const src = raw || {}
  const srcModules = { ...(src.modules || {}) }
  delete srcModules.map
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

export default function AdminPanel({ onClose }) {
  const {
    users,
    current,
    companies,
    activeCompany,
    setActiveCompany,
    adminInvites,
    rolePermissions,
    addUser,
    removeUser,
    updateUser,
    setUserPermission,
    setRolePermission,
    applyRoleDefaultsToUser,
    addCompany,
    updateCompany,
    removeCompany,
    createCompanyAdmin,
    createCompanyAdminInvite,
    revokeCompanyAdminInvite,
    permissionKeys
  } = useAuth()

  const [tab, setTab] = useState('users')
  const [msg, setMsg] = useState(null)
  const [auditLog, setAuditLog] = useState(() => {
    const data = readScopedJson(KEY_AUDIT, [])
    return Array.isArray(data) ? data : []
  })
  const [auditSearch, setAuditSearch] = useState('')
  const [auditActionFilter, setAuditActionFilter] = useState('all')
  const [auditActorFilter, setAuditActorFilter] = useState('all')
  const [auditFrom, setAuditFrom] = useState('')
  const [auditTo, setAuditTo] = useState('')
  const [platformAudit, setPlatformAudit] = useState(() => {
    try {
      const raw = localStorage.getItem('sved_platform_audit')
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed : []
    } catch (_e) {
      return []
    }
  })

  const [newUser, setNewUser] = useState({
    username: '',
    password: '',
    phone: '',
    profession: '',
    platform: 'web',
    companyId: activeCompany?.id || ''
  })

  const companyScopedUsers = useMemo(() => {
    if (current?.role === 'superadmin') return users
    const cid = activeCompany?.id || current?.companyId
    return users.filter((u) => u.companyId === cid)
  }, [users, current, activeCompany])

  const selectableCompanies = useMemo(() => {
    if (current?.role === 'superadmin') return companies
    return companies.filter((c) => c.id === (current?.companyId || activeCompany?.id))
  }, [companies, current, activeCompany])

  const [editUserName, setEditUserName] = useState('')
  const selectedUser = useMemo(() => companyScopedUsers.find((u) => u.username === editUserName) || null, [companyScopedUsers, editUserName])
  const [editDraft, setEditDraft] = useState({ username: '', password: '', role: 'user', phone: '', profession: '', platform: 'web' })

  const [systemSettings, setSystemSettings] = useState(() =>
    readJson(systemKeyFor(activeCompany?.id), {
      companyName: 'JLB',
      companyLogo: activeCompany?.logoUrl || '/logo.svg',
      orgNo: activeCompany?.orgNo || '',
      companyEmail: activeCompany?.email || '',
      companyPhone: activeCompany?.phone || '',
      companyAddress: activeCompany?.address || '',
      domain: activeCompany?.website || '',
      themePrimary: '#11c56b',
      themeSecondary: '#123327',
      invoiceHeader: `${activeCompany?.name || 'JLB'} - Service Report`,
      emailFooter: `Best regards,\n${activeCompany?.name || 'JLB'}`,
      timezone: 'Europe/Stockholm',
      language: 'sv-SE',
      maintenanceMode: false,
      allowImports: true,
      requireStrongPasswords: false
    })
  )

  const [newCompany, setNewCompany] = useState({
    id: '',
    name: '',
    logoUrl: '/logo.svg',
    orgNo: '',
    email: '',
    phone: '',
    address: '',
    website: ''
  })

  const [companyEditId, setCompanyEditId] = useState('')
  const companyDraft = useMemo(() => companies.find((c) => c.id === companyEditId) || null, [companies, companyEditId])
  const [inviteDraft, setInviteDraft] = useState({ companyId: activeCompany?.id || '', email: '', username: '' })
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [onboardingStep, setOnboardingStep] = useState(1)
  const [onboarding, setOnboarding] = useState({
    companyId: activeCompany?.id || '',
    companyName: activeCompany?.name || '',
    companyLogo: activeCompany?.logoUrl || '/logo.svg',
    adminUsername: '',
    adminPassword: '',
    themePrimary: '#11c56b',
    themeSecondary: '#123327'
  })
  const [workspaceDraft, setWorkspaceDraft] = useState(() => normalizeWorkspaceConfig(readScopedJson(KEY_WORKSPACE, DEFAULT_WORKSPACE)))

  const [customers, setCustomers] = useState(() => {
    const data = readScopedJson(KEY_CUSTOMERS, [])
    return Array.isArray(data) ? data : []
  })
  const [clientSearch, setClientSearch] = useState('')
  const [newClient, setNewClient] = useState({ name: '', phone: '', email: '', address: '' })
  const [checklistTemplate, setChecklistTemplate] = useState(() => normalizeChecklistTemplate(readScopedJson(KEY_CHECKLIST, [])))
  const [categoryTemplate, setCategoryTemplate] = useState(() => normalizeCategoryTemplate(readScopedJson(KEY_CATEGORY, [])))
  const [dragChecklistId, setDragChecklistId] = useState('')
  const [dragCategoryId, setDragCategoryId] = useState('')

  useEffect(() => {
    if (!editUserName && companyScopedUsers.length > 0) setEditUserName(companyScopedUsers[0].username)
    if (editUserName && !companyScopedUsers.some((u) => u.username === editUserName)) {
      setEditUserName(companyScopedUsers[0]?.username || '')
    }
  }, [companyScopedUsers, editUserName])

  useEffect(() => {
    setNewUser((prev) => ({ ...prev, companyId: activeCompany?.id || prev.companyId }))
  }, [activeCompany])

  useEffect(() => {
    const nextAudit = readScopedJson(KEY_AUDIT, [])
    setAuditLog(Array.isArray(nextAudit) ? nextAudit : [])
    const nextCustomers = readScopedJson(KEY_CUSTOMERS, [])
    setCustomers(Array.isArray(nextCustomers) ? nextCustomers : [])
    setChecklistTemplate(normalizeChecklistTemplate(readScopedJson(KEY_CHECKLIST, [])))
    setCategoryTemplate(normalizeCategoryTemplate(readScopedJson(KEY_CATEGORY, [])))
    setWorkspaceDraft(normalizeWorkspaceConfig(readScopedJson(KEY_WORKSPACE, DEFAULT_WORKSPACE)))
  }, [activeCompany])

  useEffect(() => {
    function refreshPlatformAudit() {
      try {
        const raw = localStorage.getItem('sved_platform_audit')
        const parsed = raw ? JSON.parse(raw) : []
        setPlatformAudit(Array.isArray(parsed) ? parsed : [])
      } catch (_e) {
        setPlatformAudit([])
      }
    }
    refreshPlatformAudit()
    window.addEventListener('focus', refreshPlatformAudit)
    window.addEventListener('storage', refreshPlatformAudit)
    return () => {
      window.removeEventListener('focus', refreshPlatformAudit)
      window.removeEventListener('storage', refreshPlatformAudit)
    }
  }, [])

  useEffect(() => {
    const next = readJson(systemKeyFor(activeCompany?.id), {
      companyName: activeCompany?.name || 'JLB',
      companyLogo: activeCompany?.logoUrl || '/logo.svg',
      orgNo: activeCompany?.orgNo || '',
      companyEmail: activeCompany?.email || '',
      companyPhone: activeCompany?.phone || '',
      companyAddress: activeCompany?.address || '',
      domain: activeCompany?.website || '',
      themePrimary: '#11c56b',
      themeSecondary: '#123327',
      invoiceHeader: `${activeCompany?.name || 'JLB'} - Service Report`,
      emailFooter: `Best regards,\n${activeCompany?.name || 'JLB'}`,
      timezone: 'Europe/Stockholm',
      language: 'sv-SE',
      maintenanceMode: false,
      allowImports: true,
      requireStrongPasswords: false
    })
    setSystemSettings(next)
  }, [activeCompany])

  useEffect(() => {
    if (!companyEditId && companies.length > 0) setCompanyEditId(companies[0].id)
  }, [companies, companyEditId])

  useEffect(() => {
    if (!selectedUser) return
    setEditDraft({
      username: selectedUser.username,
      password: selectedUser.password,
      role: selectedUser.role,
      phone: selectedUser.phone || '',
      profession: selectedUser.profession || '',
      platform: selectedUser.platform || 'web'
    })
  }, [selectedUser])

  function pushAudit(action, details) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      when: new Date().toISOString(),
      who: current?.username || 'system',
      action,
      details: details || ''
    }
    const next = [entry, ...auditLog].slice(0, 500)
    setAuditLog(next)
    writeScopedJson(KEY_AUDIT, next)
  }

  function notify(type, text) {
    setMsg({ type, text })
  }

  function saveSystemSettings() {
    const k = systemKeyFor(activeCompany?.id)
    localStorage.setItem(k, JSON.stringify(systemSettings))
    if (activeCompany?.id) {
      updateCompany(activeCompany.id, {
        name: systemSettings.companyName,
        logoUrl: systemSettings.companyLogo,
        orgNo: systemSettings.orgNo,
        email: systemSettings.companyEmail,
        phone: systemSettings.companyPhone,
        address: systemSettings.companyAddress,
        website: systemSettings.domain
      })
    }
    pushAudit('SYSTEM_SETTINGS_UPDATED', `${activeCompany?.id || 'global'} core settings saved`)
    notify('ok', 'System settings saved.')
  }

  function addClient(e) {
    e.preventDefault()
    const name = String(newClient.name || '').trim()
    if (!name) return

    const next = [
      ...customers,
      {
        id: Math.max(0, ...customers.map((c) => Number(c.id) || 0)) + 1,
        name,
        phone: String(newClient.phone || '').trim(),
        email: String(newClient.email || '').trim(),
        address: String(newClient.address || '').trim(),
        orders: 0,
        totalSpent: 0,
        lastOrder: new Date().toISOString().slice(0, 10)
      }
    ]
    setCustomers(next)
    writeScopedJson(KEY_CUSTOMERS, next)
    pushAudit('CLIENT_ADDED', name)
    setNewClient({ name: '', phone: '', email: '', address: '' })
    notify('ok', 'Client added.')
  }

  function deleteClient(id) {
    const target = customers.find((c) => c.id === id)
    const next = customers.filter((c) => c.id !== id)
    setCustomers(next)
    writeScopedJson(KEY_CUSTOMERS, next)
    pushAudit('CLIENT_DELETED', target?.name || String(id))
    notify('ok', 'Client deleted.')
  }

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) => {
      const hay = `${c.name || ''} ${c.email || ''} ${c.phone || ''} ${c.address || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [customers, clientSearch])

  const auditActors = useMemo(() => Array.from(new Set(auditLog.map((x) => x.who).filter(Boolean))), [auditLog])
  const auditActions = useMemo(() => Array.from(new Set(auditLog.map((x) => x.action).filter(Boolean))), [auditLog])

  const filteredAuditLog = useMemo(() => {
    const q = auditSearch.trim().toLowerCase()
    return auditLog.filter((entry) => {
      if (auditActorFilter !== 'all' && entry.who !== auditActorFilter) return false
      if (auditActionFilter !== 'all' && entry.action !== auditActionFilter) return false
      const whenDay = String(entry.when || '').slice(0, 10)
      if (auditFrom && whenDay < auditFrom) return false
      if (auditTo && whenDay > auditTo) return false
      if (!q) return true
      const hay = `${entry.who || ''} ${entry.action || ''} ${entry.details || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [auditLog, auditSearch, auditActorFilter, auditActionFilter, auditFrom, auditTo])

  const superStats = useMemo(() => {
    const companyCount = companies.length
    const userCount = users.length
    const adminCount = users.filter((u) => u.role === 'admin').length
    const pendingInvites = (adminInvites || []).filter((i) => i.status === 'pending').length
    const byCompany = companies.map((c) => {
      const companyUsers = users.filter((u) => u.companyId === c.id)
      const hasAdmin = companyUsers.some((u) => u.role === 'admin')
      const orders = readScopedJson('sved_orders', [], c.id)
      return {
        id: c.id,
        name: c.name,
        users: companyUsers.length,
        hasAdmin,
        orders: Array.isArray(orders) ? orders.length : 0
      }
    })
    return { companyCount, userCount, adminCount, pendingInvites, byCompany }
  }, [companies, users, adminInvites])

  function exportAuditJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      count: filteredAuditLog.length,
      records: filteredAuditLog
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  function exportAuditCsv() {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = [
      ['when', 'who', 'action', 'details'].map(esc).join(',')
    ]
    filteredAuditLog.forEach((r) => {
      lines.push([r.when, r.who, r.action, r.details].map(esc).join(','))
    })
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  function saveChecklistTemplate(next) {
    setChecklistTemplate(next)
    writeScopedJson(KEY_CHECKLIST, next)
    pushAudit('CHECKLIST_TEMPLATE_UPDATED', `items=${next.length}`)
    notify('ok', 'Checklist template saved.')
  }

  function saveCategoryTemplate(next) {
    setCategoryTemplate(next)
    writeScopedJson(KEY_CATEGORY, next)
    pushAudit('CATEGORY_TEMPLATE_UPDATED', `items=${next.length}`)
    notify('ok', 'Category template saved.')
  }

  function moveById(list, dragId, targetId) {
    const from = list.findIndex((x) => x.id === dragId)
    const to = list.findIndex((x) => x.id === targetId)
    if (from < 0 || to < 0 || from === to) return list
    const next = [...list]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    return next
  }

  function isImageUrl(value) {
    const v = String(value || '').trim().toLowerCase()
    return v.startsWith('http://') || v.startsWith('https://') || v.startsWith('data:image/')
  }

  const canEditWorkspace = current?.role === 'admin' || current?.role === 'superadmin'

  function saveWorkspaceSettings() {
    if (!canEditWorkspace) {
      notify('error', 'Only company admin or superadmin can change workspace settings.')
      return
    }
    const next = normalizeWorkspaceConfig({
      ...workspaceDraft,
      mapDefaultOpen: false
    })
    setWorkspaceDraft(next)
    writeScopedJson(KEY_WORKSPACE, next)
    pushAudit('WORKSPACE_SETTINGS_UPDATED', `${activeCompany?.id || 'global'} modules/widgets updated`)
    notify('ok', 'Workspace settings saved for active company.')
  }

  return (
    <div className="modal">
      <div className="modal-content admin-panel" style={{ width: '96vw', maxWidth: 1500, minHeight: '86vh', maxHeight: '94vh' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h3>Admin Panel - ERP Control Center</h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: '#315675' }}>Multi-company mode ({activeCompany?.name || 'N/A'})</span>
            <button onClick={onClose}>Close</button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {current?.role === 'superadmin' && <button className="secondary" onClick={() => setTab('superadmin')}>Superadmin</button>}
          <button className="secondary" onClick={() => setTab('users')}>Users</button>
          <button className="secondary" onClick={() => setTab('access')}>Access Control</button>
          <button className="secondary" onClick={() => setTab('workspace')}>Workspace</button>
          <button className="secondary" onClick={() => setTab('companies')}>Companies</button>
          <button className="secondary" onClick={() => setTab('system')}>System Settings</button>
          <button className="secondary" onClick={() => setTab('clients')}>Clients</button>
          <button className="secondary" onClick={() => setTab('templates')}>Templates</button>
          <button className="secondary" onClick={() => setTab('tools')}>Tools & Recommendations</button>
          <button className="secondary" onClick={() => setTab('audit')}>Audit Log</button>
          {current?.role === 'superadmin' && <button className="secondary" onClick={() => setTab('platform-audit')}>Platform Audit</button>}
        </div>

        {msg && (
          <div style={{ marginTop: 8, color: msg.type === 'error' ? '#9e2222' : '#1f7a35', fontSize: 13 }}>
            {msg.text}
          </div>
        )}

        {tab === 'superadmin' && current?.role === 'superadmin' && (
          <section style={{ marginTop: 10 }}>
            <h4>Superadmin Dashboard</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(140px, 1fr))', gap: 8, marginBottom: 10 }}>
              <div className="erp-orders-kpi"><span>Companies</span><strong>{superStats.companyCount}</strong></div>
              <div className="erp-orders-kpi"><span>Total Users</span><strong>{superStats.userCount}</strong></div>
              <div className="erp-orders-kpi"><span>Company Admins</span><strong>{superStats.adminCount}</strong></div>
              <div className="erp-orders-kpi"><span>Pending Invites</span><strong>{superStats.pendingInvites}</strong></div>
            </div>

            <div style={{ maxHeight: 360, overflow: 'auto', border: '1px solid #d0e2f4', borderRadius: 8 }}>
              <table>
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Users</th>
                    <th>Admin</th>
                    <th>Orders</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {superStats.byCompany.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name} ({row.id})</td>
                      <td>{row.users}</td>
                      <td>{row.hasAdmin ? 'Yes' : 'Missing'}</td>
                      <td>{row.orders}</td>
                      <td><button onClick={() => { setActiveCompany(row.id); setTab('companies') }}>Manage</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'users' && (
          <section style={{ marginTop: 10 }}>
            <h4>User Management</h4>
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr .8fr', gap: 12 }}>
              <div>
                <h4>Existing Users</h4>
                <ul>
                  {companyScopedUsers.map((u) => (
                    <li key={u.username} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span>
                        {u.username} - {u.role} - {u.platform || 'web'} {u.phone ? `- ${u.phone}` : ''} {u.companyId ? `- ${u.companyId}` : ''}
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => setEditUserName(u.username)}>Edit</button>
                        {u.role !== 'admin' && u.role !== 'superadmin' && (
                          <button
                            onClick={() => {
                              removeUser(u.username)
                              pushAudit('USER_DELETED', u.username)
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4>Add User</h4>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    const res = addUser(
                      newUser.username.trim(),
                      newUser.password,
                      newUser.phone.trim(),
                      newUser.profession.trim(),
                      newUser.platform,
                      newUser.companyId
                    )
                    if (!res.ok) notify('error', res.error)
                    else {
                      pushAudit('USER_ADDED', newUser.username.trim())
                      notify('ok', 'User added.')
                      setNewUser({ username: '', password: '', phone: '', profession: '', platform: 'web', companyId: activeCompany?.id || '' })
                    }
                  }}
                  style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
                >
                  <input placeholder="Username" value={newUser.username} onChange={(e) => setNewUser((p) => ({ ...p, username: e.target.value }))} />
                  <input placeholder="Password" value={newUser.password} onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))} />
                  <input placeholder="Phone" value={newUser.phone} onChange={(e) => setNewUser((p) => ({ ...p, phone: e.target.value }))} />
                  <input placeholder="Profession" value={newUser.profession} onChange={(e) => setNewUser((p) => ({ ...p, profession: e.target.value }))} />
                  <select value={newUser.platform} onChange={(e) => setNewUser((p) => ({ ...p, platform: e.target.value }))}>
                    <option value="web">web</option>
                    <option value="mobile">mobile</option>
                  </select>
                  <select value={newUser.companyId} onChange={(e) => setNewUser((p) => ({ ...p, companyId: e.target.value }))}>
                    {selectableCompanies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <button type="submit">Create User</button>
                </form>
              </div>
            </div>

            {selectedUser && (
              <div style={{ marginTop: 12 }}>
                <h4>Edit User: {selectedUser.username}</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                  <input value={editDraft.username} onChange={(e) => setEditDraft((p) => ({ ...p, username: e.target.value }))} />
                  <input value={editDraft.password} onChange={(e) => setEditDraft((p) => ({ ...p, password: e.target.value }))} />
                  <select value={editDraft.role} disabled>
                    <option value="user">user</option>
                    <option value="admin">admin</option>
                    <option value="superadmin">superadmin</option>
                  </select>
                  <input value={editDraft.phone} onChange={(e) => setEditDraft((p) => ({ ...p, phone: e.target.value }))} />
                  <input value={editDraft.profession} onChange={(e) => setEditDraft((p) => ({ ...p, profession: e.target.value }))} />
                  <select value={editDraft.platform} onChange={(e) => setEditDraft((p) => ({ ...p, platform: e.target.value }))}>
                    <option value="web">web</option>
                    <option value="mobile">mobile</option>
                  </select>
                </div>
                <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => {
                      const res = updateUser(selectedUser.username, {
                        username: editDraft.username.trim(),
                        password: editDraft.password,
                        role: selectedUser.role,
                        phone: editDraft.phone.trim(),
                        profession: editDraft.profession.trim(),
                        platform: editDraft.platform,
                        companyId: selectedUser.companyId
                      })
                      if (!res.ok) notify('error', res.error)
                      else {
                        setEditUserName(editDraft.username.trim())
                        pushAudit('USER_UPDATED', `${selectedUser.username} -> ${editDraft.username.trim()}`)
                        notify('ok', 'User updated.')
                      }
                    }}
                  >
                    Save User
                  </button>
                  <button
                    onClick={() => {
                      const res = applyRoleDefaultsToUser(selectedUser.username)
                      if (!res.ok) notify('error', res.error)
                      else {
                        pushAudit('USER_PERMISSIONS_RESET', selectedUser.username)
                        notify('ok', 'Role defaults applied to user permissions.')
                      }
                    }}
                  >
                    Reset User Permissions To Role
                  </button>
                </div>
                <div style={{ marginTop: 6, fontSize: 12, color: '#5d7590' }}>
                  Company admin is unique per company. Superadmin is reserved for creator-level control.
                </div>
              </div>
            )}
          </section>
        )}

        {tab === 'access' && (
          <section style={{ marginTop: 10 }}>
            <h4>Access Control</h4>
            <p style={{ margin: '0 0 8px 0', fontSize: 13, color: '#406180' }}>
              Define role templates and override permissions per user.
            </p>

            <h4>Role Templates</h4>
            <div style={{ overflow: 'auto', border: '1px solid #d0e2f4', borderRadius: 8 }}>
              <table>
                <thead>
                  <tr>
                    <th>Permission</th>
                    <th>Admin</th>
                    <th>User</th>
                  </tr>
                </thead>
                <tbody>
                  {permissionKeys.map((perm) => (
                    <tr key={`role-${perm}`}>
                      <td>{prettyPermissionName(perm)}</td>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(rolePermissions.admin?.[perm])}
                          onChange={(e) => {
                            setRolePermission('admin', perm, e.target.checked)
                            pushAudit('ROLE_PERMISSION_UPDATED', `admin.${perm}=${e.target.checked}`)
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(rolePermissions.user?.[perm])}
                          onChange={(e) => {
                            setRolePermission('user', perm, e.target.checked)
                            pushAudit('ROLE_PERMISSION_UPDATED', `user.${perm}=${e.target.checked}`)
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h4 style={{ marginTop: 10 }}>Per-User Overrides</h4>
            <div style={{ overflow: 'auto', border: '1px solid #d0e2f4', borderRadius: 8, maxHeight: 320 }}>
              <table>
                <thead>
                  <tr>
                    <th>User</th>
                    {permissionKeys.map((perm) => (
                      <th key={`head-${perm}`}>{prettyPermissionName(perm)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {companyScopedUsers.map((u) => (
                    <tr key={`user-perm-${u.username}`}>
                      <td>{u.username}</td>
                      {permissionKeys.map((perm) => (
                        <td key={`perm-${u.username}-${perm}`}>
                          <input
                            type="checkbox"
                            checked={Boolean(u.permissions?.[perm])}
                            onChange={(e) => {
                              const res = setUserPermission(u.username, perm, e.target.checked)
                              if (!res.ok) notify('error', res.error)
                              else pushAudit('USER_PERMISSION_UPDATED', `${u.username}.${perm}=${e.target.checked}`)
                            }}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'workspace' && (
          <section style={{ marginTop: 10 }}>
            <h4>Workspace Layout & Modules</h4>
            <p style={{ margin: '0 0 10px 0', fontSize: 13, color: '#406180' }}>
              Configure what this company can see on homepage: modules in navigation and right/left widgets.
            </p>

            <div style={{ marginBottom: 8, fontSize: 13, color: '#315675' }}>
              Active company: <strong>{activeCompany?.name || '-'}</strong>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={{ border: '1px solid #d0e2f4', borderRadius: 8, padding: 10 }}>
                <h4 style={{ marginTop: 0 }}>Navigation Modules</h4>
                {Object.entries(workspaceDraft.modules || {}).map(([key, val]) => (
                  <label key={`mod-${key}`} style={{ display: 'block', marginBottom: 6 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(val)}
                      disabled={!canEditWorkspace}
                      onChange={(e) => setWorkspaceDraft((prev) => ({
                        ...prev,
                        modules: { ...(prev.modules || {}), [key]: e.target.checked }
                      }))}
                    />{' '}
                    {prettyPermissionName(key)}
                  </label>
                ))}
              </div>

              <div style={{ border: '1px solid #d0e2f4', borderRadius: 8, padding: 10 }}>
                <h4 style={{ marginTop: 0 }}>Homepage Widgets</h4>
                {Object.entries(workspaceDraft.widgets || {}).map(([key, val]) => (
                  <label key={`wid-${key}`} style={{ display: 'block', marginBottom: 6 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(val)}
                      disabled={!canEditWorkspace}
                      onChange={(e) => setWorkspaceDraft((prev) => ({
                        ...prev,
                        widgets: { ...(prev.widgets || {}), [key]: e.target.checked }
                      }))}
                    />{' '}
                    {prettyPermissionName(key)}
                  </label>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
              <button onClick={saveWorkspaceSettings} disabled={!canEditWorkspace}>Save Workspace Settings</button>
              <button
                className="secondary"
                onClick={() => setWorkspaceDraft(normalizeWorkspaceConfig(DEFAULT_WORKSPACE))}
                disabled={!canEditWorkspace}
              >
                Reset To Defaults
              </button>
            </div>
          </section>
        )}

        {tab === 'system' && (
          <section style={{ marginTop: 10 }}>
            <h4>System Settings</h4>
            <div style={{ marginBottom: 8, fontSize: 13, color: '#315675' }}>
              Active company: <strong>{activeCompany?.name || '-'}</strong>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label>
                Company Name
                <input
                  value={systemSettings.companyName}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, companyName: e.target.value }))}
                />
              </label>
              <label>
                Company Logo URL
                <input
                  value={systemSettings.companyLogo || ''}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, companyLogo: e.target.value }))}
                />
              </label>
              <label>
                Org Number
                <input
                  value={systemSettings.orgNo || ''}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, orgNo: e.target.value }))}
                />
              </label>
              <label>
                Company Email
                <input
                  value={systemSettings.companyEmail || ''}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, companyEmail: e.target.value }))}
                />
              </label>
              <label>
                Company Phone
                <input
                  value={systemSettings.companyPhone || ''}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, companyPhone: e.target.value }))}
                />
              </label>
              <label>
                Company Address
                <input
                  value={systemSettings.companyAddress || ''}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, companyAddress: e.target.value }))}
                />
              </label>
              <label>
                Domain / Website
                <input
                  value={systemSettings.domain || ''}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, domain: e.target.value }))}
                />
              </label>
              <label>
                Theme Primary
                <input
                  type="color"
                  value={systemSettings.themePrimary || '#11c56b'}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, themePrimary: e.target.value }))}
                />
              </label>
              <label>
                Theme Secondary
                <input
                  type="color"
                  value={systemSettings.themeSecondary || '#123327'}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, themeSecondary: e.target.value }))}
                />
              </label>
              <label>
                Invoice Header
                <input
                  value={systemSettings.invoiceHeader || ''}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, invoiceHeader: e.target.value }))}
                />
              </label>
              <label>
                Email Footer
                <textarea
                  value={systemSettings.emailFooter || ''}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, emailFooter: e.target.value }))}
                  style={{ width: '100%', minHeight: 74 }}
                />
              </label>
              <label>
                Timezone
                <input
                  value={systemSettings.timezone}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, timezone: e.target.value }))}
                />
              </label>
              <label>
                Language
                <input
                  value={systemSettings.language}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, language: e.target.value }))}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={Boolean(systemSettings.maintenanceMode)}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, maintenanceMode: e.target.checked }))}
                />
                Maintenance Mode
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={Boolean(systemSettings.allowImports)}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, allowImports: e.target.checked }))}
                />
                Allow CSV/XLS imports
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={Boolean(systemSettings.requireStrongPasswords)}
                  onChange={(e) => setSystemSettings((p) => ({ ...p, requireStrongPasswords: e.target.checked }))}
                />
                Require strong passwords
              </label>
            </div>

            <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
              <button onClick={saveSystemSettings}>Save System Settings</button>
              <button
                onClick={() => {
                  const backup = {
                    users: readJson('sved_users', []),
                    currentUser: readJson('sved_currentUser', null),
                    rolePermissions: readJson('sved_role_permissions', {}),
                    customers: readScopedJson('sved_customers', []),
                    orders: readScopedJson('sved_orders', []),
                    systemSettings,
                    auditLog,
                    activeCompany: activeCompany?.id || '',
                    exportedAt: new Date().toISOString()
                  }
                  writeScopedJson('sved_last_backup', backup)
                  pushAudit('BACKUP_EXPORTED', 'Saved to sved_last_backup')
                  notify('ok', `Backup snapshot saved to localStorage key: ${scopedKey('sved_last_backup')}`)
                }}
              >
                Create Backup Snapshot
              </button>
            </div>
          </section>
        )}

        {tab === 'companies' && (
          <section style={{ marginTop: 10 }}>
            <h4>Company Management (Multi-tenant)</h4>
            {current?.role !== 'superadmin' && (
              <div style={{ marginBottom: 10, padding: '10px 12px', border: '1px solid #f0d28e', background: '#fff7de', borderRadius: 8, color: '#6c4e10', fontSize: 13 }}>
                Only superadmin can create/delete companies. Login with <strong>creator</strong> account.
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <h4>Existing Companies</h4>
                <ul>
                  {companies.map((c) => (
                    <li key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span>{c.name} ({c.id})</span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => { setCompanyEditId(c.id); setActiveCompany(c.id) }}>Open</button>
                        {companies.length > 1 && current?.role === 'superadmin' && (
                          <button onClick={() => {
                            const res = removeCompany(c.id)
                            if (!res.ok) notify('error', res.error)
                            else {
                              pushAudit('COMPANY_DELETED', `${c.name} (${c.id})`)
                              notify('ok', 'Company deleted.')
                            }
                          }}>Delete</button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4>Add Company</h4>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (current?.role !== 'superadmin') {
                      notify('error', 'Only superadmin can create companies')
                      return
                    }
                    const res = addCompany(newCompany)
                    if (!res.ok) notify('error', res.error)
                    else {
                      pushAudit('COMPANY_ADDED', `${newCompany.name} (${newCompany.id})`)
                      notify('ok', 'Company added.')
                      setNewCompany({ id: '', name: '', logoUrl: '/logo.svg', orgNo: '', email: '', phone: '', address: '', website: '' })
                    }
                  }}
                  style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
                >
                  <input placeholder="Company ID" value={newCompany.id} onChange={(e) => setNewCompany((p) => ({ ...p, id: e.target.value }))} />
                  <input placeholder="Company Name" value={newCompany.name} onChange={(e) => setNewCompany((p) => ({ ...p, name: e.target.value }))} />
                  <input placeholder="Logo URL" value={newCompany.logoUrl} onChange={(e) => setNewCompany((p) => ({ ...p, logoUrl: e.target.value }))} />
                  <input placeholder="Org Number" value={newCompany.orgNo} onChange={(e) => setNewCompany((p) => ({ ...p, orgNo: e.target.value }))} />
                  <input placeholder="Email" value={newCompany.email} onChange={(e) => setNewCompany((p) => ({ ...p, email: e.target.value }))} />
                  <input placeholder="Phone" value={newCompany.phone} onChange={(e) => setNewCompany((p) => ({ ...p, phone: e.target.value }))} />
                  <input placeholder="Address" value={newCompany.address} onChange={(e) => setNewCompany((p) => ({ ...p, address: e.target.value }))} />
                  <input placeholder="Website" value={newCompany.website} onChange={(e) => setNewCompany((p) => ({ ...p, website: e.target.value }))} />
                  <button type="submit" disabled={current?.role !== 'superadmin'}>Create Company</button>
                </form>
              </div>
            </div>

            {companyDraft && (
              <div style={{ marginTop: 12 }}>
                <h4>Edit Company: {companyDraft.name}</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input value={companyDraft.name} onChange={(e) => updateCompany(companyDraft.id, { name: e.target.value })} disabled={current?.role !== 'superadmin'} />
                  <input value={companyDraft.logoUrl || ''} onChange={(e) => updateCompany(companyDraft.id, { logoUrl: e.target.value })} disabled={current?.role !== 'superadmin'} />
                  <input value={companyDraft.orgNo || ''} onChange={(e) => updateCompany(companyDraft.id, { orgNo: e.target.value })} disabled={current?.role !== 'superadmin'} />
                  <input value={companyDraft.email || ''} onChange={(e) => updateCompany(companyDraft.id, { email: e.target.value })} disabled={current?.role !== 'superadmin'} />
                  <input value={companyDraft.phone || ''} onChange={(e) => updateCompany(companyDraft.id, { phone: e.target.value })} disabled={current?.role !== 'superadmin'} />
                  <input value={companyDraft.address || ''} onChange={(e) => updateCompany(companyDraft.id, { address: e.target.value })} disabled={current?.role !== 'superadmin'} />
                </div>
              </div>
            )}

            <div style={{ marginTop: 14, borderTop: '1px solid #d7e4f4', paddingTop: 10 }}>
              <h4>Invite Company Admin</h4>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const res = createCompanyAdminInvite(inviteDraft.companyId, inviteDraft.email, inviteDraft.username)
                  if (!res.ok) {
                    notify('error', res.error)
                    return
                  }
                  const link = `${window.location.origin}${window.location.pathname}?inviteToken=${encodeURIComponent(res.invite.token)}`
                  navigator.clipboard?.writeText(link)
                  if (inviteDraft.email.trim()) {
                    const subject = `Admin invite - ${inviteDraft.companyId}`
                    const text = [
                      `You are invited as Company Admin for ${inviteDraft.companyId}.`,
                      `Username: ${res.invite.username}`,
                      `Temporary password: ${res.invite.tempPassword}`,
                      '',
                      `Accept invite: ${link}`,
                      'This invite is valid for 7 days.'
                    ].join('\n')
                    await sendEmail({ to: inviteDraft.email.trim(), subject, text })
                  }
                  pushAudit('COMPANY_ADMIN_INVITED', `${inviteDraft.companyId} -> ${inviteDraft.email || inviteDraft.username}`)
                  notify('ok', `Invite link copied. Temp password: ${res.invite.tempPassword}`)
                  setInviteDraft((p) => ({ ...p, email: '', username: '' }))
                }}
                style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8 }}
              >
                <select value={inviteDraft.companyId} onChange={(e) => setInviteDraft((p) => ({ ...p, companyId: e.target.value }))}>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input placeholder="Admin email" value={inviteDraft.email} onChange={(e) => setInviteDraft((p) => ({ ...p, email: e.target.value }))} />
                <input placeholder="Username (optional)" value={inviteDraft.username} onChange={(e) => setInviteDraft((p) => ({ ...p, username: e.target.value }))} />
                <button type="submit" disabled={current?.role !== 'superadmin'}>Create Invite</button>
              </form>

              <div style={{ marginTop: 8, maxHeight: 180, overflow: 'auto', border: '1px solid #d0e2f4', borderRadius: 8 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>Username</th>
                      <th>Email</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(adminInvites || []).slice(0, 50).map((i) => (
                      <tr key={i.id}>
                        <td>{i.companyId}</td>
                        <td>{i.username}</td>
                        <td>{i.email || '-'}</td>
                        <td>{i.status}</td>
                        <td>
                          <button onClick={() => {
                            const link = `${window.location.origin}${window.location.pathname}?inviteToken=${encodeURIComponent(i.token)}`
                            navigator.clipboard?.writeText(link)
                            notify('ok', 'Invite link copied')
                          }}>Copy Link</button>
                          {i.status === 'pending' && <button onClick={() => revokeCompanyAdminInvite(i.token)} style={{ marginLeft: 6 }}>Revoke</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ marginTop: 14, borderTop: '1px solid #d7e4f4', paddingTop: 10 }}>
              <h4>Company Onboarding Wizard</h4>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button onClick={() => { setOnboardingOpen(true); setOnboardingStep(1) }}>Start Onboarding</button>
                <span style={{ fontSize: 12, color: '#4d6881' }}>5-min setup: company profile, admin account, theme defaults</span>
              </div>
            </div>

            {onboardingOpen && (
              <div className="modal" style={{ zIndex: 2000 }}>
                <div className="modal-content" style={{ maxWidth: 760 }}>
                  <h3>Onboarding Wizard - Step {onboardingStep}/3</h3>

                  {onboardingStep === 1 && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <select value={onboarding.companyId} onChange={(e) => {
                        const c = companies.find((x) => x.id === e.target.value)
                        setOnboarding((p) => ({ ...p, companyId: e.target.value, companyName: c?.name || '', companyLogo: c?.logoUrl || '/logo.svg' }))
                      }}>
                        {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      <input value={onboarding.companyName} onChange={(e) => setOnboarding((p) => ({ ...p, companyName: e.target.value }))} placeholder="Company name" />
                      <input value={onboarding.companyLogo} onChange={(e) => setOnboarding((p) => ({ ...p, companyLogo: e.target.value }))} placeholder="Logo URL" />
                      <div />
                    </div>
                  )}

                  {onboardingStep === 2 && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <input value={onboarding.adminUsername} onChange={(e) => setOnboarding((p) => ({ ...p, adminUsername: e.target.value }))} placeholder="Company admin username" />
                      <input value={onboarding.adminPassword} onChange={(e) => setOnboarding((p) => ({ ...p, adminPassword: e.target.value }))} placeholder="Company admin password" />
                    </div>
                  )}

                  {onboardingStep === 3 && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <label>Primary color<input type="color" value={onboarding.themePrimary} onChange={(e) => setOnboarding((p) => ({ ...p, themePrimary: e.target.value }))} /></label>
                      <label>Secondary color<input type="color" value={onboarding.themeSecondary} onChange={(e) => setOnboarding((p) => ({ ...p, themeSecondary: e.target.value }))} /></label>
                    </div>
                  )}

                  <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between' }}>
                    <button onClick={() => setOnboardingOpen(false)}>Cancel</button>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {onboardingStep > 1 && <button onClick={() => setOnboardingStep((s) => s - 1)}>Back</button>}
                      {onboardingStep < 3 && <button onClick={() => setOnboardingStep((s) => s + 1)}>Next</button>}
                      {onboardingStep === 3 && (
                        <button onClick={() => {
                          const companyId = onboarding.companyId
                          updateCompany(companyId, { name: onboarding.companyName, logoUrl: onboarding.companyLogo })
                          const sys = readJson(systemKeyFor(companyId), {})
                          localStorage.setItem(systemKeyFor(companyId), JSON.stringify({
                            ...sys,
                            companyName: onboarding.companyName,
                            companyLogo: onboarding.companyLogo,
                            themePrimary: onboarding.themePrimary,
                            themeSecondary: onboarding.themeSecondary,
                            invoiceHeader: `${onboarding.companyName} - Service Report`,
                            emailFooter: `Best regards,\n${onboarding.companyName}`
                          }))
                          if (onboarding.adminUsername.trim() && onboarding.adminPassword.trim()) {
                            const res = createCompanyAdmin(companyId, onboarding.adminUsername.trim(), onboarding.adminPassword.trim())
                            if (!res.ok) {
                              notify('error', res.error)
                              return
                            }
                          }
                          pushAudit('COMPANY_ONBOARDED', `${companyId} configured`)
                          notify('ok', 'Onboarding completed.')
                          setOnboardingOpen(false)
                        }}>Finish</button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {tab === 'clients' && (
          <section style={{ marginTop: 10 }}>
            <h4>Client Administration</h4>
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <input
                placeholder="Search clients..."
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                style={{ flex: 1 }}
              />
              <span style={{ alignSelf: 'center', fontSize: 13, color: '#4f6c86' }}>
                Total: {customers.length}
              </span>
            </div>

            <form onSubmit={addClient} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr auto', gap: 8, marginBottom: 10 }}>
              <input placeholder="Name" value={newClient.name} onChange={(e) => setNewClient((p) => ({ ...p, name: e.target.value }))} />
              <input placeholder="Phone" value={newClient.phone} onChange={(e) => setNewClient((p) => ({ ...p, phone: e.target.value }))} />
              <input placeholder="Email" value={newClient.email} onChange={(e) => setNewClient((p) => ({ ...p, email: e.target.value }))} />
              <input placeholder="Address" value={newClient.address} onChange={(e) => setNewClient((p) => ({ ...p, address: e.target.value }))} />
              <button type="submit">Add Client</button>
            </form>

            <div style={{ maxHeight: 320, overflow: 'auto', border: '1px solid #d0e2f4', borderRadius: 8 }}>
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Address</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredClients.map((c) => (
                    <tr key={`client-${c.id}`}>
                      <td>{c.name || '-'}</td>
                      <td>{c.phone || '-'}</td>
                      <td>{c.email || '-'}</td>
                      <td>{c.address || '-'}</td>
                      <td>
                        <button onClick={() => deleteClient(c.id)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'templates' && (
          <section style={{ marginTop: 10 }}>
            <h4>Checklist Template & Order Categories</h4>
            <p style={{ margin: '0 0 8px 0', fontSize: 13, color: '#406180' }}>
              Admin can add/edit/delete text, color and icon/image URL.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <h4>Checklist Template</h4>
                <div style={{ maxHeight: 340, overflow: 'auto', border: '1px solid #d0e2f4', borderRadius: 8, padding: 8 }}>
                  {checklistTemplate.map((item, idx) => (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDragChecklistId(item.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        setChecklistTemplate((prev) => moveById(prev, dragChecklistId, item.id))
                        setDragChecklistId('')
                      }}
                      style={{ display: 'grid', gridTemplateColumns: '28px 1fr 110px 1fr 170px auto', gap: 6, marginBottom: 6, alignItems: 'center' }}
                    >
                      <div title="Drag to reorder" style={{ cursor: 'grab', textAlign: 'center', color: '#6a7f98' }}>::</div>
                      <input
                        value={item.text}
                        placeholder="Text"
                        onChange={(e) => {
                          const next = [...checklistTemplate]
                          next[idx] = { ...next[idx], text: e.target.value }
                          setChecklistTemplate(next)
                        }}
                      />
                      <input
                        type="color"
                        value={item.color || '#2e84d8'}
                        onChange={(e) => {
                          const next = [...checklistTemplate]
                          next[idx] = { ...next[idx], color: e.target.value }
                          setChecklistTemplate(next)
                        }}
                      />
                      <input
                        value={item.icon || ''}
                        placeholder="Icon or image URL"
                        onChange={(e) => {
                          const next = [...checklistTemplate]
                          next[idx] = { ...next[idx], icon: e.target.value }
                          setChecklistTemplate(next)
                        }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px dashed #c7d6e6', borderRadius: 6, padding: '4px 6px', background: '#f8fbff' }}>
                        <span style={{ width: 18, height: 18, borderRadius: 4, background: item.color || '#2e84d8', display: 'inline-block' }}></span>
                        {isImageUrl(item.icon) ? (
                          <img src={item.icon} alt="icon" style={{ width: 18, height: 18, objectFit: 'cover', borderRadius: 4 }} />
                        ) : (
                          <span style={{ fontSize: 14 }}>{item.icon || '•'}</span>
                        )}
                        <span style={{ fontSize: 12, color: '#355676', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.text || '-'}</span>
                      </div>
                      <button
                        onClick={() => {
                          const next = checklistTemplate.filter((_, i) => i !== idx)
                          saveChecklistTemplate(next)
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button
                    onClick={() => {
                      setChecklistTemplate((prev) => [...prev, { id: `chk_${Date.now()}`, text: 'New item', color: '#2e84d8', icon: '' }])
                    }}
                  >
                    + Add Checklist Item
                  </button>
                  <button onClick={() => saveChecklistTemplate(checklistTemplate)}>Save Checklist</button>
                </div>
              </div>

              <div>
                <h4>Order Categories</h4>
                <div style={{ maxHeight: 340, overflow: 'auto', border: '1px solid #d0e2f4', borderRadius: 8, padding: 8 }}>
                  {categoryTemplate.map((item, idx) => (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDragCategoryId(item.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        setCategoryTemplate((prev) => moveById(prev, dragCategoryId, item.id))
                        setDragCategoryId('')
                      }}
                      style={{ display: 'grid', gridTemplateColumns: '28px 1fr 110px 1fr 170px auto', gap: 6, marginBottom: 6, alignItems: 'center' }}
                    >
                      <div title="Drag to reorder" style={{ cursor: 'grab', textAlign: 'center', color: '#6a7f98' }}>::</div>
                      <input
                        value={item.name}
                        placeholder="Category name"
                        onChange={(e) => {
                          const next = [...categoryTemplate]
                          next[idx] = { ...next[idx], name: e.target.value }
                          setCategoryTemplate(next)
                        }}
                      />
                      <input
                        type="color"
                        value={item.color || '#4caf50'}
                        onChange={(e) => {
                          const next = [...categoryTemplate]
                          next[idx] = { ...next[idx], color: e.target.value }
                          setCategoryTemplate(next)
                        }}
                      />
                      <input
                        value={item.icon || ''}
                        placeholder="Icon or image URL"
                        onChange={(e) => {
                          const next = [...categoryTemplate]
                          next[idx] = { ...next[idx], icon: e.target.value }
                          setCategoryTemplate(next)
                        }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px dashed #c7d6e6', borderRadius: 6, padding: '4px 6px', background: '#f8fbff' }}>
                        <span style={{ width: 18, height: 18, borderRadius: 4, background: item.color || '#4caf50', display: 'inline-block' }}></span>
                        {isImageUrl(item.icon) ? (
                          <img src={item.icon} alt="icon" style={{ width: 18, height: 18, objectFit: 'cover', borderRadius: 4 }} />
                        ) : (
                          <span style={{ fontSize: 14 }}>{item.icon || '•'}</span>
                        )}
                        <span style={{ fontSize: 12, color: '#355676', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name || '-'}</span>
                      </div>
                      <button
                        onClick={() => {
                          const next = categoryTemplate.filter((_, i) => i !== idx)
                          saveCategoryTemplate(next)
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button
                    onClick={() => {
                      setCategoryTemplate((prev) => [...prev, { id: `cat_${Date.now()}`, name: 'New category', color: '#4caf50', icon: '' }])
                    }}
                  >
                    + Add Category
                  </button>
                  <button onClick={() => saveCategoryTemplate(categoryTemplate)}>Save Categories</button>
                </div>
              </div>
            </div>
          </section>
        )}

        {tab === 'tools' && (
          <section style={{ marginTop: 10 }}>
            <h4>Tools & Recommendations</h4>
            <div style={{ fontSize: 13, color: '#3f5f7e', marginBottom: 8 }}>
              Full recommended admin checklist for production-ready ERP governance:
            </div>
            <ol style={{ marginTop: 0 }}>
              <li>Keep exactly one admin account. All others remain role=user.</li>
              <li>Set role templates first, then apply small per-user overrides.</li>
              <li>Grant write permissions only where operationally necessary.</li>
              <li>Enable read-only mode for staff who only need visibility.</li>
              <li>Use platform split: web for office, mobile for field teams.</li>
              <li>Review inactive users every month and remove stale accounts.</li>
              <li>Enforce strong passwords before go-live and rotate quarterly.</li>
              <li>Turn on maintenance mode during major data imports.</li>
              <li>Create weekly backup snapshot and test restore process.</li>
              <li>Audit log should be reviewed weekly for unusual changes.</li>
              <li>Lock high-risk modules (orders/clients) for non-managers.</li>
              <li>Document a permission matrix and onboarding checklist.</li>
            </ol>

            <div style={{ fontSize: 13, color: '#3f5f7e' }}>
              Template management is now under the <strong>Templates</strong> tab.
            </div>
          </section>
        )}

        {tab === 'audit' && (
          <section style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h4>Audit Log (who changed what, when)</h4>
              <div style={{ display:'flex', gap:8 }}>
                <button onClick={exportAuditJson}>Export JSON</button>
                <button onClick={exportAuditCsv}>Export CSV</button>
                <button
                  onClick={() => {
                    setAuditLog([])
                    writeScopedJson(KEY_AUDIT, [])
                    notify('ok', 'Audit log cleared.')
                  }}
                >
                  Clear Log
                </button>
              </div>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'1.2fr 1fr 1fr 1fr 1fr', gap:8, margin:'8px 0' }}>
              <input placeholder="Search action/details" value={auditSearch} onChange={(e) => setAuditSearch(e.target.value)} />
              <select value={auditActorFilter} onChange={(e) => setAuditActorFilter(e.target.value)}>
                <option value="all">All actors</option>
                {auditActors.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <select value={auditActionFilter} onChange={(e) => setAuditActionFilter(e.target.value)}>
                <option value="all">All actions</option>
                {auditActions.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <input type="date" value={auditFrom} onChange={(e) => setAuditFrom(e.target.value)} />
              <input type="date" value={auditTo} onChange={(e) => setAuditTo(e.target.value)} />
            </div>
            <div style={{ maxHeight: 520, overflow: 'auto', border: '1px solid #d0e2f4', borderRadius: 8 }}>
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Who</th>
                    <th>Action</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAuditLog.length === 0 && (
                    <tr>
                      <td colSpan={4}>No audit records yet.</td>
                    </tr>
                  )}
                  {filteredAuditLog.map((entry) => (
                    <tr key={entry.id}>
                      <td>{formatDate(entry.when)}</td>
                      <td>{entry.who}</td>
                      <td>{entry.action}</td>
                      <td>{entry.details || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'platform-audit' && current?.role === 'superadmin' && (
          <section style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h4>Platform Audit (Superadmin)</h4>
              <button
                onClick={() => {
                  localStorage.setItem('sved_platform_audit', JSON.stringify([]))
                  setPlatformAudit([])
                  notify('ok', 'Platform audit cleared.')
                }}
              >
                Clear Platform Audit
              </button>
            </div>

            <div style={{ maxHeight: 520, overflow: 'auto', border: '1px solid #d0e2f4', borderRadius: 8 }}>
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {platformAudit.length === 0 && (
                    <tr>
                      <td colSpan={4}>No platform audit records.</td>
                    </tr>
                  )}
                  {platformAudit.map((entry) => (
                    <tr key={entry.id}>
                      <td>{formatDate(entry.when)}</td>
                      <td>{entry.actor || '-'}</td>
                      <td>{entry.action || '-'}</td>
                      <td>{entry.details || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
