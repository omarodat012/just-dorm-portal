import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, CheckCheck, ChevronRight, ClipboardList, Clock3, DoorOpen, GraduationCap, Plus, ShieldCheck } from 'lucide-react'
import { modulesFor } from '../config/servicesRegistry'
import { appConfig } from '../config/appConfig'
import { usePortal } from '../state'
import { EmptyOrders } from '../components/UI'
import { OrderRows } from './Modules'

export function Dashboard() {
  const { t, i18n } = useTranslation()
  const { profile, orders, navigate, newOrder } = usePortal()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const student = profile.role === 'student'
  const visible = student ? orders.filter(order => order.studentId === profile.id) : orders
  const stats = [
    { label: 'totalOrders', value: visible.length, icon: ClipboardList, color: 'green' },
    { label: 'inProgress', value: visible.filter(o => o.status === 'accepted' || o.status === 'scheduled').length, icon: Clock3, color: 'amber' },
    { label: 'completed', value: visible.filter(o => o.status === 'completed' || o.status === 'closed').length, icon: CheckCheck, color: 'completed' },
  ]
  return <>
    <section className="welcome"><div className="hero-grid" aria-hidden="true"><div className="hero-emblem"><img src={appConfig.logo} alt="" /></div></div><div className="welcome-copy">
      <span className="hero-tag"><GraduationCap size={15} />{t(student ? 'residentWorkspace' : 'staffWorkspace')}</span>
      <h1>{t('welcome', { name: profile.name.split(' ')[0] })}</h1>
      <p>{t(student ? 'welcomeStudent' : 'welcomeStaff')}</p>
      <div className="hero-meta"><span><CalendarDays />{new Intl.DateTimeFormat(i18n.language, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: appConfig.timeZone }).format(now)}</span>
        <i />{student ? <span><DoorOpen />{t('roomWithNumber', { room: profile.room })} · {t('floorShort')} {profile.floor}</span> : <span><ShieldCheck />{t('roles.' + profile.role)}</span>}</div>
      {student && <button className="hero-cta" onClick={newOrder}><Plus size={17}/>{t('newOrder')}</button>}
    </div></section>
    <section className="overview"><h2>{t('overview')}</h2><div className="stats-grid">{stats.map(({label, value, icon: Icon, color}) =>
      <div key={label} className="stat-card"><span className={'icon-tile ' + color}><Icon size={21} /></span><div><div className="stat-value">{value.toLocaleString(i18n.language)}</div><span className="stat-label">{t(label)}</span></div></div>)}</div></section>
    <div className="dashboard-grid"><section className="panel orders-panel"><div className="panel-heading"><div className="heading-icon"><ClipboardList /><h2>{t('recentOrders')}</h2></div>
      <button className="text-btn" onClick={() => navigate('maintenance')}>{t('viewAll')}</button></div>
      {visible.length ? <OrderRows orders={visible.slice(0, 3)} /> : <EmptyOrders />}</section>
      <section className="panel actions"><div className="panel-heading"><h2>{t('quickActions')}</h2></div>
        {student && <button onClick={newOrder}><span className="icon-tile green"><Plus /></span><span><b>{t('newOrder')}</b><small>{t('reportIssue')}</small></span><ChevronRight className="chev" /></button>}
        {modulesFor(profile.role).filter(m => student ? m.id === 'profile' : m.id !== 'profile').slice(0, 3).map(m => <button key={m.id} onClick={() => navigate(m.id)}><span className="icon-tile neutral"><m.icon /></span><span><b>{t(m.labelKey)}</b><small>{t('hint.' + m.id)}</small></span><ChevronRight className="chev" /></button>)}
      </section></div>
    <section className="services"><h2>{t('dormServices')}</h2><div className="service-grid">
      {modulesFor(profile.role).filter(m => m.serviceCard).map(m => <button key={m.id} className="service-card" onClick={() => navigate(m.id)}><span className="icon-tile green"><m.icon /></span><span><b>{t(m.labelKey)}</b><small className="active-label"><i />{t('active')}</small></span><ChevronRight className="chev" /></button>)}
      {appConfig.features.plannedServices && modulesFor(profile.role, 'planned').filter(m => m.serviceCard).map(m => <div className="service-card planned" key={m.id}><span className="icon-tile neutral"><m.icon /></span><span><b>{t(m.labelKey)}</b><small>{t('comingSoon')}</small></span></div>)}</div></section>
  </>
}

