import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App.tsx'
import './i18n'
import './index.css'
import { loadRuleTexts } from './lib/rule-texts'
import { applySavedLook } from './lib/settings'

applySavedLook()
loadRuleTexts()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
