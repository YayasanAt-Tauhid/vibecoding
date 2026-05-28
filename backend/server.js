import express from 'express';
import { userDb, projectDb, chatDb, githubDb, deploymentDb } from './db.js';
import { ensureCFProject, deployCFPages } from './deploy.js';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, rmSync, unlinkSync } from 'fs';
import { join, dirname, extname, relative } from 'path';
import { fileURLToPath } from 'url';
import { exec, spawn } from 'child_process';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';

const execAsync = promisify(exec);
const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = 3200;

const JWT_SECRET = 'vibecoding-secret-2024-attauhid';
const PROJECTS_DIR = '/home/attauhid/vibecoding/projects';
const CLAUDE_PROXY = 'http://127.0.0.1:9090/v1/messages';
const PREVIEW_BASE_PORT = 3300;
const MAX_PREVIEW_SLOTS = 5;

const existingAdmin = userDb.find('admin');
if (!existingAdmin) {
  const adminHash = bcrypt.hashSync('admin123', 10);
  userDb.create('admin', adminHash, 'admin');
  console.log('[DB] Admin user created');
}

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '10mb' }));

app.use('/preview', (req, res, next) => {
  const parts = req.path.split('/').filter(Boolean);
  const projectId = parts[0];
  if (!projectId) return res.status(404).json({ error: 'No project' });
  const distPath = join(PROJECTS_DIR, projectId, 'dist');
  if (!existsSync(distPath)) return res.status(404).send('Preview not built yet. Build first.');
  const filePath = parts.slice(1).join('/') || 'index.html';
  const fullPath = join(distPath, filePath);
  if (existsSync(fullPath) && statSync(fullPath).isFile()) {
    res.sendFile(fullPath);
  } else {
    res.sendFile(join(distPath, 'index.html'));
  }
});

function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch { res.status(401).json({ error: 'Invalid token' }); }
}

// ── AUTH ──────────────────────────────────────────────
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const user = userDb.find(username);
  if (!user || !bcrypt.compareSync(password, user.password))
    return res.status(401).json({ error: 'Username/password salah' });
  const token = jwt.sign({ username, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, username, role: user.role });
});

app.post('/api/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username & password wajib' });
  if (userDb.find(username)) return res.status(400).json({ error: 'Username sudah ada' });
  const hash = bcrypt.hashSync(password, 10);
  userDb.create(username, hash, 'user');
  const token = jwt.sign({ username, role: 'user' }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, username, role: 'user' });
});

// ── PROJECTS ──────────────────────────────────────────
app.get('/api/projects', auth, (req, res) => {
  const projects = projectDb.list(req.user.username, req.user.role);
  res.json(projects.map(p => ({ ...p, createdAt: p.created_at * 1000 })));
});

app.post('/api/projects', auth, async (req, res) => {
  const { name, template = 'react' } = req.body;
  if (!name) return res.status(400).json({ error: 'Nama project wajib' });
  const id = uuidv4().slice(0, 8);
  const projectDir = join(PROJECTS_DIR, id);
  mkdirSync(projectDir, { recursive: true });

  projectDb.create(id, name, req.user.username, template);

  const srcDir = join(projectDir, 'src');
  mkdirSync(srcDir, { recursive: true });
  mkdirSync(join(projectDir, 'public'), { recursive: true });

  writeFileSync(join(projectDir, 'index.html'), `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${name}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>`);

  writeFileSync(join(projectDir, 'package.json'), JSON.stringify({
    name: id, version: '0.1.0', private: true, type: 'module',
    scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
    dependencies: { react: '^18.2.0', 'react-dom': '^18.2.0' },
    devDependencies: { '@vitejs/plugin-react': '^4.2.0', vite: '^5.0.0' }
  }, null, 2));

  writeFileSync(join(projectDir, 'vite.config.js'), `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({ plugins: [react()], base: '/preview/${id}/' })`);

  writeFileSync(join(srcDir, 'main.jsx'), `import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'
createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)`);

  writeFileSync(join(srcDir, 'App.jsx'), `import { useState } from 'react'
import './App.css'

export default function App() {
  const [count, setCount] = useState(0)
  return (
    <div className="app">
      <h1>${name}</h1>
      <p>Edit <code>src/App.jsx</code> untuk mulai coding</p>
      <button onClick={() => setCount(c => c + 1)}>Count: {count}</button>
    </div>
  )
}`);

  writeFileSync(join(srcDir, 'index.css'), `* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: system-ui, sans-serif; background: #0f0f0f; color: #fff; min-height: 100vh; }`);

  writeFileSync(join(srcDir, 'App.css'), `.app { max-width: 800px; margin: 0 auto; padding: 2rem; text-align: center; }
h1 { font-size: 2rem; margin-bottom: 1rem; color: #61dafb; }
p { margin-bottom: 1.5rem; color: #aaa; }
button { padding: .6rem 1.5rem; background: #61dafb; color: #000; border: none; border-radius: 6px; font-size: 1rem; cursor: pointer; }
button:hover { background: #21a1c4; }`);

  res.json({ id, name, owner: req.user.username, template, createdAt: Date.now(), message: 'Project dibuat!' });
});

