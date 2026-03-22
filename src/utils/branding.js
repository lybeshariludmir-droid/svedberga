import { getActiveCompanyId, readScopedJson } from './tenantStorage'

const BASE_KEY_SYSTEM = 'sved_system_settings'

export function readBranding(companyId) {
  const cid = companyId || getActiveCompanyId()
  const fallback = {
    companyName: 'JLB',
    companyLogo: '/logo.svg',
    companyEmail: '',
    companyPhone: '',
    companyAddress: '',
    orgNo: '',
    website: '',
    domain: '',
    themePrimary: '#11c56b',
    themeSecondary: '#123327',
    invoiceHeader: 'JLB - Service Report',
    emailFooter: 'Best regards,\nJLB'
  }

  const settings = readScopedJson(BASE_KEY_SYSTEM, {}, cid)
  const companyName = String(settings?.companyName || fallback.companyName)

  return {
    ...fallback,
    ...settings,
    companyName,
    senderName: companyName,
    invoiceHeader: String(settings?.invoiceHeader || `${companyName} - Service Report`),
    emailFooter: String(settings?.emailFooter || `Best regards,\n${companyName}`)
  }
}
