import React from 'react'
import ReactDOM from 'react-dom/client'
import SpotlightApp from './SpotlightApp'
import './assets/main.css'

ReactDOM.createRoot(document.getElementById('spotlight-root') as HTMLElement).render(
  <React.StrictMode>
    <SpotlightApp />
  </React.StrictMode>
)
