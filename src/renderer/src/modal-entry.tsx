import React from 'react'
import ReactDOM from 'react-dom/client'
import ModalApp from './ModalApp'
import './assets/main.css'

ReactDOM.createRoot(document.getElementById('modal-root') as HTMLElement).render(
  <React.StrictMode>
    <ModalApp />
  </React.StrictMode>
)
