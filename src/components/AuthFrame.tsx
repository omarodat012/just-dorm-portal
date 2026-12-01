import type { ReactNode } from 'react'
import { ThemeButton } from './AccountControls'
import { Brand, LanguageButton } from './UI'

export function AuthFrame({ children }: { children: ReactNode }) {
  return <div className="auth">
    <header><Brand /><div className="header-tools"><LanguageButton /><ThemeButton /></div></header>
    <main className="auth-panel">{children}</main>
  </div>
}