app.delete('/api/projects/:id', auth, (req, res) => {
  const project = projectDb.find(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project tidak ditemukan' });
  if (project.owner !== req.user.username && req.user.role !== 'admin')
    return res.status(403).json({ error: 'Bukan project Anda' });
  projectDb.delete(req.params.id);
  const projectDir = join(PROJECTS_DIR, req.params.id);
  if (existsSync(projectDir)) rmSync(projectDir, { recursive: true, force: true });
  exec(`docker volume rm vibecoding-nm-${req.params.id} 2>/dev/null || true`);
  res.json({ message: 'Project dihapus' });
});

// ── FILES ─────────────────────────────────────────────
function getFileTree(dir, base) {
  const items = [];
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || name === 'node_modules' || name === 'dist') continue;
    const full = join(dir, name);
    const rel = relative(base, full);
    const isDir = statSync(full).isDirectory();
    items.push({ name, path: rel, isDir, children: isDir ? getFileTree(full, base) : undefined });
  }
  return items.sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name));
}

app.get('/api/projects/:id/files', auth, (req, res) => {
  const projectDir = join(PROJECTS_DIR, req.params.id);
  if (!existsSync(projectDir)) return res.status(404).json({ error: 'Project tidak ditemukan' });
  res.json(getFileTree(projectDir, projectDir));
});

app.get('/api/projects/:id/files/*', auth, (req, res) => {
  const filePath = join(PROJECTS_DIR, req.params.id, req.params[0]);
  if (!existsSync(filePath)) return res.status(404).json({ error: 'File tidak ditemukan' });
  res.json({ content: readFileSync(filePath, 'utf-8'), path: req.params[0] });
});

app.put('/api/projects/:id/files/*', auth, (req, res) => {
  const filePath = join(PROJECTS_DIR, req.params.id, req.params[0]);
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, req.body.content || '');
  res.json({ message: 'File disimpan' });
});

app.delete('/api/projects/:id/files/*', auth, (req, res) => {
  const filePath = join(PROJECTS_DIR, req.params.id, req.params[0]);
  if (!existsSync(filePath)) return res.status(404).json({ error: 'File tidak ditemukan' });
  unlinkSync(filePath);
  res.json({ message: 'File dihapus' });
});

app.post('/api/projects/:id/files', auth, (req, res) => {
  const { path: filePath, content = '' } = req.body;
  const fullPath = join(PROJECTS_DIR, req.params.id, filePath);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content);
  res.json({ message: 'File dibuat', path: filePath });
});

