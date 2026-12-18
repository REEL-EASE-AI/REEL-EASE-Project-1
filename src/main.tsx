import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './styles/index.css'
import { applyTheme, readTheme } from './hooks/useTheme'
import { installThinScroll } from './lib/thinScroll'

try { applyTheme(readTheme()) } catch { /* ignore */ }

// The thin scroll bar, for every scrolling area and the page itself.
installThinScroll()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
