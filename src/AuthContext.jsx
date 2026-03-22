import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'

const KEY_USERS = 'sved_users'
const KEY_CURRENT = 'sved_currentUser'
const KEY_ROLE_PERMS = 'sved_role_permissions'
const KEY_COMPANIES = 'sved_companies'
const KEY_ACTIVE_COMPANY = 'sved_active_company'
const KEY_ADMIN_INVITES = 'sved_admin_invites'
const KEY_PLATFORM_AUDIT = 'sved_platform_audit'

export const PERMISSIONS = [
  'viewCalendar',
  'viewOrders',
  'viewCustomers',
  'viewWorkers',
  'viewOptimization',
  'viewMap',
  'useChat',
  'useAlarm',
  'openAdmin',
  'manageUsers',
  'manageSystem',
  'manageCustomers',
  'manageOrders',
  'manageWorkers',
  'manageOptimization',
  'manageCompanies'
]

function permissionMap(value) {
  const result = {}
  PERMISSIONS.forEach((key) => {
    result[key] = Boolean(value)
  })
  return result
}

const defaultRolePermissions = {
  superadmin: permissionMap(true),
  admin: {
    ...permissionMap(true),
    manageCompanies: false
  },
  user: {
    ...permissionMap(false),
    viewCalendar: true,
    viewOrders: true,
    viewCustomers: true,
    viewWorkers: true,
    useChat: true,
    useAlarm: true
  }
}

const defaultCompanies = [
  {
    id: 'jlb',
    name: 'JLB',
    logoUrl: '/logo.svg',
    orgNo: '',
    email: '',
    phone: '',
    address: '',
    website: ''
  }
]

function normalizePermissions(input, fallback) {
  const merged = { ...(fallback || {}), ...(input || {}) }
  const out = {}
  PERMISSIONS.forEach((key) => {
    out[key] = Boolean(merged[key])
  })
  return out
}

function normalizeCompany(input, idx = 0) {
  const name = String(input?.name || `Company ${idx + 1}`).trim()
  const safeName = name || `Company ${idx + 1}`
  const fallbackId = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `company-${idx + 1}`
  return {
    id: String(input?.id || fallbackId),
    name: safeName,
    logoUrl: String(input?.logoUrl || '/logo.svg'),
    orgNo: String(input?.orgNo || ''),
    email: String(input?.email || ''),
    phone: String(input?.phone || ''),
    address: String(input?.address || ''),
    website: String(input?.website || '')
  }
}

function normalizeUser(u, rolePerms, companies) {
  const role = u?.role === 'superadmin' ? 'superadmin' : (u?.role === 'admin' ? 'admin' : 'user')
  const firstCompanyId = companies[0]?.id || 'jlb'
  const companyId = role === 'superadmin' ? null : String(u?.companyId || firstCompanyId)
  return {
    username: String(u?.username || '').trim(),
    password: String(u?.password || ''),
    role,
    companyId,
    platform: u?.platform || 'web',
    phone: u?.phone || '',
    profession: u?.profession || '',
    permissions: normalizePermissions(u?.permissions, rolePerms[role])
  }
}

