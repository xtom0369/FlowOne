import React from 'react'
import ReactDOM from 'react-dom/client'
import CapsuleApp from './CapsuleApp'
import './assets/main.css'

ReactDOM.createRoot(document.getElementById('capsule-root') as HTMLElement).render(
  <React.StrictMode>
    <CapsuleApp />
  </React.StrictMode>
)
