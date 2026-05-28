import { useState, useEffect } from 'react'
import { getProjects, createProject, deleteProject } from '../api.js'

export default function Dashboard({ user, onOpenProject, onLogout }) {
  const [projects, setProjects] = useState([])
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)

  useEffect(() => { loadProjects() }, [])

  async function loadProjects() {
    setLoading(true)
    const data = await getProjects()
    setProjects(Array.isArray(data) ? data : [])
    setLoading(false)
  }

  async function handleCreate(e) {
    e.preventDefault()
    if (!name.trim()) return
    setCreating(true)
    await createProject(name.trim())
    setName(''); await loadProjects()
    setCreating(false)
  }

  async function handleDelete(id, e) {
    e.stopPropagation()
    if (!confirm('Hapus project ini?')) return
    await deleteProject(id); await loadProjects()
  }

  return (
    <div style={{ minHeight:'100vh', background:'#0d1117', padding:24 }}>
      {/* Header */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:32, maxWidth:900, margin:'0 auto 32px' }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <span style={{ fontSize:24 }}>⚡</span>
          <span style={{ color:'#58a6ff', fontWeight:700, fontSize:20 }}>VibeCoding</span>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:12 }}>
          <span style={{ color:'#8b949e', fontSize:13 }}>👤 {user.username}</span>
          <button onClick={onLogout} style={{ padding:'6px 14px', background:'transparent', border:'1px solid #30363d', borderRadius:6, color:'#8b949e', fontSize:13 }}>Keluar</button>
        </div>
      </div>

      <div style={{ maxWidth:900, margin:'0 auto' }}>
        {/* Create project */}
        <div style={{ background:'#161b22', border:'1px solid #30363d', borderRadius:12, padding:20, marginBottom:28 }}>
          <h2 style={{ color:'#c9d1d9', fontSize:15, fontWeight:600, marginBottom:14 }}>➕ Project Baru</h2>
          <form onSubmit={handleCreate} style={{ display:'flex', gap:10 }}>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="Nama project..."
              style={{ flex:1, padding:'9px 14px', background:'#0d1117', border:'1px solid #30363d', borderRadius:8, color:'#c9d1d9', fontSize:14 }} />
            <button type="submit" disabled={creating} style={{ padding:'9px 20px', background:'#238636', border:'none', borderRadius:8, color:'#fff', fontSize:14, fontWeight:600 }}>
              {creating ? '...' : 'Buat'}
            </button>
          </form>
        </div>

        {/* Projects list */}
        <h2 style={{ color:'#8b949e', fontSize:13, fontWeight:600, marginBottom:14, textTransform:'uppercase', letterSpacing:1 }}>
          Project Anda ({projects.length})
        </h2>
        {loading ? (
          <p style={{ color:'#8b949e', textAlign:'center', padding:40 }}>Memuat...</p>
        ) : projects.length === 0 ? (
          <div style={{ textAlign:'center', padding:60, color:'#8b949e' }}>
            <div style={{ fontSize:48, marginBottom:16 }}>🚀</div>
            <p>Belum ada project. Buat project pertama Anda!</p>
          </div>
        ) : (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(260px, 1fr))', gap:16 }}>
            {projects.map(p => (
              <div key={p.id} onClick={() => onOpenProject(p)}
                style={{ background:'#161b22', border:'1px solid #30363d', borderRadius:12, padding:20, cursor:'pointer', transition:'border-color .15s' }}
                onMouseEnter={e=>e.currentTarget.style.borderColor='#58a6ff'}
                onMouseLeave={e=>e.currentTarget.style.borderColor='#30363d'}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
                  <div>
                    <div style={{ fontSize:22, marginBottom:8 }}>📁</div>
                    <h3 style={{ color:'#c9d1d9', fontWeight:600, fontSize:15, marginBottom:4 }}>{p.name}</h3>
                    <p style={{ color:'#8b949e', fontSize:12 }}>React + Vite</p>
                  </div>
                  <button onClick={e=>handleDelete(p.id, e)}
                    style={{ padding:'4px 8px', background:'transparent', border:'1px solid #30363d', borderRadius:6, color:'#f85149', fontSize:12 }}>
                    🗑
                  </button>
                </div>
                <div style={{ marginTop:14, paddingTop:14, borderTop:'1px solid #21262d', color:'#8b949e', fontSize:12 }}>
                  {new Date(p.createdAt).toLocaleDateString('id-ID', { day:'numeric', month:'short', year:'numeric' })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