const defaultUsers = [
  {
    username: 'creator',
    password: 'creator',
    role: 'superadmin',
    companyId: null,
    platform: 'web',
    phone: '',
    profession: 'Creator',
    permissions: { ...defaultRolePermissions.superadmin }
  },
  {
    username: 'admin',
    password: 'admin',
    role: 'admin',
    companyId: 'jlb',
    platform: 'web',
    phone: '',
    profession: 'Owner',
    permissions: { ...defaultRolePermissions.admin }
  },
  {
    username: 'worker',
    password: 'worker',
    role: 'user',
    companyId: 'jlb',
    platform: 'mobile',
    phone: '',
    profession: '',
    permissions: { ...defaultRolePermissions.user }
  },
  {
    username: 'trajan',
    password: 'trajan',
    role: 'user',
    companyId: 'jlb',
    platform: 'mobile',
    phone: '',
    profession: 'Field Worker',
    permissions: { ...defaultRolePermissions.user }
  }
]

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  function appendPlatformAudit(action, details, actor = 'system') {
    try {
      const raw = localStorage.getItem(KEY_PLATFORM_AUDIT)
      const list = raw ? JSON.parse(raw) : []
      const safeList = Array.isArray(list) ? list : []
      const next = [
        {
          id: `pa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          when: new Date().toISOString(),
          actor,
          action,
          details: String(details || '')
        },
        ...safeList
      ].slice(0, 1000)
      localStorage.setItem(KEY_PLATFORM_AUDIT, JSON.stringify(next))
    } catch (_e) {}
  }

  const [companies, setCompanies] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY_COMPANIES)
      const parsed = raw ? JSON.parse(raw) : defaultCompanies
      const list = Array.isArray(parsed) && parsed.length > 0 ? parsed : defaultCompanies
      return list.map((c, idx) => normalizeCompany(c, idx))
    } catch (_e) {
      return defaultCompanies
    }
  })

  const [rolePermissions, setRolePermissions] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY_ROLE_PERMS)
      const parsed = raw ? JSON.parse(raw) : null
      if (!parsed || typeof parsed !== 'object') return defaultRolePermissions
      return {
        superadmin: normalizePermissions(parsed.superadmin, defaultRolePermissions.superadmin),
        admin: normalizePermissions(parsed.admin, defaultRolePermissions.admin),
        user: normalizePermissions(parsed.user, defaultRolePermissions.user)
      }
    } catch (_e) {
      return defaultRolePermissions
    }
  })

  const [users, setUsers] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY_USERS)
      const parsed = raw ? JSON.parse(raw) : defaultUsers
      const list = Array.isArray(parsed) ? parsed : defaultUsers
      const normalized = list.map((u) => normalizeUser(u, defaultRolePermissions, companies)).filter((u) => u.username)

      // Keep a stable field-test account available across origins (localhost/tunnel).
      if (!normalized.some((u) => u.username === 'trajan')) {
        normalized.push(normalizeUser({
          username: 'trajan',
          password: 'trajan',
          role: 'user',
          companyId: companies[0]?.id || 'jlb',
          platform: 'mobile',
          phone: '',
          profession: 'Field Worker',
          permissions: { ...defaultRolePermissions.user }
        }, defaultRolePermissions, companies))
      }

      const hasSuperadmin = normalized.some((u) => u.role === 'superadmin')
      if (hasSuperadmin) return normalized
      return [
        {
          username: 'creator',
          password: 'creator',
          role: 'superadmin',
          companyId: null,
          platform: 'web',
          phone: '',
          profession: 'Creator',
          permissions: { ...defaultRolePermissions.superadmin }
        },
        ...normalized
      ]
    } catch (_e) {
      return defaultUsers
    }
  })

  const [current, setCurrent] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY_CURRENT)
      return raw ? JSON.parse(raw) : null
    } catch (_e) {
      return null
    }
  })

  const [activeCompanyId, setActiveCompanyIdState] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY_ACTIVE_COMPANY)
      return raw || companies[0]?.id || 'jlb'
    } catch (_e) {
      return companies[0]?.id || 'jlb'
    }
  })

  const [adminInvites, setAdminInvites] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY_ADMIN_INVITES)
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed : []
    } catch (_e) {
      return []
    }
  })

  const companyMap = useMemo(() => {
    const map = new Map()
    companies.forEach((c) => map.set(c.id, c))
    return map
  }, [companies])

  const activeCompany = useMemo(() => {
    if (current?.role === 'superadmin') {
      return companyMap.get(activeCompanyId) || companies[0] || null
    }
    return companyMap.get(current?.companyId) || null
  }, [current, activeCompanyId, companyMap, companies])

  useEffect(() => {
    localStorage.setItem(KEY_COMPANIES, JSON.stringify(companies))
  }, [companies])

  useEffect(() => {
    localStorage.setItem(KEY_USERS, JSON.stringify(users))
  }, [users])

  useEffect(() => {
    localStorage.setItem(KEY_ROLE_PERMS, JSON.stringify(rolePermissions))
  }, [rolePermissions])

  useEffect(() => {
    if (current) localStorage.setItem(KEY_CURRENT, JSON.stringify(current))
    else localStorage.removeItem(KEY_CURRENT)
  }, [current])

  useEffect(() => {
    if (activeCompanyId) localStorage.setItem(KEY_ACTIVE_COMPANY, activeCompanyId)
  }, [activeCompanyId])

  useEffect(() => {
    localStorage.setItem(KEY_ADMIN_INVITES, JSON.stringify(adminInvites))
  }, [adminInvites])

  useEffect(() => {
    setUsers((prev) => prev.map((u) => normalizeUser(u, rolePermissions, companies)))
  }, [rolePermissions, companies])

  useEffect(() => {
    if (!current?.username) return
    const fresh = users.find((u) => u.username === current.username)
    if (!fresh) {
      setCurrent(null)
      return
    }
    const nextCurrent = {
      username: fresh.username,
      role: fresh.role,
      companyId: fresh.companyId,
      platform: fresh.platform || 'web',
      permissions: normalizePermissions(fresh.permissions, rolePermissions[fresh.role])
    }
    if (JSON.stringify(nextCurrent) !== JSON.stringify(current)) {
      setCurrent(nextCurrent)
    }
  }, [users, rolePermissions, current])

  useEffect(() => {
    if (!current) return
    if (current.role === 'superadmin') return
    if (current.companyId && current.companyId !== activeCompanyId) {
      setActiveCompanyIdState(current.companyId)
    }
  }, [current, activeCompanyId])

  function companyExists(companyId) {
    if (!companyId) return false
    return companies.some((c) => c.id === companyId)
  }

  function login(username, password, companyId = '') {
    const byCredentials = users.filter((u) => u.username === username && u.password === password)
    if (byCredentials.length > 0) {
      let user = null
      const selectedCompany = String(companyId || '').trim()

      if (selectedCompany) {
        user = byCredentials.find((u) => (u.companyId || '') === selectedCompany) || null
      }

      if (!user) {
        const superUser = byCredentials.find((u) => u.role === 'superadmin')
        if (superUser) user = superUser
      }

      if (!user && byCredentials.length === 1) {
        user = byCredentials[0]
      }

      if (!user) {
        return { ok: false, error: 'Multiple accounts found. Select company.' }
      }

      const next = {
        username: user.username,
        role: user.role,
        companyId: user.companyId,
        platform: user.platform || 'web',
        permissions: normalizePermissions(user.permissions, rolePermissions[user.role])
      }
      setCurrent(next)
      if (user.role !== 'superadmin' && user.companyId) setActiveCompanyIdState(user.companyId)
      return { ok: true }
    }
    return { ok: false, error: 'Invalid credentials' }
  }

  function logout() {
    setCurrent(null)
  }

  function addCompany(input) {
    if (current?.role !== 'superadmin') return { ok: false, error: 'Only superadmin can add companies' }
    const normalized = normalizeCompany(input, companies.length)
    if (companies.some((c) => c.id === normalized.id)) {
      return { ok: false, error: 'Company id already exists' }
    }
    if (companies.some((c) => c.name.toLowerCase() === normalized.name.toLowerCase())) {
      return { ok: false, error: 'Company name already exists' }
    }
    setCompanies((prev) => [...prev, normalized])
    appendPlatformAudit('COMPANY_ADDED', `${normalized.name} (${normalized.id})`, current?.username || 'system')
    return { ok: true, company: normalized }
  }

  function updateCompany(companyId, patch) {
    if (!(current?.role === 'superadmin' || (current?.role === 'admin' && current?.companyId === companyId))) {
      return { ok: false, error: 'Not allowed to update this company' }
    }
    const exists = companies.find((c) => c.id === companyId)
    if (!exists) return { ok: false, error: 'Company not found' }

    const nextName = String(patch?.name ?? exists.name).trim()
    if (!nextName) return { ok: false, error: 'Company name required' }

    const next = companies.map((c) => {
      if (c.id !== companyId) return c
      return normalizeCompany({ ...c, ...patch, id: c.id, name: nextName })
    })
    setCompanies(next)
    appendPlatformAudit('COMPANY_UPDATED', `${companyId}`, current?.username || 'system')
    return { ok: true }
  }

  function removeCompany(companyId) {
    if (current?.role !== 'superadmin') return { ok: false, error: 'Only superadmin can remove companies' }
    if (companies.length <= 1) return { ok: false, error: 'At least one company must remain' }
    if (users.some((u) => u.companyId === companyId && u.role === 'admin')) {
      return { ok: false, error: 'Remove company admin users first' }
    }
    setUsers((prev) => prev.filter((u) => u.companyId !== companyId))
    const nextCompanies = companies.filter((c) => c.id !== companyId)
    setCompanies(nextCompanies)
    if (activeCompanyId === companyId) {
      setActiveCompanyIdState(nextCompanies[0]?.id || '')
    }
    appendPlatformAudit('COMPANY_REMOVED', `${companyId}`, current?.username || 'system')
    return { ok: true }
  }

  function setActiveCompany(companyId) {
    if (!companyExists(companyId)) return { ok: false, error: 'Company not found' }
    if (current?.role !== 'superadmin') {
      if (current?.companyId !== companyId) return { ok: false, error: 'Not allowed' }
    }
    setActiveCompanyIdState(companyId)
    return { ok: true }
  }

  function createCompanyAdmin(companyId, username, password, phone = '', profession = 'Company Admin') {
    if (current?.role !== 'superadmin') return { ok: false, error: 'Only superadmin can create company admin' }
    if (!companyExists(companyId)) return { ok: false, error: 'Company not found' }
    const existingAdmin = users.find((u) => u.role === 'admin' && u.companyId === companyId)
    if (existingAdmin) return { ok: false, error: 'Company already has an admin' }
    if (users.find((u) => u.username === username && (u.companyId || '') === companyId)) {
      return { ok: false, error: 'Username exists in this company' }
    }

    const next = [
      ...users,
      {
        username: String(username || '').trim(),
        password: String(password || ''),
        role: 'admin',
        companyId,
        phone: String(phone || ''),
        profession: String(profession || 'Company Admin'),
        platform: 'web',
        permissions: normalizePermissions(null, rolePermissions.admin)
      }
    ]
    setUsers(next)
    appendPlatformAudit('COMPANY_ADMIN_CREATED', `${companyId} -> ${username}`, current?.username || 'system')
    return { ok: true }
  }

  function createCompanyAdminInvite(companyId, email, username = '') {
    if (current?.role !== 'superadmin') return { ok: false, error: 'Only superadmin can invite company admins' }
    if (!companyExists(companyId)) return { ok: false, error: 'Company not found' }
    const existingAdmin = users.find((u) => u.role === 'admin' && u.companyId === companyId)
    if (existingAdmin) return { ok: false, error: 'Company already has an admin' }

    const cleanedUser = String(username || '').trim() || `admin_${companyId}`
    const token = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
    const tempPassword = Math.random().toString(36).slice(2, 10) + 'A1!'
    const invite = {
      id: token,
      token,
      companyId,
      email: String(email || '').trim(),
      username: cleanedUser,
      tempPassword,
      status: 'pending',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    }
    setAdminInvites((prev) => [invite, ...prev].slice(0, 200))
    appendPlatformAudit('COMPANY_ADMIN_INVITED', `${companyId} -> ${invite.email || invite.username}`, current?.username || 'system')
    return { ok: true, invite }
  }

  function revokeCompanyAdminInvite(token) {
    if (current?.role !== 'superadmin') return { ok: false, error: 'Only superadmin can revoke invites' }
    setAdminInvites((prev) => prev.map((i) => i.token === token ? { ...i, status: 'revoked' } : i))
    appendPlatformAudit('COMPANY_ADMIN_INVITE_REVOKED', token, current?.username || 'system')
    return { ok: true }
  }

  function getCompanyAdminInvite(token) {
    const now = Date.now()
    const invite = adminInvites.find((i) => i.token === token) || null
    if (!invite) return null
    if (invite.status !== 'pending') return null
    if (invite.expiresAt && new Date(invite.expiresAt).getTime() < now) return null
    return invite
  }

  function acceptCompanyAdminInvite(token, password) {
    const invite = getCompanyAdminInvite(token)
    if (!invite) return { ok: false, error: 'Invite not valid or expired' }
    const pass = String(password || '').trim() || invite.tempPassword
    if (!pass) return { ok: false, error: 'Password required' }

    const existsAdmin = users.find((u) => u.role === 'admin' && u.companyId === invite.companyId)
    if (existsAdmin) return { ok: false, error: 'Company already has an admin' }

    const existsUser = users.find((u) => u.username === invite.username && (u.companyId || '') === invite.companyId)
    if (existsUser) return { ok: false, error: 'Username already taken in company' }

    const nextUser = {
      username: invite.username,
      password: pass,
      role: 'admin',
      companyId: invite.companyId,
      phone: '',
      profession: 'Company Admin',
      platform: 'web',
      permissions: normalizePermissions(null, rolePermissions.admin)
    }

    setUsers((prev) => [...prev, nextUser])
    setAdminInvites((prev) => prev.map((i) => i.token === token ? { ...i, status: 'accepted', acceptedAt: new Date().toISOString() } : i))
    setCurrent({
      username: nextUser.username,
      role: nextUser.role,
      companyId: nextUser.companyId,
      platform: nextUser.platform,
      permissions: normalizePermissions(nextUser.permissions, rolePermissions.admin)
    })
    setActiveCompanyIdState(invite.companyId)
    appendPlatformAudit('COMPANY_ADMIN_INVITE_ACCEPTED', `${invite.companyId} -> ${invite.username}`, invite.username)
    return { ok: true }
  }

  function addUser(username, password, phone = '', profession = '', platform = 'web', companyId = '') {
    const targetCompanyId = String(companyId || activeCompany?.id || companies[0]?.id || '').trim()
    if (!companyExists(targetCompanyId)) return { ok: false, error: 'Select a valid company' }
    if (current?.role === 'admin' && current.companyId !== targetCompanyId) {
      return { ok: false, error: 'Company admin can only add users to own company' }
    }

    if (users.find((u) => u.username === username && (u.companyId || '') === targetCompanyId)) {
      return { ok: false, error: 'Username exists in this company' }
    }

    const role = 'user'
    const next = [
      ...users,
      {
        username,
        password,
        role,
        companyId: targetCompanyId,
        phone,
        profession,
        platform,
        permissions: normalizePermissions(null, rolePermissions[role])
      }
    ]
    setUsers(next)
    return { ok: true }
  }

  function updateUser(username, patch) {
    const exists = users.find((u) => u.username === username)
    if (!exists) return { ok: false, error: 'User not found' }

    if (current?.role === 'admin') {
      const allowedCompany = current.companyId
      if (exists.companyId !== allowedCompany) return { ok: false, error: 'Cannot edit users from other companies' }
    }

    const nextName = String(patch?.username ?? username).trim()
    if (!nextName) return { ok: false, error: 'Username required' }
    if (nextName !== username && users.some((u) => u.username === nextName)) {
      return { ok: false, error: 'Username already exists' }
    }

    const requestedRole = patch?.role
    const role = requestedRole === 'superadmin' ? 'superadmin' : (requestedRole === 'admin' ? 'admin' : (requestedRole === 'user' ? 'user' : exists.role))

    const targetCompanyId = role === 'superadmin'
      ? null
      : String(patch?.companyId ?? exists.companyId ?? activeCompany?.id ?? companies[0]?.id ?? '')

    if (role !== 'superadmin' && !companyExists(targetCompanyId)) {
      return { ok: false, error: 'Company not found' }
    }

    if (exists.role === 'superadmin' && role !== 'superadmin') {
      const superCount = users.filter((u) => u.role === 'superadmin').length
      if (superCount <= 1) return { ok: false, error: 'Last superadmin cannot be changed' }
    }

    if (role === 'admin') {
      const anotherAdmin = users.find((u) => u.username !== username && u.role === 'admin' && u.companyId === targetCompanyId)
      if (anotherAdmin) return { ok: false, error: 'This company already has an admin' }
    }

    if (exists.role === 'admin' && role !== 'admin') {
      const adminCount = users.filter((u) => u.role === 'admin' && u.companyId === exists.companyId).length
      if (adminCount <= 1) return { ok: false, error: 'Last company admin cannot be removed' }
    }

    const next = users.map((u) => {
      if (u.username !== username) return u
      const updated = {
        ...u,
        ...patch,
        username: nextName,
        role,
        companyId: targetCompanyId
      }
      updated.permissions = normalizePermissions(updated.permissions, rolePermissions[role])
      return updated
    })
    setUsers(next)

    if (current?.username === username) {
      const fresh = next.find((u) => u.username === nextName)
      if (fresh) {
        const nextCurrent = {
          username: fresh.username,
          role: fresh.role,
          companyId: fresh.companyId,
          platform: fresh.platform || 'web',
          permissions: normalizePermissions(fresh.permissions, rolePermissions[fresh.role])
        }
        setCurrent(nextCurrent)
      }
    }

    return { ok: true }
  }

  function setUserPermission(username, key, value) {
    if (!PERMISSIONS.includes(key)) return { ok: false, error: 'Invalid permission' }
    const target = users.find((u) => u.username === username)
    if (!target) return { ok: false, error: 'User not found' }
    if (current?.role === 'admin' && target.companyId !== current.companyId) {
      return { ok: false, error: 'Cannot manage permissions for another company' }
    }

    const next = users.map((u) => {
      if (u.username !== username) return u
      return {
        ...u,
        permissions: {
          ...normalizePermissions(u.permissions, rolePermissions[u.role]),
          [key]: Boolean(value)
        }
      }
    })
    setUsers(next)

    if (current?.username === username) {
      const fresh = next.find((u) => u.username === username)
      setCurrent({
        username: fresh.username,
        role: fresh.role,
        companyId: fresh.companyId,
        platform: fresh.platform || 'web',
        permissions: normalizePermissions(fresh.permissions, rolePermissions[fresh.role])
      })
    }
    return { ok: true }
  }

  function setRolePermission(role, key, value) {
    if (!(role === 'superadmin' || role === 'admin' || role === 'user')) return { ok: false, error: 'Invalid role' }
    if (!PERMISSIONS.includes(key)) return { ok: false, error: 'Invalid permission' }
    setRolePermissions((prev) => ({
      ...prev,
      [role]: {
        ...normalizePermissions(prev[role], defaultRolePermissions[role]),
        [key]: Boolean(value)
      }
    }))
    return { ok: true }
  }

  function applyRoleDefaultsToUser(username) {
    const target = users.find((u) => u.username === username)
    if (!target) return { ok: false, error: 'User not found' }
    return updateUser(username, {
      permissions: normalizePermissions(null, rolePermissions[target.role])
    })
  }

  function can(permissionKey) {
    if (!current) return false
    if (current.role === 'superadmin' || current.role === 'admin') return true
    return Boolean(current.permissions?.[permissionKey])
  }

  function removeUser(username) {
    const target = users.find((u) => u.username === username)
    if (!target) return { ok: false, error: 'User not found' }
    if (current?.role === 'admin' && target.companyId !== current.companyId) {
      return { ok: false, error: 'Cannot remove users from other companies' }
    }

    if (target.role === 'superadmin') {
      const superCount = users.filter((u) => u.role === 'superadmin').length
      if (superCount <= 1) return { ok: false, error: 'Last superadmin cannot be removed' }
    }

    if (target.role === 'admin') {
      const adminCount = users.filter((u) => u.role === 'admin' && u.companyId === target.companyId).length
      if (adminCount <= 1) return { ok: false, error: 'Last company admin cannot be removed' }
    }

    const next = users.filter((u) => u.username !== username)
    setUsers(next)
    if (current && current.username === username) setCurrent(null)
    return { ok: true }
  }

  return (
    <AuthContext.Provider value={{
      users,
      current,
      companies,
      activeCompany,
      activeCompanyId,
      adminInvites,
      rolePermissions,
      login,
      logout,
      addUser,
      removeUser,
      updateUser,
      setUserPermission,
      setRolePermission,
      applyRoleDefaultsToUser,
      addCompany,
      updateCompany,
      removeCompany,
      setActiveCompany,
      createCompanyAdmin,
      createCompanyAdminInvite,
      revokeCompanyAdminInvite,
      getCompanyAdminInvite,
      acceptCompanyAdminInvite,
      can,
      permissionKeys: PERMISSIONS
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
