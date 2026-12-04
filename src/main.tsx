import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import { installLoginLinkHandler } from './io/loginLink'
import { startPwa } from './io/pwa'
import { installNoSuggest } from './ui/noSuggest'
import './styles/index.css'

installNoSuggest()
installLoginLinkHandler()
startPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
