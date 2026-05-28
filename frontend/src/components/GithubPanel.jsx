import { useState, useEffect } from 'react'
import { getGithubStatus, connectGithub, disconnectGithub, pushGithub, pullGithub } from '../api.js'

export default function GithubPanel({ projectId, onPushResult }) {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [repoUrl, setRepoUrl] = useState('')
  const [token, setToken] = useState('')
  const [branch, setBranch] = useState('main')
  const [msg, setMsg] = useState('')

  useEffect(() => { loadStatus() }, [projectId])

  async function loadStatus() {
    const data = await getGithubStatus(projectId)
    setStatus(data)
  }

  async function handleConnect(e) {
    e.preventDefault()
    setLoading(true); setMsg('')
    const data = await connectGithub(projectId, repoUrl, token, branch)
    if (data.error) setMsg('❌ ' + data.error)
    else { setMsg('✅ ' + data.message); setShowForm(false); await loadStatus() }
    setLoading(false)
  }

  async function handleDisconnect() {
    if (!confirm('Disconnect GitHub?')) return
    await disconnectGithub(projectId)
    setStatus({ connected: false }); setMsg('')
  }

  async function handlePush() {
    setLoading(true); setMsg('')
    const data = await pushGithub(projectId, 'Manual push via VibeCoding')
    setMsg(data.error ? '❌ ' + data.error : data.message)
    if (!data.error) { await loadStatus(); onPushResult?.(data.message) }
    setLoading(false)
  }

  async function handlePull() {
    setLoading(true); setMsg('')
    const data = await pullGithub(projectId)
    setMsg(data.error ? '❌ ' + data.error : data.message)
    setLoading(false)
  }

  return (
    <div style={{ padding:12, borderTop:'1px solid #30363d' }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10 }}>
        <span style={{ fontSize:12, fontWeight:600, color:'#8b949e' }}>
          <span style={{ marginRight:6 }}>🐙</span>GitHub
        </span>
        {status?.connected && (
          <span style={{ fontSize:10, color:'#3fb950', background:'#0d2818', padding:'2px 6px', borderRadius:4 }}>
            ● Connected
          </span>
        )}
      </div>

      {!status ? (
        <p style={{ fontSize:11, color:'#484f58' }}>Loading...</p>
      ) : status.connected ? (
        <div>
          <div style={{ fontSize:11, color:'#8b949e', marginBottom:8 }}>
            <div style={{ color:'#c9d1d9', fontWeight:600, marginBottom:2 }}>📦 {status.repoName}</div>
            <div>Branch: <code style={{ color:'#58a6ff' }}>{status.branch}</code></div>
            {status.lastPushed && (
              <div style={{ marginTop:2 }}>
                Last push: {new Date(status.lastPushed).toLocaleString('id-ID', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' })}
              </div>
            )}
          </div>
          <div style={{ display:'flex', gap:6 }}>
            <button onClick={handlePush} disabled={loading}
              style={btnStyle('#238636')}>
              {loading ? '...' : '⬆ Push'}
            </button>
            <button onClick={handlePull} disabled={loading}
              style={btnStyle('#1f6feb')}>
              {loading ? '...' : '⬇ Pull'}
            </button>
            <button onClick={handleDisconnect}
              style={btnStyle('#21262d', '#f85149')}>
              ✕
            </button>
          </div>
        </div>
      ) : (
        <div>
          {!showForm ? (
            <button onClick={() => setShowForm(true)}
              style={{ ...btnStyle('#21262d'), width:'100%', fontSize:12, padding:'7px 10px' }}>
              🔗 Connect GitHub Repo
            </button>
          ) : (
            <form onSubmit={handleConnect}>
              <input value={repoUrl} onChange={e => setRepoUrl(e.target.value)}
                placeholder="https://github.com/user/repo"
                style={inputStyle} required />
              <input value={token} onChange={e => setToken(e.target.value)}
                placeholder="GitHub Access Token (ghp_...)"
                type="password" style={{ ...inputStyle, marginTop:6 }} required />
              <input value={branch} onChange={e => setBranch(e.target.value)}
                placeholder="Branch (default: main)"
                style={{ ...inputStyle, marginTop:6 }} />
              <div style={{ display:'flex', gap:6, marginTop:6 }}>
                <button type="submit" disabled={loading} style={btnStyle('#238636')}>
                  {loading ? '...' : 'Connect'}
                </button>
                <button type="button" onClick={() => setShowForm(false)} style={btnStyle('#21262d')}>
                  Batal
                </button>
              </div>
              <p style={{ fontSize:10, color:'#8b949e', marginTop:6 }}>
                Butuh token dengan scope <code>repo</code>.{' '}
                <a href="https://github.com/settings/tokens/new" target="_blank"
                  style={{ color:'#58a6ff' }}>Buat di sini ↗</a>
              </p>
            </form>
          )}
        </div>
      )}

      {msg && (
        <div style={{ marginTop:8, fontSize:11, color: msg.startsWith('❌') ? '#f85149' : '#3fb950',
          background: msg.startsWith('❌') ? '#2d1010' : '#0d2818', padding:'6px 8px', borderRadius:6 }}>
          {msg}
        </div>
      )}
    </div>
  )
}

const btnStyle = (bg, color = '#fff') => ({
  padding:'5px 10px', background:bg, border:'1px solid #30363d',
  borderRadius:6, color, fontSize:11, fontWeight:600, cursor:'pointer'
})
const inputStyle = {
  width:'100%', padding:'6px 8px', background:'#0d1117', border:'1px solid #30363d',
  borderRadius:6, color:'#c9d1d9', fontSize:11, display:'block'
}
