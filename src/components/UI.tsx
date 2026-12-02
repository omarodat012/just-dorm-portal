import { useEffect, useRef, type ReactNode } from 'react'
import { ClipboardList, Globe2, Wrench, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { appConfig } from '../config/appConfig'
import { languageOf } from '../i18n'

export function Brand({ masthead = false }: { masthead?: boolean }) {
  const { i18n } = useTranslation()
  const lang = languageOf(i18n.language)
  return <div className={masthead ? 'auth-brand' : 'brand'}>
    {masthead ? <img className="auth-logo" src={appConfig.logo} alt="" />
      : <span className="brand-symbol"><img src={appConfig.logo} alt="" /></span>}
    <div><strong>{appConfig.name[lang]}</strong><small>{appConfig.subtitle[lang]}</small></div>
  </div>
}

export function LanguageButton() {
  const { i18n, t } = useTranslation()
  const arabic = i18n.language === 'ar'
  return <button className="language" aria-label={t('switchLanguage')} onClick={() => void i18n.changeLanguage(arabic ? 'en' : 'ar')}>
    <Globe2 size={16} /><span lang={arabic ? 'en' : 'ar'}>{arabic ? 'EN' : 'عربي'}</span></button>
}

export function Dialog({ title, close, children, className, explicitCloseOnly = false }: {
  title: string; close: () => void; children: ReactNode; className?: string; explicitCloseOnly?: boolean
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className={className} aria-label={title}
    onCancel={event => {
      if (event.target !== ref.current) return
      event.preventDefault()
      if (!explicitCloseOnly) close()
    }}
    onClick={event => { if (!explicitCloseOnly && event.target === ref.current) close() }}>
    <div className="dialog-content"><div className="panel-heading"><h2>{title}</h2><button type="button" className="icon-btn" onClick={close} aria-label={t('close')}><X size={20} /></button></div>{children}</div>
  </dialog>
}

export function EmptyOrders() {
  const { t } = useTranslation()
  return <div className="empty-orders"><span className="empty-art"><ClipboardList size={37} strokeWidth={1.45} /><i><Wrench size={14} /></i></span>
    <h3>{t('noOrders')}</h3><p>{t('noOrdersHint')}</p></div>
}
