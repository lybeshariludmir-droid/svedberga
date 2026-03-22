const KEY_ACTIVE_COMPANY = 'sved_active_company'

export function getActiveCompanyId() {
  try {
    const id = localStorage.getItem(KEY_ACTIVE_COMPANY)
    return String(id || 'jlb')
  } catch (_e) {
    return 'jlb'
  }
}

export function scopedKey(baseKey, companyId) {
  const cid = String(companyId || getActiveCompanyId() || 'jlb').trim() || 'jlb'
  return `${baseKey}__${cid}`
}

export function readScopedJson(baseKey, fallback, companyId) {
  try {
    const fullKey = scopedKey(baseKey, companyId)
    const scopedRaw = localStorage.getItem(fullKey)
    if (scopedRaw) return JSON.parse(scopedRaw)

    // Backward compatibility: migrate legacy global key into active tenant key once.
    const legacyRaw = localStorage.getItem(baseKey)
    if (!legacyRaw) return fallback
    const parsed = JSON.parse(legacyRaw)
    localStorage.setItem(fullKey, JSON.stringify(parsed))
    return parsed
  } catch (_e) {
    return fallback
  }
}

export function writeScopedJson(baseKey, value, companyId) {
  const fullKey = scopedKey(baseKey, companyId)
  localStorage.setItem(fullKey, JSON.stringify(value))
  return value
}

export function readScopedText(baseKey, fallback = '', companyId) {
  try {
    const fullKey = scopedKey(baseKey, companyId)
    const scopedRaw = localStorage.getItem(fullKey)
    if (scopedRaw !== null) return scopedRaw
    const legacyRaw = localStorage.getItem(baseKey)
    if (legacyRaw === null) return fallback
    localStorage.setItem(fullKey, legacyRaw)
    return legacyRaw
  } catch (_e) {
    return fallback
  }
}

export function writeScopedText(baseKey, value, companyId) {
  const fullKey = scopedKey(baseKey, companyId)
  localStorage.setItem(fullKey, String(value || ''))
  return value
}
