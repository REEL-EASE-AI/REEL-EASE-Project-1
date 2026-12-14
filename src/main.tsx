import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './styles/index.css'
import { applyTheme } from './hooks/useTheme'

try { applyTheme(localStorage.getItem('taskflow.theme') === 'dark' ? 'dark' : 'light') } catch { /* ignore */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
