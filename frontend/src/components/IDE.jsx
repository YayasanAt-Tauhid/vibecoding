import { useState, useEffect, useRef } from 'react'
import { getFileTree, getFile, saveFile, sendChatStream, buildProjectStream, getChatHistory, clearChatHistory, deployProjectStream, getDeployment } from '../api.js'
import GithubPanel from './GithubPanel.jsx'

export default function IDE({ project, user, onBack, onLogout }) {
  const [tree, setTree] = useState([])
  const [openFile, setOpenFile] = useState(null)
  const [content, setContent] = useState('')
  const [chat, setChat] = useState([])
  const [input, setInput] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [building, setBuilding] = useState(false)
  const [buildMsg, setBuildMsg] = useState('')
  const [buildLog, setBuildLog] = useState([])
  const [previewUrl, setPreviewUrl] = useState('')
  const [showPreview, setShowPreview] = useState(false)
  const [deploying, setDeploying] = useState(false)
  const [deployUrl, setDeployUrl] = useState('')
  const chatEndRef = useRef()

  useEffect(() => {
    loadTree()
    loadChatHistory()
    loadDeployment()
  }, [project.id])

  async function loadDeployment() {
    const data = await getDeployment(project.id)
    if (data?.deployed) setDeployUrl(data.url)
  }

  async function loadChatHistory() {
    const data = await getChatHistory(project.id)
    if (Array.isArray(data) && data.length > 0) {
      setChat(data.map(h => ({ role: h.role, content: h.content, ts: h.created_at, fromDb: true })))
    }
  }

  async function handleClearChat() {
    if (!confirm('Hapus semua chat history?')) return
    await clearChatHistory(project.id)
    setChat([])
  }
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [chat])

  async function loadTree() {
    const data = await getFileTree(project.id)
    setTree(Array.isArray(data) ? data : [])
  }

  async function openFileHandler(path) {
    const data = await getFile(project.id, path)
    setOpenFile(path)
    setContent(data.content || '')
  }

  async function handleChat(e) {
    e.preventDefault()
    if (!input.trim() || aiLoading) return
    const msg = input.trim()
    setInput('')
    const historySnapshot = [...chat]
    setChat(prev => [...prev, { role: 'user', content: msg, ts: Math.floor(Date.now()/1000) }])
    setAiLoading(true)

    setChat(prev => [...prev, { role: 'assistant', content: '', streaming: true }])

    let fullText = ''

    try {
      await sendChatStream(
        project.id, msg, historySnapshot, openFile, content,
        (chunk) => {
          fullText += chunk
          setChat(prev => {
            const copy = [...prev]
            const last = copy[copy.length - 1]
            if (last?.streaming) copy[copy.length - 1] = { ...last, content: fullText }
            return copy
          })
        },
        async ({ appliedFiles, pushResult }) => {
          setChat(prev => {
            const copy = [...prev]
            const last = copy[copy.length - 1]
            if (last?.streaming) copy[copy.length - 1] = { role: 'assistant', content: fullText, ts: Math.floor(Date.now()/1000) }
            return copy
          })
          if (appliedFiles?.length > 0) {
            let msg = `✅ AI mengupdate: ${appliedFiles.join(', ')}`
            if (pushResult?.pushed) msg += ` · 🐙 pushed to ${pushResult.repo}`
            else if (pushResult?.error) msg += ` · ⚠️ push gagal: ${pushResult.error}`
            setBuildMsg(msg)
            await loadTree()
            if (openFile && appliedFiles.includes(openFile)) {
              const refreshed = await getFile(project.id, openFile)
              setContent(refreshed.content || '')
            }
          }
          setAiLoading(false)
        },
        (errMsg) => {
          setChat(prev => {
            const copy = [...prev]
            const last = copy[copy.length - 1]
            if (last?.streaming) copy[copy.length - 1] = { role: 'assistant', content: '❌ ' + errMsg }
            return copy
          })
          setAiLoading(false)
        }
      )
    } catch (err) {
      setChat(prev => {
        const copy = [...prev]
        const last = copy[copy.length - 1]
        if (last?.streaming) copy[copy.length - 1] = { role: 'assistant', content: '❌ ' + err.message }
        return copy
      })
      setAiLoading(false)
    }
  }

  async function handleBuild() {
    setBuilding(true)
    setShowPreview(false)
    setBuildMsg('🔨 Memulai build...')
    setBuildLog([])
    try {
      await buildProjectStream(
        project.id,
        (progress) => {
          setBuildMsg(progress.message)
          setBuildLog(prev => [...prev, progress.message])
        },
        (result) => {
          setBuildMsg('✅ Build berhasil!')
          setBuildLog(prev => [...prev, '✅ Build berhasil!'])
          setPreviewUrl(result.previewUrl)
          setShowPreview(true)
          setBuilding(false)
        },
        (errMsg) => {
          setBuildMsg('❌ Build gagal: ' + errMsg)
          setBuildLog(prev => [...prev, '❌ ' + errMsg])
          setBuilding(false)
        }
      )
    } catch (err) {
      setBuildMsg('❌ Error: ' + err.message)
      setBuildLog(prev => [...prev, '❌ ' + err.message])
      setBuilding(false)
    }
  }

  async function handleDeploy() {
    if (deploying) return
    setDeploying(true)
    setBuildMsg('☁️ Memulai deploy ke Cloudflare...')
    setBuildLog([])
    try {
      await deployProjectStream(
        project.id,
        (progress) => {
          setBuildMsg(progress.message)
          setBuildLog(prev => [...prev, progress.message])
        },
        (result) => {
          setBuildMsg('✅ Deploy berhasil!')
          setBuildLog(prev => [...prev, '✅ Deploy berhasil!'])
          setDeployUrl(result.url)
          setDeploying(false)
        },
        (errMsg) => {
          setBuildMsg('❌ ' + errMsg)
          setBuildLog(prev => [...prev, '❌ ' + errMsg])
          setDeploying(false)
        }
      )
    } catch (err) {
      setBuildMsg('❌ Error: ' + err.message)
      setDeploying(false)
    }
  }

  return (
    <div style={{ height:'100vh', display:'flex', flexDirection:'column', background:'#0d1117' }}>
      {/* Topbar */}
      <div style={{ height:46, background:'#161b22', borderBottom:'1px solid #30363d', display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 14px', flexShrink:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:12 }}>
          <button onClick={onBack} style={{ background:'transparent', border:'none', color:'#8b949e', fontSize:18, lineHeight:1 }}>←</button>
          <span style={{ color:'#58a6ff', fontSize:13, fontWeight:600 }}>⚡ {project.name}</span>
          {openFile && <span style={{ color:'#8b949e', fontSize:12 }}>/ {openFile} <span style={{ color:'#484f58', fontSize:10 }}>read-only</span></span>}
        </div>
        <div style={{ display:'flex', gap:8 }}>
          <button onClick={handleBuild} disabled={building} style={btnStyle('#238636', '#2ea043')}>
            {building ? '⏳ Building...' : '🚀 Build & Preview'}
          </button>
          <button
            onClick={handleDeploy}
            disabled={deploying}
            title={!previewUrl && !deployUrl ? 'Build dulu sebelum deploy' : 'Deploy ke Cloudflare Pages'}
            style={btnStyle('#7c3aed', '#8b5cf6')}>
            {deploying ? '⏳ Deploying...' : '🌐 Deploy'}
          </button>
          <button onClick={onLogout} style={btnStyle('#21262d', '#30363d')}>Keluar</button>
        </div>
      </div>

      {/* Live deploy URL bar */}
      {deployUrl && (
        <div style={{ background:'#0d1117', borderBottom:'1px solid #30363d', padding:'5px 14px', display:'flex', alignItems:'center', gap:8 }}>
          <span style={{ fontSize:11, color:'#8b949e' }}>🌐 Live:</span>
          <a href={deployUrl} target="_blank" rel="noreferrer"
            style={{ fontSize:12, color:'#58a6ff', textDecoration:'none', fontFamily:'monospace' }}>
            {deployUrl}
          </a>
          <span style={{ fontSize:10, color:'#484f58' }}>— Cloudflare Pages</span>
        </div>
      )}

      {/* Build / deploy progress */}
      {(buildMsg || buildLog.length > 0) && (
        <div style={{ background:'#161b22', borderBottom:'1px solid #30363d', padding:'8px 14px' }}>
          <div style={{ fontSize:12, color: buildMsg.includes('❌') ? '#f85149' : buildMsg.includes('✅') ? '#3fb950' : '#e3b341', marginBottom: buildLog.length > 1 ? 6 : 0 }}>
            {buildMsg}
          </div>
          {buildLog.length > 1 && (
            <div style={{ display:'flex', flexDirection:'column', gap:2, marginTop:4 }}>
              {buildLog.map((log, i) => (
                <div key={i} style={{ display:'flex', alignItems:'center', gap:6, fontSize:11, color: i === buildLog.length - 1 ? '#c9d1d9' : '#484f58' }}>
                  <span style={{ color: log.includes('❌') ? '#f85149' : log.includes('✅') ? '#3fb950' : i === buildLog.length - 1 ? '#e3b341' : '#3fb950' }}>
                    {log.includes('❌') ? '✗' : log.includes('✅') ? '✓' : i === buildLog.length - 1 ? '▶' : '✓'}
                  </span>
                  {log}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main layout */}
      <div style={{ flex:1, display:'flex', overflow:'hidden' }}>
        {/* File tree */}
        <div style={{ width:200, background:'#161b22', borderRight:'1px solid #30363d', overflowY:'auto', flexShrink:0 }}>
          <div style={{ padding:'10px 12px', color:'#8b949e', fontSize:11, fontWeight:700, textTransform:'uppercase', letterSpacing:1 }}>
            Files
          </div>
          <FileTree items={tree} onOpen={openFileHandler} openFile={openFile} />
          <GithubPanel projectId={project.id} onPushResult={(msg) => setBuildMsg('🐙 ' + msg)} />
        </div>

        <div style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
          {openFile ? (
            <textarea value={content} onChange={e=>setContent(e.target.value)}
              style={{ flex:1, background:'#0d1117', color:'#c9d1d9', border:'none', padding:16,
                fontFamily:"'Courier New', Consolas, monospace", fontSize:13, lineHeight:1.6,
                resize:'none', tabSize:2, outline:'none' }}
              spellCheck={false} />
          ) : (
            <div style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', color:'#8b949e' }}>
              <div style={{ textAlign:'center' }}>
                <div style={{ fontSize:48, marginBottom:12 }}>📝</div>
                <p style={{ fontSize:14 }}>Pilih file untuk mulai edit</p>
              </div>
            </div>
          )}
        </div>

        {/* Preview panel */}
        {showPreview && (
          <div style={{ width:400, borderLeft:'1px solid #30363d', display:'flex', flexDirection:'column', flexShrink:0 }}>
            <div style={{ padding:'8px 12px', background:'#161b22', borderBottom:'1px solid #30363d', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <span style={{ color:'#8b949e', fontSize:12, fontWeight:600 }}>Preview</span>
              <div style={{ display:'flex', gap:8 }}>
                <a href={previewUrl} target="_blank" style={{ color:'#58a6ff', fontSize:12 }}>↗ Buka</a>
                <button onClick={()=>setShowPreview(false)} style={{ background:'none', border:'none', color:'#8b949e', fontSize:14 }}>✕</button>
              </div>
            </div>
            <iframe src={previewUrl} style={{ flex:1, border:'none', background:'#fff' }} title="preview" />
          </div>
        )}

        {/* Chat */}
        <div style={{ width:320, borderLeft:'1px solid #30363d', display:'flex', flexDirection:'column', flexShrink:0 }}>
          <div style={{ padding:'10px 14px', background:'#161b22', borderBottom:'1px solid #30363d' }}>
            <span style={{ color:'#c9d1d9', fontSize:13, fontWeight:600 }}>🤖 AI Chat</span>
            <button onClick={handleClearChat} title="Hapus chat history"
              style={{ background:'transparent', border:'none', color:'#8b949e', fontSize:12, cursor:'pointer' }}>🗑</button>
          </div>
          <div style={{ flex:1, overflowY:'auto', padding:12, display:'flex', flexDirection:'column', gap:10 }}>
            {chat.length === 0 && (
              <div style={{ textAlign:'center', color:'#8b949e', fontSize:13, marginTop:20 }}>
                <p>Tanya AI untuk generate atau edit kode!</p>
                <p style={{ fontSize:11, marginTop:4, color:'#484f58' }}>Chat tersimpan otomatis per project</p>
                <div style={{ marginTop:16, display:'flex', flexDirection:'column', gap:8 }}>
                  {['Buat halaman landing page modern', 'Tambah dark mode toggle', 'Buat form kontak dengan validasi'].map(s => (
                    <button key={s} onClick={()=>setInput(s)} style={{ padding:'6px 10px', background:'#21262d', border:'1px solid #30363d', borderRadius:6, color:'#8b949e', fontSize:12, textAlign:'left' }}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {chat.map((m, i) => {
              const isFirstNew = i > 0 && chat[i-1]?.fromDb && !m.fromDb
              const timeStr = m.ts ? new Date(m.ts * 1000).toLocaleTimeString('id-ID', { hour:'2-digit', minute:'2-digit' }) : ''
              return (
                <div key={i}>
                  {isFirstNew && (
                    <div style={{ display:'flex', alignItems:'center', gap:8, margin:'8px 0' }}>
                      <div style={{ flex:1, height:1, background:'#30363d' }} />
                      <span style={{ color:'#8b949e', fontSize:11 }}>Sesi ini</span>
                      <div style={{ flex:1, height:1, background:'#30363d' }} />
                    </div>
                  )}
                  <div style={{ display:'flex', flexDirection:'column', gap:2, alignItems: m.role==='user' ? 'flex-end' : 'flex-start' }}>
                    <div style={{
                      maxWidth:'90%', padding:'8px 12px', borderRadius:10, fontSize:13, lineHeight:1.5, whiteSpace:'pre-wrap', wordBreak:'break-word',
                      background: m.role==='user' ? '#1f6feb' : '#21262d',
                      color: '#c9d1d9',
                      opacity: m.fromDb ? 0.75 : 1,
                    }}>
                      {m.content}
                      {m.streaming && <span style={{ display:'inline-block', width:2, height:'1em', background:'#58a6ff', marginLeft:2, verticalAlign:'text-bottom', animation:'blink 1s step-end infinite' }} />}
                    </div>
                    {timeStr && <span style={{ fontSize:10, color:'#484f58', padding:'0 4px' }}>{timeStr}</span>}
                  </div>
                </div>
              )
            })}
            {aiLoading && (
              <div style={{ display:'flex', gap:4, padding:'8px 12px', background:'#21262d', borderRadius:10, width:'fit-content' }}>
                {[0,1,2].map(i=>(
                  <div key={i} style={{ width:6, height:6, background:'#8b949e', borderRadius:'50%', animation:`bounce .8s ${i*0.15}s infinite` }} />
                ))}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
          <form onSubmit={handleChat} style={{ padding:10, borderTop:'1px solid #30363d', display:'flex', gap:8 }}>
            <textarea value={input} onChange={e=>setInput(e.target.value)}
              onKeyDown={e=>{ if (e.key==='Enter' && !e.shiftKey) { e.preventDefault(); handleChat(e) } }}
              placeholder="Minta AI untuk..." rows={2}
              style={{ flex:1, background:'#0d1117', border:'1px solid #30363d', borderRadius:8, color:'#c9d1d9', fontSize:13, padding:'8px 10px', resize:'none' }} />
            <button type="submit" disabled={aiLoading}
              style={{ padding:'8px 12px', background:'#238636', border:'none', borderRadius:8, color:'#fff', fontSize:16, alignSelf:'flex-end' }}>➤</button>
          </form>
        </div>
      </div>

      <style>{`@keyframes bounce { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-5px)} } @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }`}</style>
    </div>
  )
}

function FileTree({ items, onOpen, openFile, depth = 0 }) {
  return (
    <div>
      {items.map(item => (
        <div key={item.path}>
          <div onClick={() => !item.isDir && onOpen(item.path)}
            style={{ padding:`5px 12px 5px ${12 + depth*14}px`, fontSize:12, cursor: item.isDir ? 'default' : 'pointer',
              color: openFile === item.path ? '#58a6ff' : item.isDir ? '#8b949e' : '#c9d1d9',
              background: openFile === item.path ? '#1f2937' : 'transparent',
              display:'flex', alignItems:'center', gap:6 }}
            onMouseEnter={e=>{ if(openFile!==item.path) e.currentTarget.style.background='#21262d' }}
            onMouseLeave={e=>{ if(openFile!==item.path) e.currentTarget.style.background='transparent' }}>
            <span>{item.isDir ? '📂' : getFileIcon(item.name)}</span>
            <span>{item.name}</span>
          </div>
          {item.isDir && item.children && <FileTree items={item.children} onOpen={onOpen} openFile={openFile} depth={depth+1} />}
        </div>
      ))}
    </div>
  )
}

function getFileIcon(name) {
  if (name.endsWith('.jsx') || name.endsWith('.tsx')) return '⚛️'
  if (name.endsWith('.js') || name.endsWith('.ts')) return '📜'
  if (name.endsWith('.css')) return '🎨'
  if (name.endsWith('.html')) return '🌐'
  if (name.endsWith('.json')) return '📋'
  return '📄'
}

function btnStyle(bg, hover) {
  return { padding:'6px 12px', background:bg, border:'none', borderRadius:6, color:'#fff', fontSize:12, fontWeight:600, cursor:'pointer' }
}
