import { createRoot } from 'react-dom/client'
import Home from './Home.jsx'
import Admin from './Admin.jsx'
import './style.css'

const isAdmin = window.location.pathname.startsWith('/admin')
createRoot(document.getElementById('root')).render(isAdmin ? <Admin /> : <Home />)
