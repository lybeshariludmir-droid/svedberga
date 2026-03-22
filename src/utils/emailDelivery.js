import { readScopedJson, writeScopedJson } from './tenantStorage'
import { readBranding } from './branding'

const STORAGE_KEY_EMAIL_SETTINGS = 'sved_email_settings'

const defaultSettings = {
  senderName: 'JLB',
  senderEmail: '',
  deliveryMode: 'mailto',
  webhookUrl: '',
  webhookAuthToken: ''
}

export function readEmailSettings(){
  try{
    const parsed = readScopedJson(STORAGE_KEY_EMAIL_SETTINGS, {})
    const brand = readBranding()
    return { ...defaultSettings, ...(parsed || {}), senderName: String(parsed?.senderName || brand.senderName || defaultSettings.senderName) }
  }catch(_e){
    return { ...defaultSettings }
  }
}

export function writeEmailSettings(next){
  const merged = { ...defaultSettings, ...(next || {}) }
  writeScopedJson(STORAGE_KEY_EMAIL_SETTINGS, merged)
  return merged
}

function openMailClient({ to, subject, text }){
  const url = `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(text || '')}`
  window.location.href = url
  return { ok: true, mode: 'mailto' }
}

export async function sendEmail({ to, subject, text, html }){
  const settings = readEmailSettings()
  if(settings.deliveryMode === 'webhook' && settings.webhookUrl){
    try{
      const response = await fetch(settings.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(settings.webhookAuthToken ? { Authorization: `Bearer ${settings.webhookAuthToken}` } : {})
        },
        body: JSON.stringify({
          from: {
            name: settings.senderName,
            email: settings.senderEmail
          },
          to,
          subject,
          text,
          html
        })
      })

      if(response.ok){
        return { ok: true, mode: 'webhook' }
      }
    }catch(_e){}
  }

  return openMailClient({ to, subject, text })
}
