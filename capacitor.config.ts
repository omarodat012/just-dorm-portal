import type { CapacitorConfig } from '@capacitor/cli'

const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim()
if (serverUrl) {
  const url = new URL(serverUrl)
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('CAPACITOR_SERVER_URL must be a trusted HTTPS URL without credentials')
  }
}

const config: CapacitorConfig = {
  appId: 'edu.just.dormportal',
  appName: 'JUST Dorm Portal',
  webDir: 'dist',
  ...(serverUrl ? { server: { url: serverUrl, cleartext: false } } : {}),
  plugins: {
    StatusBar: { overlaysWebView: true },
    SystemBars: { insetsHandling: 'native' },
    PushNotifications: { presentationOptions: ['badge', 'sound', 'alert'] },
  },
}

export default config

