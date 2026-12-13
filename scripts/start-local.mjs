#!/usr/bin/env node
/**
 * One-command local startup:
 * 1. Ensures persistent Docker Postgres (pgvector/pgvector:pg16) is running on 127.0.0.1:5432.
 * 2. Ensures pgvector extension is enabled in `bolbahi` DB.
 * 3. Starts the backend + frontend dev servers (`npm run dev`).
 */
import { execSync, spawn } from 'node:child_process';

function run(cmd, opts = {}) {
  return execSync(cmd, { encoding: 'utf8', stdio: opts.stdio || 'pipe' }).trim();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function ensureDockerPostgres() {
  try {
    run('docker info --format "{{.ServerVersion}}"');
  } catch {
    console.error('❌ Docker daemon is not running. Start Docker Desktop first (or set STORAGE=json in .env).');
    process.exit(1);
  }

  const existing = run('docker ps -a --filter "name=^bolbahi-postgres$" --format "{{.Names}}"');
  if (existing === 'bolbahi-postgres') {
    const running = run('docker ps --filter "name=^bolbahi-postgres$" --format "{{.Names}}"');
    if (running !== 'bolbahi-postgres') {
      console.log('🐘 Starting existing Docker container bolbahi-postgres...');
      run('docker start bolbahi-postgres', { stdio: 'inherit' });
    } else {
      console.log('🐘 Docker container bolbahi-postgres already running.');
    }
  } else {
    console.log('🐘 Creating persistent Docker container bolbahi-postgres (pgvector/pgvector:pg16)...');
    run(
      'docker run -d --name bolbahi-postgres --restart unless-stopped ' +
        '-e POSTGRES_USER=bolbahi -e POSTGRES_PASSWORD=bolbahi -e POSTGRES_DB=bolbahi ' +
        '-p 127.0.0.1:5432:5432 -v bolbahi_pgdata:/var/lib/postgresql/data pgvector/pgvector:pg16',
      { stdio: 'inherit' }
    );
  }

  for (let i = 0; i < 30; i++) {
    try {
      run('docker exec bolbahi-postgres pg_isready -U bolbahi -d bolbahi');
      run('docker exec bolbahi-postgres psql -U bolbahi -d bolbahi -c "CREATE EXTENSION IF NOT EXISTS vector;"');
      console.log('✅ PostgreSQL + pgvector ready on 127.0.0.1:5432/bolbahi');
      return;
    } catch {
      await sleep(1000);
    }
  }
  console.error('❌ bolbahi-postgres did not become ready in time.');
  process.exit(1);
}

await ensureDockerPostgres();
console.log('🚀 Launching BolBahi backend + frontend (`npm run dev`)...');
const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev'], {
  stdio: 'inherit',
  shell: process.platform === 'win32'
});
child.on('exit', (code) => process.exit(code ?? 0));