// ── SMART CONTEXT SELECTION ───────────────────────────
function buildSmartContext(projectDir, message, currentFile, currentContent) {
  const allFiles = [];

  function walkDir(dir, base, depth = 0) {
    if (depth > 4) return;
    for (const name of readdirSync(dir)) {
      if (name.startsWith('.') || name === 'node_modules' || name === 'dist') continue;
      const full = join(dir, name);
      const rel = relative(base, full);
      if (statSync(full).isDirectory()) {
        walkDir(full, base, depth + 1);
      } else if (['.jsx','.js','.tsx','.ts','.css','.html','.json'].includes(extname(name))) {
        allFiles.push({ name, path: rel, full });
      }
    }
  }
  walkDir(projectDir, projectDir);

  const msgLower = message.toLowerCase();
  const relevant = new Set();

  if (currentFile) relevant.add(currentFile);

  for (const f of allFiles) {
    if (msgLower.includes(f.name.toLowerCase()) || msgLower.includes(f.path.toLowerCase())) {
      relevant.add(f.path);
    }
  }

  const keywordMap = {
    'app': ['src/App.jsx', 'src/App.tsx', 'src/App.js'],
    'style': ['src/App.css', 'src/index.css'],
    'css': ['src/App.css', 'src/index.css'],
    'main': ['src/main.jsx', 'src/main.tsx'],
    'index': ['index.html', 'src/index.css'],
    'route': ['src/App.jsx', 'src/router.jsx'],
    'component': ['src/App.jsx'],
    'layout': ['src/App.jsx', 'src/App.css'],
    'header': ['src/App.jsx', 'src/App.css'],
    'footer': ['src/App.jsx', 'src/App.css'],
    'warna': ['src/App.css', 'src/index.css'],
    'color': ['src/App.css', 'src/index.css'],
    'font': ['src/App.css', 'src/index.css'],
    'background': ['src/App.css', 'src/index.css'],
    'button': ['src/App.jsx', 'src/App.css'],
    'form': ['src/App.jsx'],
    'input': ['src/App.jsx'],
    'modal': ['src/App.jsx', 'src/App.css'],
    'navbar': ['src/App.jsx', 'src/App.css'],
    'landing': ['src/App.jsx', 'src/App.css'],
    'dark': ['src/App.css', 'src/index.css', 'src/App.jsx'],
    'animasi': ['src/App.css'],
    'animation': ['src/App.css'],
  };
  for (const [keyword, files] of Object.entries(keywordMap)) {
    if (msgLower.includes(keyword)) {
      for (const f of files) relevant.add(f);
    }
  }

  if (relevant.size === 0 || (relevant.size === 1 && relevant.has(currentFile))) {
    for (const f of allFiles) {
      if (['src/App.jsx','src/App.tsx','src/App.js'].includes(f.path)) relevant.add(f.path);
      if (['src/App.css','src/index.css'].includes(f.path)) relevant.add(f.path);
    }
  }

  if (currentContent) {
    const importRegex = /import\s+.*?from\s+['"](\..*?)['"]/g;
    let m;
    while ((m = importRegex.exec(currentContent)) !== null) {
      const importPath = m[1];
      for (const f of allFiles) {
        if (f.path.includes(importPath.replace('./', 'src/')) ||
            f.path.includes(importPath.replace('./', ''))) {
          relevant.add(f.path);
        }
      }
    }
  }

  const fileTree = allFiles.map(f => `  ${f.path}`).join('\n');

  let relevantContent = '';
  for (const f of allFiles) {
    if (!relevant.has(f.path)) continue;
    try {
      const fc = readFileSync(f.full, 'utf-8');
      const snippet = fc.length > 6000 ? fc.slice(0, 6000) + '\n... [dipotong]' : fc;
      relevantContent += `\n\n=== ${f.path} ===\n${snippet}`;
    } catch {}
  }

  const notRelevant = allFiles.filter(f => !relevant.has(f.path)).map(f => f.path);
  const notRelevantNote = notRelevant.length > 0
    ? `\n\nFile lain (tidak ditampilkan, minta jika perlu): ${notRelevant.join(', ')}`
    : '';

  return {
    fileTree,
    relevantContent,
    notRelevantNote,
    relevantFiles: [...relevant],
    totalFiles: allFiles.length,
  };
}

// ── CHAT HISTORY ──────────────────────────────────────
app.get('/api/projects/:id/chat-history', auth, (req, res) => {
  const project = projectDb.find(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project tidak ditemukan' });
  const history = chatDb.getAll(req.params.id);
  res.json(history);
});

app.delete('/api/projects/:id/chat-history', auth, (req, res) => {
  const project = projectDb.find(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project tidak ditemukan' });
  chatDb.clear(req.params.id);
  res.json({ message: 'Chat history dihapus' });
});

// ── AI CHAT ───────────────────────────────────────────
app.post('/api/projects/:id/chat', auth, async (req, res) => {
  const { message, history = [], currentFile, currentContent } = req.body;
  const projectDir = join(PROJECTS_DIR, req.params.id);
  if (!existsSync(projectDir)) return res.status(404).json({ error: 'Project tidak ditemukan' });

  const ctx = buildSmartContext(projectDir, message, currentFile, currentContent);
  console.log(`[CHAT] relevant: ${ctx.relevantFiles.join(', ')} | total: ${ctx.totalFiles}`);

  const systemPrompt = `Kamu adalah AI coding assistant untuk platform vibe coding berbasis React + Vite.

Struktur file project:
${ctx.fileTree}

File relevan dengan permintaan user:${ctx.relevantContent}${ctx.notRelevantNote}

${currentFile ? `User sedang membuka file: ${currentFile}` : ''}

ATURAN RESPONS:
1. Jika user meminta perubahan kode, SELALU berikan kode lengkap dalam format:
   ===FILE: path/ke/file.jsx===
   [isi kode lengkap]
   ===ENDFILE===
2. Bisa update beberapa file sekaligus dengan format yang sama.
3. Setelah blok file, berikan penjelasan singkat apa yang diubah.
4. Gunakan React + Vite best practices.
5. Untuk styling gunakan CSS murni atau inline styles (tidak ada Tailwind).
6. Jika hanya menjawab pertanyaan, jawab langsung tanpa blok FILE.
7. Jika butuh file lain yang tidak ditampilkan, sebutkan nama filenya.`;

  const dbHistory = chatDb.getRecent(req.params.id, 10);
  const messages = [
    ...dbHistory.map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: message }
  ];

  chatDb.add(req.params.id, 'user', message);

  try {
    const response = await fetch(CLAUDE_PROXY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: 8000, system: systemPrompt, messages })
    });
    const data = await response.json();
    const text = data.content?.[0]?.text || data.error || 'Error';

    chatDb.add(req.params.id, 'assistant', text);
    chatDb.prune(req.params.id);
    projectDb.touch(req.params.id);

    const fileRegex = /===FILE: (.+?)===\n([\s\S]+?)===ENDFILE===/g;
    const appliedFiles = [];
    let match;
    while ((match = fileRegex.exec(text)) !== null) {
      const [, filePath, content] = match;
      const fullPath = join(projectDir, filePath.trim());
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, content.trim());
      appliedFiles.push(filePath.trim());
    }

    res.json({ reply: text, appliedFiles });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── AI CHAT STREAM ────────────────────────────────────
app.post('/api/projects/:id/chat/stream', auth, async (req, res) => {
  const { message, history = [], currentFile, currentContent } = req.body;
  const projectDir = join(PROJECTS_DIR, req.params.id);
  if (!existsSync(projectDir)) return res.status(404).json({ error: 'Project tidak ditemukan' });

  const ctx = buildSmartContext(projectDir, message, currentFile, currentContent);
  console.log(`[STREAM] relevant: ${ctx.relevantFiles.join(', ')} | total: ${ctx.totalFiles}`);

  const systemPrompt = `Kamu adalah AI coding assistant untuk platform vibe coding berbasis React + Vite.

Struktur file project:
${ctx.fileTree}

File relevan dengan permintaan user:${ctx.relevantContent}${ctx.notRelevantNote}

${currentFile ? `User sedang membuka file: ${currentFile}` : ''}

ATURAN RESPONS:
1. Jika user meminta perubahan kode, SELALU berikan kode lengkap dalam format:
   ===FILE: path/ke/file.jsx===
   [isi kode lengkap]
   ===ENDFILE===
2. Bisa update beberapa file sekaligus dengan format yang sama.
3. Setelah blok file, berikan penjelasan singkat apa yang diubah.
4. Gunakan React + Vite best practices.
5. Untuk styling gunakan CSS murni atau inline styles (tidak ada Tailwind).
6. Jika hanya menjawab pertanyaan, jawab langsung tanpa blok FILE.
7. Jika butuh file lain yang tidak ditampilkan, sebutkan nama filenya.`;

  const dbHistory = chatDb.getRecent(req.params.id, 10);
  const messages = [
    ...dbHistory.map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: message }
  ];

  chatDb.add(req.params.id, 'user', message);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'X-Accel-Buffering': 'no',
    'Connection': 'keep-alive',
  });
  res.flushHeaders();

  const sendEvent = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    const response = await fetch(CLAUDE_PROXY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stream': '1' },
      body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: 8000, system: systemPrompt, messages })
    });

    if (!response.ok) {
      sendEvent({ error: `Proxy error: ${response.status}` });
      res.write('data: [DONE]\n\n'); res.end(); return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const raw = trimmed.slice(6);
        if (raw === '[DONE]') continue;
        try {
          const obj = JSON.parse(raw);
          if (obj.text) {
            fullText += obj.text;
            sendEvent({ text: obj.text });
          }
          if (obj.done && obj.fullText) fullText = obj.fullText;
          if (obj.error) sendEvent({ error: obj.error });
        } catch {}
      }
    }

    const fileRegex = /===FILE: (.+?)===\n([\s\S]+?)===ENDFILE===/g;
    const appliedFiles = [];
    let match;
    while ((match = fileRegex.exec(fullText)) !== null) {
      const [, filePath, fileContent] = match;
      const fullPath = join(projectDir, filePath.trim());
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, fileContent.trim());
      appliedFiles.push(filePath.trim());
    }

    chatDb.add(req.params.id, 'assistant', fullText);
    chatDb.prune(req.params.id);
    projectDb.touch(req.params.id);

    let pushResult = null;
    if (appliedFiles.length > 0) {
      const conn = githubDb.get(req.params.id);
      if (conn) {
        try {
          const projectDir2 = join(PROJECTS_DIR, req.params.id);
          const authUrl = buildAuthUrl(conn.repo_url.endsWith('.git') ? conn.repo_url : conn.repo_url + '.git', conn.access_token);
          await gitExec(projectDir2, ['add', '-A', '--', ':!node_modules', ':!dist']);
          const st = await gitExec(projectDir2, ['status', '--porcelain']);
          if (st) {
            await gitExec(projectDir2, ['commit', '-m', `AI: ${message.slice(0, 60)}`], {
              GIT_AUTHOR_NAME: req.user.username,
              GIT_AUTHOR_EMAIL: `${req.user.username}@vibecoding`,
              GIT_COMMITTER_NAME: 'VibeCoding',
              GIT_COMMITTER_EMAIL: 'bot@vibecoding',
            });
            try {
              await gitExec(projectDir2, ['push', authUrl, conn.branch, '--force-with-lease']);
            } catch {
              await gitExec(projectDir2, ['push', '--set-upstream', authUrl, conn.branch]);
            }
            githubDb.updatePushed(req.params.id);
            pushResult = { pushed: true, repo: conn.repo_name, branch: conn.branch };
          }
        } catch (pushErr) {
          console.error('[GITHUB] auto-push error:', pushErr.message);
          pushResult = { pushed: false, error: pushErr.message };
        }
      }
    }

    sendEvent({ done: true, appliedFiles, pushResult });

  } catch (e) {
    sendEvent({ error: e.message });
  }

  res.write('data: [DONE]\n\n');
  res.end();
});

