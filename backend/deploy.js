import { createHash } from 'crypto';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

export async function ensureCFProject(projectName, accountId, apiToken) {
  const checkRes = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectName}`,
    { headers: { Authorization: `Bearer ${apiToken}` } }
  );
  if (checkRes.ok) return;

  const createRes = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: projectName, production_branch: 'main' }),
    }
  );
  const data = await createRes.json();
  if (!data.success) throw new Error(data.errors?.[0]?.message || 'Gagal membuat CF Pages project');
}

export async function deployCFPages(distDir, projectName, accountId, apiToken) {
  const files = [];

  function walkDir(dir, base) {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const rel = '/' + relative(base, full);
      if (statSync(full).isDirectory()) {
        walkDir(full, base);
      } else {
        const content = readFileSync(full);
        const hash = createHash('sha256').update(content).digest('hex');
        files.push({ path: rel, content, hash });
      }
    }
  }
  walkDir(distDir, distDir);

  const manifest = {};
  for (const f of files) manifest[f.path] = f.hash;

  const formData = new FormData();
  formData.append('manifest', JSON.stringify(manifest));
  for (const f of files) {
    formData.append(f.hash, new Blob([f.content]), f.hash);
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectName}/deployments`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiToken}` },
      body: formData,
    }
  );

  const data = await res.json();
  if (!data.success) throw new Error(data.errors?.[0]?.message || 'Deploy gagal');
  return data.result;
}
