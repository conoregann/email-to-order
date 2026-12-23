import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { startWorkspace } from '../lib/api'
import { ErrorNotice } from './error-notice'

function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  function toggle() {
    const theme = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = theme
    setDark(!dark)
    try { localStorage.setItem('email-to-order-theme', theme) } catch { /* The theme still works when browser storage is unavailable. */ }
  }
  return <button type="button" className="theme" aria-label={dark ? 'Use the light theme' : 'Use the dark theme'} onClick={toggle} />
}

export function Layout() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    startWorkspace().then(() => { if (active) setReady(true) }).catch(error => { if (active) setError(error) })
    return () => { active = false }
  }, [attempt])
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="top">
      <Link to="/orders" className="brand"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 8c13 0 5 16 18 16" /><circle cx="7" cy="8" r="4" /><circle cx="25" cy="24" r="4" /></svg>Email to Order</Link>
      <nav aria-label="Main navigation"><NavLink to="/orders" end>Orders</NavLink><ThemeButton /></nav>
    </header>
    <main id="main-content" tabIndex={-1}>
      {error ? <ErrorNotice error={error} retry={() => { setError(null); setAttempt(value => value + 1) }} /> : ready ? <Outlet /> : <p role="status">Opening your workspace…</p>}
    </main>
    <footer>A demo with a fictional distributor and simulated stock. No emails are sent, and your workspace is deleted after 24 hours.</footer>
  </>
}
