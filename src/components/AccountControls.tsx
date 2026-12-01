import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ContactRound, LogOut, Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { syncNativeStatusBar } from '../lib/nativeMobile'
import type { UserProfile } from '../types/dorm'

const system = window.matchMedia('(prefers-color-scheme: dark)')
let preference: string | null = null
try { preference = localStorage.getItem('just.theme') } catch { /* Optional storage */ }
function applyTheme() {
  const dark = preference ? preference === 'dark' : system.matches
  document.documentElement.classList.toggle('dark', dark)
  void syncNativeStatusBar(dark)
  window.dispatchEvent(new Event('portal-theme'))
}
applyTheme()
system.addEventListener('change', applyTheme)
function subscribe(listener: () => void) {
  window.addEventListener('portal-theme', listener)
  return () => window.removeEventListener('portal-theme', listener)
}
export function ThemeButton({ labelled = false }: { labelled?: boolean }) {
  const { t } = useTranslation()
  const dark = useSyncExternalStore(subscribe, () => document.documentElement.classList.contains('dark'))
  const label = t(dark ? 'lightMode' : 'darkMode')
  const Icon = dark ? Sun : Moon
  function toggle() {
    preference = dark ? 'light' : 'dark'
    try { localStorage.setItem('just.theme', preference) } catch { /* Session preference remains available */ }
    applyTheme()
  }
  return <button className={labelled ? 'menu-action theme' : 'icon-btn theme'} aria-label={label} title={label} onClick={toggle}><Icon key={label} size={18} />{labelled && label}</button>
}
export function AccountMenu({ profile, navigate, signOut }: { profile: UserProfile; navigate: (id: string) => void; signOut: () => void }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: Event) { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    function key(e: KeyboardEvent) { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); document.removeEventListener('keydown', key) }
  }, [open])
  function go(id: string) { setOpen(false); navigate(id) }
  return <div className="account-control" ref={ref}><button className="avatar-trigger" ref={trigger} aria-label={t('account') + ' · ' + profile.name} aria-expanded={open} onClick={() => setOpen(!open)}>{profile.name.split(/\s+/).slice(0,2).map(n => n[0]).join('')}</button>
    {open && <section className="account-pop"><div className="account-details"><strong>{profile.name}</strong><div><span className="pill">{t('roles.' + profile.role)}</span> <bdi>{profile.dormId}</bdi></div></div>
    <button className="menu-action" onClick={() => go('profile')}><ContactRound size={17}/>{t('profile')}</button><ThemeButton labelled />
    <button className="menu-action signout" onClick={() => { setOpen(false); signOut() }}><LogOut size={17}/>{t('signOut')}</button></section>}</div>
}

