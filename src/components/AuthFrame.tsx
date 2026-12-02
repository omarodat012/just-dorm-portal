import type { ReactNode } from 'react'
import { ThemeButton } from './AccountControls'
import { Brand, LanguageButton } from './UI'

export function AuthFrame({ children }: { children: ReactNode }) {
  return <div className="auth">
    <header className="auth-tools"><div className="header-tools"><LanguageButton /><ThemeButton /></div></header>
    <main className="auth-panel"><Brand masthead />{children}</main>
  </div>
}

