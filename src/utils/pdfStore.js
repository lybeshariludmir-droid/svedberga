import { getActiveCompanyId } from './tenantStorage'

const DB_NAME = 'svedberga_reports_db'
const DB_VERSION = 1
const STORE_NAME = 'reports'

function openDb(){
  return new Promise((resolve, reject) => {
    if(typeof indexedDB === 'undefined'){
      reject(new Error('IndexedDB not supported'))
      return
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if(!db.objectStoreNames.contains(STORE_NAME)){
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' })
        store.createIndex('orderId', 'orderId', { unique: false })
        store.createIndex('createdAt', 'createdAt', { unique: false })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'))
  })
}

export async function saveOrderReportPdf(orderId, blob, fileName){
  const db = await openDb()
  const companyId = getActiveCompanyId()
  const key = `${companyId}_${orderId || 'order'}_${Date.now()}`
  const record = {
    key,
    companyId,
    orderId: orderId || null,
    fileName: fileName || 'report.pdf',
    createdAt: new Date().toISOString(),
    blob
  }

  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    store.put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('Failed to save report'))
  })

  db.close()
  return { key: record.key, fileName: record.fileName, createdAt: record.createdAt }
}

export async function getOrderReportByKey(key){
  if(!key) return null
  const companyId = getActiveCompanyId()
  const db = await openDb()

  const record = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const req = store.get(key)
    req.onsuccess = () => resolve(req.result || null)
    req.onerror = () => reject(req.error || new Error('Failed to read report'))
  })

  db.close()
  if(record && record.companyId && record.companyId !== companyId) return null
  return record
}

export async function getLatestReportByOrder(orderId){
  if(!orderId) return null
  const companyId = getActiveCompanyId()
  const db = await openDb()

  const records = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const index = store.index('orderId')
    const req = index.getAll(orderId)
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => reject(req.error || new Error('Failed to list reports'))
  })

  db.close()
  const filtered = records.filter(r => !r.companyId || r.companyId === companyId)
  if(filtered.length === 0) return null
  filtered.sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  return filtered[0]
}

export async function listReportsByOrder(orderId){
  if(!orderId) return []
  const companyId = getActiveCompanyId()
  const db = await openDb()

  const records = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const index = store.index('orderId')
    const req = index.getAll(orderId)
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => reject(req.error || new Error('Failed to list reports'))
  })

  db.close()
  const filtered = records.filter(r => !r.companyId || r.companyId === companyId)
  filtered.sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  return filtered.map(r => ({
    key: r.key,
    orderId: r.orderId,
    fileName: r.fileName,
    createdAt: r.createdAt
  }))
}

export async function listAllReportsMeta(){
  const companyId = getActiveCompanyId()
  const db = await openDb()

  const records = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const req = store.getAll()
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => reject(req.error || new Error('Failed to list all reports'))
  })

  db.close()
  const filtered = records.filter(r => !r.companyId || r.companyId === companyId)
  filtered.sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  return filtered.map(r => ({
    key: r.key,
    orderId: r.orderId,
    fileName: r.fileName,
    createdAt: r.createdAt
  }))
}
