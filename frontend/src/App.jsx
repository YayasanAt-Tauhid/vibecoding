import { useState, useEffect } from 'react'
import Auth from './components/Auth.jsx'
import Dashboard from './components/Dashboard.jsx'
import IDE from './components/IDE.jsx'

export default function App() {
  const [user, setUser] = useState(null)
  const [project, setProject] = useState(null)

  useEffect(() => {
    const token = localStorage.getItem('vc_token')
    const username = localStorage.getItem('vc_user')
    if (token && username) setUser({ token, username })
  }, [])

  function handleLogin(data) {
    localStorage.setItem('vc_token', data.token)
    localStorage.setItem('vc_user', data.username)
    setUser(data)
  }
  function handleLogout() {
    localStorage.clear()
    setUser(null)
    setProject(null)
  }

  if (!user) return <Auth onLogin={handleLogin} />
  if (project) return <IDE project={project} user={user} onBack={() => setProject(null)} onLogout={handleLogout} />
  return <Dashboard user={user} onOpenProject={setProject} onLogout={handleLogout} />
}
