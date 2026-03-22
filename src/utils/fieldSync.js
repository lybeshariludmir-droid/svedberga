function normalizeAction(action, index) {
  const item = action && typeof action === 'object' ? action : {}
  return {
    eventId: String(item.id || `evt_${Date.now()}_${index}`),
    eventType: String(item.kind || 'unknown'),
    occurredAt: String(item.at || new Date().toISOString()),
    order: {
      id: item.orderId || null,
      orderNo: item.orderNo || null
    },
    worker: {
      username: item.worker?.username || null,
      companyId: item.worker?.companyId || null,
      platform: item.worker?.platform || null
    },
    payload: {
      ...item,
      id: undefined,
      kind: undefined,
      at: undefined,
      worker: undefined,
      orderId: undefined,
      orderNo: undefined
    }
  }
}

function buildHeaders() {
  const headers = {
    'Content-Type': 'application/json'
  }

  const authHeaderName = String(import.meta.env.VITE_FIELD_SYNC_AUTH_HEADER || 'Authorization').trim()
  const token = String(import.meta.env.VITE_FIELD_SYNC_TOKEN || '').trim()
  const apiKey = String(import.meta.env.VITE_FIELD_SYNC_API_KEY || '').trim()

  if (token) {
    const value = authHeaderName.toLowerCase() === 'authorization' && !token.toLowerCase().startsWith('bearer ')
      ? `Bearer ${token}`
      : token
    headers[authHeaderName] = value
  }

  if (apiKey) {
    headers['x-api-key'] = apiKey
  }

  return headers
}

export async function postFieldSyncBatch(actions) {
  const safeActions = Array.isArray(actions) ? actions : []
  if (safeActions.length === 0) {
    return { ok: true, sent: 0, mode: 'noop' }
  }

  const endpoint = String(import.meta.env.VITE_FIELD_SYNC_URL || '').trim()
  const tenant = String(import.meta.env.VITE_FIELD_SYNC_TENANT || '').trim()
  const normalizedActions = safeActions.map((a, idx) => normalizeAction(a, idx))

  const body = {
    integration: 'field-mobile',
    version: '1.0',
    tenant: tenant || null,
    sentAt: new Date().toISOString(),
    count: normalizedActions.length,
    actions: normalizedActions,
    meta: {
      app: 'jlb-erp',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    }
  }

  if (!endpoint) {
    return { ok: true, sent: normalizedActions.length, mode: 'mock', payload: body }
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify(body)
  })

  if (!response.ok) {
    const message = `Sync endpoint responded with ${response.status}`
    throw new Error(message)
  }

  let payload = null
  try {
    payload = await response.json()
  } catch (_e) {
    payload = null
  }

  return { ok: true, sent: normalizedActions.length, mode: 'remote', payload }
}
