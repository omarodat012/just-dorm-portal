import { Capacitor } from '@capacitor/core'

export const isNative = Capacitor.isNativePlatform()
export const hasNativeCamera = isNative && Capacitor.isPluginAvailable('Camera')

export async function syncNativeStatusBar(dark: boolean) {
  if (!isNative || !Capacitor.isPluginAvailable('StatusBar')) return
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar')
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light })
  } catch { /* The web theme still applies if the native bar is unavailable. */ }
}

export async function takeMaintenancePhoto(): Promise<File | undefined> {
  const { Camera } = await import('@capacitor/camera')
  let webPath: string | undefined
  try {
    ({ webPath } = await Camera.takePhoto({ quality: 92, targetWidth: 1600, targetHeight: 1600 }))
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(error.message)) return
    throw error
  }
  if (!webPath) throw new Error('Camera image is unavailable')
  const response = await fetch(webPath)
  if (!response.ok) throw new Error('Could not read camera image')
  const image = await response.blob()
  return new File([image], 'maintenance-camera.jpg', { type: 'image/jpeg' })
}

