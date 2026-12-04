import { newId } from './lib/newId'
import { useEffect, useState } from 'react'
import { Building2, Check, ChevronDown, ChevronRight, Code2, Ellipsis, Landmark, LayoutDashboard, Menu, PanelLeft, Terminal } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Brand, Dialog, LanguageButton } from './components/UI'
import { NotificationBell } from './components/Notifications'
import { appConfig } from './config/appConfig'
import { modulesFor } from './config/servicesRegistry'
import { languageOf } from './i18n'
import { previewProfile, PortalContext } from './state'
import { userRoles, type MaintenanceOrder, type PortalNotification, type RoomChangeRequest, type UserProfile, type UserRole } from './types/dorm'
import { AccountMenu, ThemeButton } from './components/AccountControls'
import { Auth } from './views/Auth'
import { PasswordRecovery } from './views/PasswordRecovery'
import { AuthFrame } from './components/AuthFrame'
import { finishRecovery } from './lib/authSession'
import { GuardianDashboard } from './views/GuardianDashboard'
import { Dashboard } from './views/Dashboard'
import { OrderForm } from './views/Modules'
import { liveMode, supabase } from './lib/supabase'
import { readNotifications, rpc, submitOrder, transitionOrder } from './lib/dormData'
import { advanceDemo, canSubmitOrder, demoNotifications } from './lib/maintenance'
import { useLivePortal } from './lib/useLivePortal'
import { clearNativePushOnSignOut, watchNativePush } from './lib/notifications'

function readRoute() { return window.location.hash.slice(1) || 'dashboard' }

function previewRoom(changes: RoomChangeRequest[], id: string) {
  const latest = changes.filter(c => c.status === 'approved' && c.studentId === id)
    .reduce<RoomChangeRequest | undefined>((result, c) =>
      !result || (c.reviewedAt ?? '') >= (result.reviewedAt ?? '') ? c : result, undefined)
  return latest ? { room: latest.requestedRoom, floor: latest.requestedFloor, dormId: latest.requestedDormId } : {}
}

