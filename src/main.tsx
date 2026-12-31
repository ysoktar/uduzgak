import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

const root = document.querySelector('#root')
if (!root) {throw new Error('Missing #root')}
// Keeps the app itself, so it opens without the internet. Never any files.
if (import.meta.env.PROD) {void navigator.serviceWorker?.register('/sw.js')}
createRoot(root).render(<StrictMode><App /></StrictMode>)
