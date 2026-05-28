import { useState } from 'react'
import { login, register } from '../api.js'

export default function Auth({ onLogin }) {
  const [mode, setMode] = useState('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      const fn = mode === 'login' ? login : register
      const data = await fn(username, password)
      if (data.error) setError(data.error)
      else onLogin(data)
    } catch { setError('Koneksi gagal') }
    setLoading(false)
  }

  return (
    <div style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', background:'#0d1117' }}>
      <div style={{ width:360, background:'#161b22', borderRadius:12, padding:32, border:'1px solid #30363d' }}>
        <div style={{ textAlign:'center', marginBottom:28 }}>
          <div style={{ fontSize:32, marginBottom:8 }}>⚡</div>
          <h1 style={{ color:'#58a6ff', fontSize:22, fontWeight:700 }}>VibeCoding</h1>
          <p style={{ color:'#8b949e', fontSize:13, marginTop:4 }}>AI-powered vibe coding platform</p>
        </div>
        <div style={{ display:'flex', marginBottom:20, background:'#0d1117', borderRadius:8, padding:3 }}>
          {['login','register'].map(m => (
            <button key={m} onClick={() => setMode(m)} style={{
              flex:1, padding:'8px 0', borderRadius:6, fontSize:13, fontWeight:600,
              background: mode===m ? '#21262d' : 'transparent',
              color: mode===m ? '#c9d1d9' : '#8b949e', border:'none'
            }}>{m === 'login' ? 'Masuk' : 'Daftar'}</button>
          ))}
        </div>
        <form onSubmit={handleSubmit}>
          <input value={username} onChange={e=>setUsername(e.target.value)} placeholder="Username"
            style={inputStyle} required autoFocus />
          <input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password"
            style={{...inputStyle, marginTop:10}} required />
          {error && <p style={{ color:'#f85149', fontSize:13, marginTop:10 }}>{error}</p>}
          <button type="submit" disabled={loading} style={{
            width:'100%', marginTop:16, padding:'10px 0', borderRadius:8,
            background: loading ? '#21262d' : '#238636', color:'#fff',
            fontSize:14, fontWeight:600, border:'1px solid #2ea043'
          }}>{loading ? 'Loading...' : mode === 'login' ? 'Masuk' : 'Daftar'}</button>
        </form>
        <p style={{ color:'#8b949e', fontSize:12, textAlign:'center', marginTop:20 }}>
          Default admin: <code style={{color:'#58a6ff'}}>admin / admin123</code>
        </p>
      </div>
    </div>
  )
}
const inputStyle = { width:'100%', padding:'10px 12px', background:'#0d1117', border:'1px solid #30363d', borderRadius:8, color:'#c9d1d9', fontSize:14, display:'block' }