export function App() {
  const { t, i18n } = useTranslation()
  const lang = languageOf(i18n.language)
  const [page, setPage] = useState(readRoute)
  const [demoRole, setRole] = useState<UserRole>('student')
  const [demo, setDemo] = useState<{ orders: MaintenanceOrder[]; notifications: PortalNotification[] }>({ orders: [], notifications: [] })
  const [changes, setChanges] = useState<RoomChangeRequest[]>([])
  const [registrations, setRegistrations] = useState<UserProfile[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [orderDraft, setOrderDraft] = useState<{ userId: string } | null>(null)
  const [signOutError, setSignOutError] = useState(false)
  const [pushRetry, setPushRetry] = useState(0)
  const live = useLivePortal()
  const checkingRecovery = live.recovery === 'checking' || (page === 'reset-password' && live.userId === undefined)
  const recoveryPage = live.recovery === 'ready' || live.recovery === 'completed' || live.recovery === 'expired' || page === 'reset-password'
    ? 'reset-password' : page === 'forgot-password' ? 'forgot-password' : null
  const liveProfile = live.snapshot?.profile
  const approvedUserId = liveProfile?.status === 'approved' ? liveProfile.id : undefined
  useEffect(() => {
    if (approvedUserId) return watchNativePush(approvedUserId)
  }, [approvedUserId, pushRetry])
  const previewGuardian = demoRole === 'guardian'
    ? [...registrations].reverse().find(p => p.role === 'guardian' && p.status === 'approved')
    : undefined
  const preview = previewGuardian ?? previewProfile(demoRole, lang === 'ar')
  const profile = liveMode ? liveProfile : {
    ...preview, ...previewRoom(changes, preview.id),
    linkedResidents: preview.linkedResidents?.map(s => ({ ...s, ...previewRoom(changes, s.id) })),
  }
  const role = profile?.role ?? 'student'
  const showPreview = !liveMode && appConfig.features.devRolePreview
  const modules = modulesFor(role)
  const [pageId, orderId] = page.startsWith('maintenance/') ? page.split('/') : [page, undefined]
  const module = modules.find(m => m.id === pageId)
  const title = t(module?.labelKey ?? 'dashboard')
  const View = module?.view ?? (role==='guardian' ? GuardianDashboard : Dashboard)
  const guestPage = page === 'register' || page === 'pending' ? page : 'login'
  let route = page
  if (liveMode && live.userId === null) route = guestPage
  if (liveMode && liveProfile) {
    if (liveProfile.status !== 'approved') route = liveProfile.status
    else if (['login', 'register', 'pending', 'rejected'].includes(page)) route = 'dashboard'
  }
  const auth = route === 'login' || route === 'register' || route === 'pending' || route === 'rejected'
  const ready = !liveMode || live.userId === null || Boolean(liveProfile)
  const orderUserId = !auth && !recoveryPage && profile?.status === 'approved' && canSubmitOrder(role) ? profile.id : undefined
  useEffect(() => {
    // Never restore a draft into a different or no-longer-approved session.
    setOrderDraft(draft => draft?.userId === orderUserId ? draft : null)
  }, [orderUserId])
  const navigate = (next: string) => {
    setMenuOpen(false)
    setPreviewOpen(false)
    if (next !== readRoute()) window.location.hash = next
    setPage(next)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    const sync = () => { setPage(readRoute()); setMenuOpen(false); setPreviewOpen(false) }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    if (checkingRecovery || recoveryPage || !ready || live.error || (liveMode && live.userId === null && page.startsWith('maintenance/'))) return
    const allowed = auth || route === 'dashboard' || module ? route : 'dashboard'
    if (page === allowed) return
    window.history.replaceState(null, '', '#' + allowed)
    setPage(allowed)
  }, [auth, checkingRecovery, live.error, live.userId, module, page, ready, recoveryPage, route])
  const chooseRole = (next: UserRole) => { setRole(next); navigate('dashboard') }
  async function signOut() {
    setSignOutError(false)
    try {
      if (supabase) {
        if (live.userId) await clearNativePushOnSignOut(live.userId)
        const { error } = await supabase.auth.signOut({ scope: 'local' })
        if (error) throw error
      }
      finishRecovery()
      navigate('login')
    } catch {
      setSignOutError(true)
      setPushRetry(attempt => attempt + 1)
    }
  }
  const navButton = (id: string, label: string, Icon: typeof LayoutDashboard) => <button key={id} className={'nav-item ' + (id === pageId ? 'selected' : '')} aria-current={id === pageId ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={19} />{t(label)}</button>
  const nav = <nav aria-label={t('navigation')}><div className="nav-label">{t('workspace')}</div>
    {navButton('dashboard', 'dashboard', LayoutDashboard)}{modules.filter(m => m.group === 'workspace').map(m => navButton(m.id, m.labelKey, m.icon))}
    </nav>
  if (checkingRecovery) return <AuthFrame><p role="status">{t('checkingResetLink')}</p></AuthFrame>
  if (recoveryPage) return <PasswordRecovery key={recoveryPage} page={recoveryPage} canReset={live.recovery === 'ready'} updated={live.recovery === 'completed'} cancel={signOut} cancelFailed={signOutError}
    go={next => { finishRecovery(); navigate(next) }} />
  if (!ready || live.error) return <AuthFrame><p role="status">{t(live.error ? 'connectionError' : 'loading')}</p>
    {live.error && <button className="primary" onClick={live.refresh}>{t('tryAgain')}</button>}
    {live.error && live.userId && <button className="text-btn" onClick={() => void signOut()}>{t('signOut')}</button>}
    {signOutError && <p role="alert">{t('actionError')}</p>}</AuthFrame>
  if (auth) return <Auth key={route} page={route as 'login' | 'register' | 'pending' | 'rejected'} go={navigate}
    login={() => chooseRole('student')} pending={p => { if (!liveMode) setRegistrations(prev => [...prev,p]); navigate('pending') }}
    pendingName={liveProfile?.name ?? registrations.at(-1)?.name ?? t('resident')} signedIn={Boolean(live.userId)}
    signOut={() => void signOut()} signOutError={signOutError} refresh={live.refresh} />
  if (!profile) return null
  async function mutate(name: string, args: Record<string, unknown>) {
    await rpc(name, args)
    live.refresh()
  }
  const data = live.snapshot?.data
  const notifications = liveMode ? data?.notifications ?? [] : demo.notifications.filter(item => item.userId === profile.id)
  const unread = liveMode ? data?.unread ?? 0 : notifications.filter(item => !item.isRead).length
  async function markRead(id?: string) {
    if (liveMode) { await readNotifications(profile!.id, id); live.refresh(); return }
    setDemo(prev => ({ ...prev, notifications: prev.notifications.map(item =>
      item.userId === profile!.id && (!id || item.id === id) ? { ...item, isRead: true } : item) }))
  }
  const scopedOrders = liveMode ? data?.orders ?? [] : demo.orders
  return <PortalContext.Provider value={{
    profile, registrations: liveMode ? data?.people ?? [] : registrations,
    ordersReady: !liveMode || Boolean(data),
    orders: role==='guardian' ? scopedOrders.filter(o=>profile.linkedResidents?.some(s=>s.id===o.studentId)) : scopedOrders, changes: liveMode ? data?.rooms ?? [] : changes,
    navigate, orderId, newOrder: () => {
      if (orderUserId) setOrderDraft(draft => draft ?? { userId: orderUserId })
    },
    reviewGuardian: async (id, decision, student) => {
      if (!['super_admin', 'supervisor', 'front_office', 'owner'].includes(role) ||
          (decision === 'approved' && (student?.role !== 'student' || student.status !== 'approved'))) {
        throw new Error('Invalid guardian review')
      }
      if (liveMode) {
        const {error} = await supabase!.from('guardian_student_links').update({status:decision,student_id:student?.id??null})
          .eq('id',id).eq('status','pending').select('id').single()
        if(error) throw error
        live.refresh()
      } else setRegistrations(prev=>prev.map(p=>p.id===id && p.role==='guardian' ? {...p,status:decision,
        linkedResidents:decision==='approved' && student && p.relationship ? [{id:student.id,name:student.name,
          dormId:student.dormId!,floor:student.floor!,room:student.room!,relationship:p.relationship}] : []} : p))
    },
    reviewAccount: async (id, decision) => {
      if (liveMode) await mutate('review_registration', { profile_id: id, decision })
      else setRegistrations(prev => prev.map(p => p.id === id ? { ...p, status: decision } : p))
    },
    reviewRoom: async (id, decision) => {
      if (liveMode) await mutate('review_room_change', { request_id: id, decision })
      else setChanges(prev => prev.map(r => r.id === id ? { ...r, status: decision, reviewedBy: profile.id, reviewedAt: new Date().toISOString() } : r))
    },
    updateStaff: async (id, nextRole, permissions) => {
      if (liveMode) await mutate('update_staff', { profile_id: id, new_role: nextRole, new_permissions: permissions ?? null })
      else setRegistrations(prev => prev.map(p => p.id === id ? { ...p, role: nextRole, permissions } : p))
    },
    requestRoom: async request => {
      if (liveMode) await mutate('request_room_change', { new_floor: Number(request.requestedFloor), new_room: request.requestedRoom, change_reason: request.reason })
      else setChanges(prev => [...prev, request])
    },
    submitOrder: async order => {
      if (liveMode) { await submitOrder(order); live.refresh() }
      else setDemo(prev => prev.orders.some(existing => existing.id === order.id) ? prev :
        { orders: [order, ...prev.orders], notifications: [...demoNotifications(order), ...prev.notifications] })
    },
    transitionOrder: async (order, command) => {
      if (liveMode) { await transitionOrder(order.id, command); live.refresh(); return }
      const eventId = newId()
      const now = new Date().toISOString()
      if (advanceDemo(order, command, profile, eventId, now) === order) throw new Error('Order transition unavailable')
      setDemo(prev => {
        const current = prev.orders.find(existing => existing.id === order.id)
        if (!current) return prev
        const updated = advanceDemo(current, command, profile, eventId, now)
        if (updated === current) return prev
        return { orders: prev.orders.map(existing => existing.id === updated.id ? updated : existing),
          notifications: [...demoNotifications(updated), ...prev.notifications] }
      })
    },
  }}>
    <div className={'shell ' + (showPreview ? 'with-preview' : '')}>
      <aside className="sidebar"><div className="sidebar-brand"><Brand /></div>{nav}<div className="university"><span><Landmark size={20} /></span><div><strong>{t('universityShort')}</strong><small>{appConfig.university[lang]}</small></div></div></aside>
      <div className="workspace"><header className="topbar"><div className="breadcrumb"><PanelLeft size={18} /><span>{t('workspace')}</span><ChevronRight className="chev" size={14} /><strong>{title}</strong></div>
        <div className="mobile-brand"><button className="icon-btn" onClick={() => setMenuOpen(true)} aria-label={t('navigation')}><Menu /></button><Brand /></div>
        <div className="header-tools"><LanguageButton /><ThemeButton />
        <NotificationBell key={profile.id} items={notifications} unread={unread} markRead={markRead} openOrder={id => navigate('maintenance/' + id)} />
        <AccountMenu profile={profile} navigate={navigate} signOut={() => void signOut()} /></div></header>
        <main className="content">
          {(signOutError || live.snapshot?.failed) && <p role="alert" className="error">{t('actionError')} {live.snapshot?.failed && <button className="text-btn" onClick={live.refresh}>{t('tryAgain')}</button>}</p>}
          {liveMode && !data && !live.snapshot?.failed ? <p role="status">{t('loading')}</p> : <View />}
        </main></div>
      <nav className="bottom-nav" aria-label={t('navigation')}>{navButton('dashboard','dashboard',LayoutDashboard)}
        {modules.filter(m => m.id === 'maintenance' || m.id === 'profile').map(m => navButton(m.id,m.labelKey,m.icon))}
        <button className="nav-item" onClick={() => setMenuOpen(true)}><Ellipsis size={19} />{t('more')}</button></nav>
      {showPreview && <div className="dev-bar">
        {previewOpen && <div className="role-panel" id="role-options">{userRoles.map(r => <button key={r} aria-pressed={role === r} onClick={() => chooseRole(r)}>{t('roles.' + r)}{role === r && <Check size={14} />}</button>)}</div>}
        <button className="dev-toggle" aria-expanded={previewOpen} onClick={() => setPreviewOpen(!previewOpen)}>
          <span className="dev-title"><span className="terminal"><Terminal size={16} /></span>{t('devSwitcher')}</span><span className="dev-current"><Code2 size={15} /><span>{t('previewing')}</span><b>{t('roles.' + role)}</b><ChevronDown size={16} className={previewOpen ? '' : 'up'} /></span>
        </button></div>}
      {orderDraft && orderDraft.userId === orderUserId &&
        <OrderForm close={() => setOrderDraft(draft => draft === orderDraft ? null : draft)} />}
      {menuOpen && <Dialog title={t('navigation')} close={() => setMenuOpen(false)}>{nav}<div className="drawer-school"><Building2 size={17} />{appConfig.university[lang]}</div></Dialog>}
    </div>
  </PortalContext.Provider>
}