// ── GITHUB INTEGRATION ────────────────────────────────
async function gitExec(projectDir, args, env = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn('git', args, {
      cwd: projectDir,
      env: { ...process.env, ...env },
    });
    let out = '', err = '';
    proc.stdout.on('data', d => out += d);
    proc.stderr.on('data', d => err += d);
    proc.on('close', code => {
      if (code === 0) resolve(out.trim());
      else reject(new Error(err.trim() || out.trim() || `git exit ${code}`));
    });
  });
}

function buildAuthUrl(repoUrl, token) {
  try {
    const url = new URL(repoUrl);
    url.username = token;
    url.password = 'x-oauth-basic';
    return url.toString();
  } catch {
    return repoUrl.replace('https://', `https://${token}@`);
  }
}

app.get('/api/projects/:id/github', auth, (req, res) => {
  const conn = githubDb.get(req.params.id);
  if (!conn) return res.json({ connected: false });
  res.json({
    connected: true,
    repoName: conn.repo_name,
    repoUrl: conn.repo_url,
    branch: conn.branch,
    lastPushed: conn.last_pushed ? conn.last_pushed * 1000 : null,
  });
});

app.post('/api/projects/:id/github/connect', auth, async (req, res) => {
  const { repoUrl, accessToken, branch = 'main' } = req.body;
  if (!repoUrl || !accessToken) return res.status(400).json({ error: 'repoUrl dan accessToken wajib' });

  const project = projectDb.find(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project tidak ditemukan' });
  if (project.owner !== req.user.username && req.user.role !== 'admin')
    return res.status(403).json({ error: 'Bukan project Anda' });

  const projectDir = join(PROJECTS_DIR, req.params.id);

  try {
    const repoPath = repoUrl.replace('https://github.com/', '').replace('.git', '');
    const checkRes = await fetch(`https://api.github.com/repos/${repoPath}`, {
      headers: { Authorization: `token ${accessToken}`, 'User-Agent': 'VibeCoding' }
    });
    if (!checkRes.ok) return res.status(400).json({ error: 'Token atau repo tidak valid' });
    const repoData = await checkRes.json();
    const repoName = repoData.full_name;
    const defaultBranch = repoData.default_branch || 'main';
    const useBranch = branch || defaultBranch;

    const gitDir = join(projectDir, '.git');
    if (!existsSync(gitDir)) {
      await gitExec(projectDir, ['init']);
      await gitExec(projectDir, ['checkout', '-b', useBranch]);
    }

    const authUrl = buildAuthUrl(repoUrl.endsWith('.git') ? repoUrl : repoUrl + '.git', accessToken);
    try { await gitExec(projectDir, ['remote', 'remove', 'origin']); } catch {}
    await gitExec(projectDir, ['remote', 'add', 'origin', authUrl]);

    githubDb.connect(req.params.id, repoUrl, repoName, useBranch, accessToken);

    res.json({ message: 'Berhasil terhubung ke GitHub!', repoName, branch: useBranch });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/projects/:id/github', auth, (req, res) => {
  githubDb.disconnect(req.params.id);
  res.json({ message: 'GitHub disconnected' });
});

app.post('/api/projects/:id/github/push', auth, async (req, res) => {
  const { message: commitMsg = 'Update via VibeCoding' } = req.body;
  const conn = githubDb.get(req.params.id);
  if (!conn) return res.status(400).json({ error: 'GitHub belum terhubung' });

  const projectDir = join(PROJECTS_DIR, req.params.id);
  const authUrl = buildAuthUrl(conn.repo_url.endsWith('.git') ? conn.repo_url : conn.repo_url + '.git', conn.access_token);

  try {
    await gitExec(projectDir, ['add', '-A', '--', ':!node_modules', ':!dist']);
    const status = await gitExec(projectDir, ['status', '--porcelain']);
    if (!status) return res.json({ message: 'Tidak ada perubahan untuk di-push', noChanges: true });
    await gitExec(projectDir, ['commit', '-m', commitMsg], {
      GIT_AUTHOR_NAME: req.user.username,
      GIT_AUTHOR_EMAIL: `${req.user.username}@vibecoding`,
      GIT_COMMITTER_NAME: 'VibeCoding',
      GIT_COMMITTER_EMAIL: 'bot@vibecoding',
    });
    await gitExec(projectDir, ['push', authUrl, conn.branch, '--force-with-lease']);
    githubDb.updatePushed(req.params.id);
    res.json({ message: `✅ Push berhasil ke ${conn.repo_name}:${conn.branch}` });
  } catch (e) {
    try {
      await gitExec(projectDir, ['push', '--set-upstream', authUrl, conn.branch]);
      githubDb.updatePushed(req.params.id);
      res.json({ message: `✅ Push berhasil ke ${conn.repo_name}:${conn.branch}` });
    } catch (e2) {
      res.status(500).json({ error: e2.message || e.message });
    }
  }
});

app.post('/api/projects/:id/github/pull', auth, async (req, res) => {
  const conn = githubDb.get(req.params.id);
  if (!conn) return res.status(400).json({ error: 'GitHub belum terhubung' });

  const projectDir = join(PROJECTS_DIR, req.params.id);
  const authUrl = buildAuthUrl(conn.repo_url.endsWith('.git') ? conn.repo_url : conn.repo_url + '.git', conn.access_token);

  try {
    await gitExec(projectDir, ['fetch', authUrl, conn.branch]);
    await gitExec(projectDir, ['reset', '--hard', 'FETCH_HEAD']);
    res.json({ message: `✅ Pull berhasil dari ${conn.repo_name}:${conn.branch}` });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── CLOUDFLARE PAGES DEPLOY ───────────────────────────
app.get('/api/projects/:id/deployment', auth, (req, res) => {
  const deployment = deploymentDb.get(req.params.id);
  if (!deployment) return res.json({ deployed: false });
  res.json({
    deployed: true,
    url: deployment.deployment_url,
    cfProjectName: deployment.cf_project_name,
    deployedAt: deployment.deployed_at * 1000,
  });
});

app.post('/api/projects/:id/deploy', auth, async (req, res) => {
  const project = projectDb.find(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project tidak ditemukan' });
  if (project.owner !== req.user.username && req.user.role !== 'admin')
    return res.status(403).json({ error: 'Bukan project Anda' });

  const distDir = join(PROJECTS_DIR, req.params.id, 'dist');
  if (!existsSync(distDir))
    return res.status(400).json({ error: 'Build dulu sebelum deploy (klik Build & Preview)' });

  const CF_ACCOUNT_ID = process.env.CF_ACCOUNT_ID;
  const CF_API_TOKEN = process.env.CF_API_TOKEN;
  if (!CF_ACCOUNT_ID || !CF_API_TOKEN)
    return res.status(500).json({ error: 'CF_ACCOUNT_ID dan CF_API_TOKEN belum dikonfigurasi di server' });

  res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Transfer-Encoding': 'chunked' });
  const send = (obj) => res.write(JSON.stringify(obj) + '\n');

  const cfProjectName = `vc-${req.params.id}`;

  try {
    send({ step: 'init', message: '☁️ Menghubungkan ke Cloudflare Pages...' });
    await ensureCFProject(cfProjectName, CF_ACCOUNT_ID, CF_API_TOKEN);
    send({ step: 'project', message: '✅ CF Pages project siap' });

    send({ step: 'uploading', message: '⬆️ Mengupload file ke Cloudflare...' });
    await deployCFPages(distDir, cfProjectName, CF_ACCOUNT_ID, CF_API_TOKEN);

    const deploymentUrl = `https://${cfProjectName}.pages.dev`;
    deploymentDb.upsert(req.params.id, cfProjectName, deploymentUrl);

    res.end(JSON.stringify({
      step: 'done',
      success: true,
      message: '✅ Deploy berhasil!',
      url: deploymentUrl,
    }) + '\n');
  } catch (e) {
    res.end(JSON.stringify({
      step: 'error',
      success: false,
      message: '❌ Deploy gagal: ' + e.message,
    }) + '\n');
  }
});

// ── BUILD & PREVIEW ───────────────────────────────────
app.post('/api/projects/:id/build', auth, async (req, res) => {
  const projectDir = join(PROJECTS_DIR, req.params.id);
  if (!existsSync(projectDir)) return res.status(404).json({ error: 'Project tidak ditemukan' });

  const volumeName = `vibecoding-nm-${req.params.id}`;

  res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Transfer-Encoding': 'chunked' });
  const send = (obj) => res.write(JSON.stringify(obj) + '\n');

  try {
    send({ step: 'installing', message: '📦 Menginstall dependencies...' });
    await execAsync(
      `docker run --rm -e NODE_ENV=development -v "${projectDir}":/workspace -v ${volumeName}:/workspace/node_modules node:20-alpine sh -c "cd /workspace && npm install --include=dev"`,
      { timeout: 180000 }
    );
    send({ step: 'installed', message: '✅ Dependencies berhasil diinstall' });

    send({ step: 'building', message: '⚙️ Menjalankan Vite build...' });
    const { stdout } = await execAsync(
      `docker run --rm --network=none --memory=512m --cpus=0.5 -v "${projectDir}":/workspace -v ${volumeName}:/workspace/node_modules node:20-alpine sh -c "cd /workspace && npm run build"`,
      { timeout: 120000 }
    );
    res.end(JSON.stringify({ step: 'done', success: true, message: '✅ Build berhasil!', previewUrl: `/preview/${req.params.id}/`, log: stdout.slice(-500) }) + '\n');
  } catch (e) {
    res.end(JSON.stringify({ step: 'error', success: false, message: '❌ Build gagal', error: e.message.slice(0, 500) }) + '\n');
  }
});

app.get('/api/projects/:id/preview-url', auth, (req, res) => {
  const distPath = join(PROJECTS_DIR, req.params.id, 'dist');
  if (!existsSync(distPath)) return res.json({ ready: false });
  res.json({ ready: true, url: `/preview/${req.params.id}/` });
});

// ── HEALTH ────────────────────────────────────────────
app.get('/api/health', (req, res) => res.json({ status: 'ok', uptime: process.uptime() }));

app.use(express.static('/home/attauhid/vibecoding/frontend/dist'));
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api') && !req.path.startsWith('/preview')) {
    res.sendFile('/home/attauhid/vibecoding/frontend/dist/index.html');
  }
});

app.listen(PORT, '0.0.0.0', () => console.log(`[VibeCoding Backend] http://0.0.0.0:${PORT}`));
