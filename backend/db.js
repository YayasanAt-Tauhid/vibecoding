import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, '../data/vibecoding.db');

mkdirSync(join(__dirname, '../data'), { recursive: true });

const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    username    TEXT PRIMARY KEY,
    password    TEXT NOT NULL,
    role        TEXT NOT NULL DEFAULT 'user',
    created_at  INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS projects (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    owner       TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
    template    TEXT NOT NULL DEFAULT 'react',
    created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS chat_history (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role        TEXT NOT NULL,
    content     TEXT NOT NULL,
    created_at  INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner);
  CREATE INDEX IF NOT EXISTS idx_chat_project ON chat_history(project_id, created_at);

  CREATE TABLE IF NOT EXISTS github_connections (
    project_id    TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    repo_url      TEXT NOT NULL,
    repo_name     TEXT NOT NULL,
    branch        TEXT NOT NULL DEFAULT 'main',
    access_token  TEXT NOT NULL,
    connected_at  INTEGER NOT NULL DEFAULT (unixepoch()),
    last_pushed   INTEGER
  );

  CREATE TABLE IF NOT EXISTS cf_deployments (
    project_id      TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    cf_project_name TEXT NOT NULL,
    deployment_url  TEXT,
    deployed_at     INTEGER NOT NULL DEFAULT (unixepoch())
  );
`);

export const userDb = {
  find: (username) => db.prepare('SELECT * FROM users WHERE username = ?').get(username),
  create: (username, password, role = 'user') =>
    db.prepare('INSERT INTO users (username, password, role) VALUES (?, ?, ?)').run(username, password, role),
  list: () => db.prepare('SELECT username, role, created_at FROM users ORDER BY created_at').all(),
  delete: (username) => db.prepare('DELETE FROM users WHERE username = ?').run(username),
  changeRole: (username, role) => db.prepare('UPDATE users SET role = ? WHERE username = ?').run(role, username),
};

export const projectDb = {
  list: (owner, role) => role === 'admin'
    ? db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all()
    : db.prepare('SELECT * FROM projects WHERE owner = ? ORDER BY updated_at DESC').all(owner),
  find: (id) => db.prepare('SELECT * FROM projects WHERE id = ?').get(id),
  create: (id, name, owner, template = 'react') =>
    db.prepare('INSERT INTO projects (id, name, owner, template) VALUES (?, ?, ?, ?)').run(id, name, owner, template),
  delete: (id) => db.prepare('DELETE FROM projects WHERE id = ?').run(id),
  touch: (id) => db.prepare('UPDATE projects SET updated_at = unixepoch() WHERE id = ?').run(id),
  rename: (id, name) => db.prepare('UPDATE projects SET name = ?, updated_at = unixepoch() WHERE id = ?').run(name, id),
};

export const chatDb = {
  getRecent: (projectId, limit = 10) =>
    db.prepare(`
      SELECT role, content FROM chat_history
      WHERE project_id = ?
      ORDER BY created_at DESC LIMIT ?
    `).all(projectId, limit).reverse(),

  getAll: (projectId) =>
    db.prepare(`
      SELECT id, role, content, created_at FROM chat_history
      WHERE project_id = ?
      ORDER BY created_at ASC
    `).all(projectId),

  add: (projectId, role, content) =>
    db.prepare('INSERT INTO chat_history (project_id, role, content) VALUES (?, ?, ?)').run(projectId, role, content),

  prune: (projectId) => db.prepare(`
    DELETE FROM chat_history WHERE project_id = ? AND id NOT IN (
      SELECT id FROM chat_history WHERE project_id = ? ORDER BY created_at DESC LIMIT 100
    )
  `).run(projectId, projectId),

  clear: (projectId) => db.prepare('DELETE FROM chat_history WHERE project_id = ?').run(projectId),
};

export const githubDb = {
  get: (projectId) => db.prepare('SELECT * FROM github_connections WHERE project_id = ?').get(projectId),
  connect: (projectId, repoUrl, repoName, branch, accessToken) =>
    db.prepare(`
      INSERT INTO github_connections (project_id, repo_url, repo_name, branch, access_token)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(project_id) DO UPDATE SET
        repo_url=excluded.repo_url, repo_name=excluded.repo_name,
        branch=excluded.branch, access_token=excluded.access_token,
        connected_at=unixepoch()
    `).run(projectId, repoUrl, repoName, branch, accessToken),
  disconnect: (projectId) => db.prepare('DELETE FROM github_connections WHERE project_id = ?').run(projectId),
  updatePushed: (projectId) => db.prepare('UPDATE github_connections SET last_pushed = unixepoch() WHERE project_id = ?').run(projectId),
};

export const deploymentDb = {
  get: (projectId) => db.prepare('SELECT * FROM cf_deployments WHERE project_id = ?').get(projectId),
  upsert: (projectId, cfProjectName, deploymentUrl) =>
    db.prepare(`
      INSERT INTO cf_deployments (project_id, cf_project_name, deployment_url)
      VALUES (?, ?, ?)
      ON CONFLICT(project_id) DO UPDATE SET
        cf_project_name = excluded.cf_project_name,
        deployment_url  = excluded.deployment_url,
        deployed_at     = unixepoch()
    `).run(projectId, cfProjectName, deploymentUrl),
  delete: (projectId) => db.prepare('DELETE FROM cf_deployments WHERE project_id = ?').run(projectId),
};

console.log(`[DB] SQLite ready: ${DB_PATH}`);
export default db;
