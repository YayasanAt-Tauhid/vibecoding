const BASE = '/api'

function getToken() { return localStorage.getItem('vc_token') }
function headers() { return { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` } }

export async function login(username, password) {
  const r = await fetch(`${BASE}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
  return r.json()
}
export async function register(username, password) {
  const r = await fetch(`${BASE}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
  return r.json()
}
export async function getProjects() {
  const r = await fetch(`${BASE}/projects`, { headers: headers() })
  return r.json()
}
export async function createProject(name) {
  const r = await fetch(`${BASE}/projects`, { method: 'POST', headers: headers(), body: JSON.stringify({ name }) })
  return r.json()
}
export async function deleteProject(id) {
  const r = await fetch(`${BASE}/projects/${id}`, { method: 'DELETE', headers: headers() })
  return r.json()
}
export async function getFileTree(projectId) {
  const r = await fetch(`${BASE}/projects/${projectId}/files`, { headers: headers() })
  return r.json()
}
export async function getFile(projectId, filePath) {
  const r = await fetch(`${BASE}/projects/${projectId}/files/${filePath}`, { headers: headers() })
  return r.json()
}
export async function saveFile(projectId, filePath, content) {
  const r = await fetch(`${BASE}/projects/${projectId}/files/${filePath}`, { method: 'PUT', headers: headers(), body: JSON.stringify({ content }) })
  return r.json()
}
export async function createFile(projectId, path, content = '') {
  const r = await fetch(`${BASE}/projects/${projectId}/files`, { method: 'POST', headers: headers(), body: JSON.stringify({ path, content }) })
  return r.json()
}
export async function deleteFile(projectId, filePath) {
  const r = await fetch(`${BASE}/projects/${projectId}/files/${filePath}`, { method: 'DELETE', headers: headers() })
  return r.json()
}
export async function sendChat(projectId, message, history, currentFile, currentContent) {
  const r = await fetch(`${BASE}/projects/${projectId}/chat`, { method: 'POST', headers: headers(), body: JSON.stringify({ message, history, currentFile, currentContent }) })
  return r.json()
}
export async function buildProject(projectId) {
  const r = await fetch(`${BASE}/projects/${projectId}/build`, { method: 'POST', headers: headers() })
  return r.json()
}
export async function buildProjectStream(projectId, onProgress, onDone, onError) {
  const response = await fetch(`${BASE}/projects/${projectId}/build`, { method: 'POST', headers: headers() });
  if (!response.ok) { onError('Request gagal: ' + response.status); return; }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const obj = JSON.parse(trimmed);
        if (obj.step === 'done') onDone(obj);
        else if (obj.step === 'error') onError(obj.error || obj.message);
        else onProgress(obj);
      } catch {}
    }
  }
}
export async function getPreviewUrl(projectId) {
  const r = await fetch(`${BASE}/projects/${projectId}/preview-url`, { headers: headers() })
  return r.json()
}

export async function sendChatStream(projectId, message, history, currentFile, currentContent, onChunk, onDone, onError) {
  const token = localStorage.getItem('vc_token');
  const response = await fetch(`/api/projects/${projectId}/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message, history, currentFile, currentContent })
  });

  if (!response.ok) { onError('Request gagal: ' + response.status); return; }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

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
        if (obj.text) onChunk(obj.text);
        if (obj.done) onDone({ appliedFiles: obj.appliedFiles || [] });
        if (obj.error) onError(obj.error);
      } catch {}
    }
  }
}

export async function getChatHistory(projectId) {
  const r = await fetch(`/api/projects/${projectId}/chat-history`, { headers: headers() })
  return r.json()
}
export async function clearChatHistory(projectId) {
  const r = await fetch(`/api/projects/${projectId}/chat-history`, { method: 'DELETE', headers: headers() })
  return r.json()
}

// GitHub integration
export async function getGithubStatus(projectId) {
  const r = await fetch(`/api/projects/${projectId}/github`, { headers: headers() })
  return r.json()
}
export async function connectGithub(projectId, repoUrl, accessToken, branch) {
  const r = await fetch(`/api/projects/${projectId}/github/connect`, {
    method: 'POST', headers: headers(),
    body: JSON.stringify({ repoUrl, accessToken, branch })
  })
  return r.json()
}
export async function disconnectGithub(projectId) {
  const r = await fetch(`/api/projects/${projectId}/github`, { method: 'DELETE', headers: headers() })
  return r.json()
}
export async function pushGithub(projectId, message) {
  const r = await fetch(`/api/projects/${projectId}/github/push`, {
    method: 'POST', headers: headers(),
    body: JSON.stringify({ message })
  })
  return r.json()
}
export async function pullGithub(projectId) {
  const r = await fetch(`/api/projects/${projectId}/github/pull`, {
    method: 'POST', headers: headers()
  })
  return r.json()
}

// Cloudflare Pages deploy
export async function getDeployment(projectId) {
  const r = await fetch(`${BASE}/projects/${projectId}/deployment`, { headers: headers() })
  return r.json()
}

export async function deployProjectStream(projectId, onProgress, onDone, onError) {
  const response = await fetch(`${BASE}/projects/${projectId}/deploy`, {
    method: 'POST',
    headers: headers(),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Request gagal: ' + response.status }));
    onError(err.error || 'Request gagal: ' + response.status);
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const obj = JSON.parse(trimmed);
        if (obj.step === 'done') onDone(obj);
        else if (obj.step === 'error') onError(obj.message || 'Deploy gagal');
        else onProgress(obj);
      } catch {}
    }
  }
}
