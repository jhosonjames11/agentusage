// Finalize a staged macOS build. Keep the last working app outside the
// temporary directory so the shell's cleanup can never remove it on failure.
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmdirSync, writeFileSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const staged = fileURLToPath(new URL('../', import.meta.url));
const target = process.argv[2];
const app = join(target, 'app');
const rollback = join(target, '.agentusage-rollback');
const backup = join(target, 'previous');
const updating = existsSync(target);
const priceFile = '.ccusage/ccusage.json';
const baseline = '.runtime/default-pricing.json';
const portFile = '.runtime/install-port';
const read = file => readFileSync(file, 'utf8').trim();
const present = file => Boolean(lstatSync(file, { throwIfNoEntry: false }));

function validateTarget() {
  if (!updating) return;
  const managed = existsSync(join(app, '.runtime/node-path')) || existsSync(join(app, '.runtime/node/bin/node'));
  if (!managed || JSON.parse(read(join(app, 'package.json'))).name !== 'agentusage' ||
      ['.runtime', '.data', '.ccusage'].some(name => lstatSync(join(app, name), { throwIfNoEntry: false })?.isSymbolicLink())) {
    throw new Error('Unrecognized installation. Existing files were not changed.');
  }
  if (present(rollback)) throw new Error(`Interrupted update. Check the saved dashboard at ${rollback} before retrying.`);
  if (present(backup) && (!lstatSync(backup).isDirectory() || !existsSync(join(backup, '.runtime/agentusage-backup')))) {
    throw new Error(`Refusing to overwrite an unrelated directory: ${backup}`);
  }
}

function preserveLocalFiles() {
  // Save the shipped pricing separately to distinguish user edits from old defaults.
  copyFileSync(join(staged, priceFile), join(staged, baseline));
  if (!updating) return;
  const prices = join(app, priceFile);
  if (existsSync(prices) && (!existsSync(join(app, baseline)) || read(prices) !== read(join(app, baseline)))) {
    copyFileSync(prices, join(staged, priceFile));
  }
  for (const entry of readdirSync(app, { withFileTypes: true })) {
    if (entry.isFile() && /^\.env(?:\.|$)/.test(entry.name)) copyFileSync(join(app, entry.name), join(staged, entry.name));
  }
}

// Never stop an unrelated process or a dashboard from a different checkout.
async function stopDashboard(port) {
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${port}/api/health`, { redirect: 'error', signal: AbortSignal.timeout(2000) });
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false;
    throw error;
  }
  const conflict = new Error(`Port ${port} is in use. Stop the other service before continuing.`);
  if (!updating || !response.ok) throw conflict;
  const health = await response.json().catch(() => null);
  const pid = health?.pid;
  if (health?.application !== 'agentusage' || !Number.isSafeInteger(pid) || pid <= 1) throw conflict;
  const command = execFileSync('ps', ['-ww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).trim();
  if (!command.endsWith(' ' + realpathSync(join(app, 'server/index.mjs')))) throw conflict;
  process.kill(pid, 'SIGTERM');
  for (let i = 0; i < 60; i++) {
    await delay(100);
    try { process.kill(pid, 0); } catch (error) {
      if (error.code === 'ESRCH') return true;
      throw error;
    }
  }
  throw new Error('Timed out waiting for the dashboard to stop. No files replaced.');
}

function start(open) {
  const localNode = join(app, '.runtime/node/bin/node');
  const node = existsSync(localNode) ? localNode : process.execPath;
  execFileSync(node, ['scripts/manage.mjs', 'start', '--exclusive', ...(open ? [] : ['--no-open'])], {
    cwd: app, stdio: 'inherit',
  });
}

async function install() {
  validateTarget();
  const savedPort = join(app, portFile);
  const port = Number(existsSync(savedPort) ? read(savedPort) : process.env.USAGE_DASHBOARD_PORT ?? 4320);
  if (process.env.USAGE_DASHBOARD_PORT && Number(process.env.USAGE_DASHBOARD_PORT) !== port) {
    throw new Error(`This installation uses port ${port}. Unset USAGE_DASHBOARD_PORT before updating.`);
  }
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid dashboard port.');
  process.env.USAGE_DASHBOARD_PORT = String(port);
  writeFileSync(join(staged, portFile), String(port));
  preserveLocalFiles();
  const restart = await stopDashboard(port);
  let reserved = false, moved = false, installed = false;
  try {
    if (updating) {
      if (existsSync(join(app, '.data'))) cpSync(join(app, '.data'), join(staged, '.data'), { recursive: true });
      renameSync(app, rollback);
      moved = true;
    } else {
      mkdirSync(target);
      reserved = true;
    }
    renameSync(staged, app);
    installed = true;
    start(process.env.AGENTUSAGE_NO_OPEN !== '1');
  } catch (error) {
    if (installed) renameSync(app, staged);
    if (moved) renameSync(rollback, app);
    if (reserved) rmdirSync(target);
    if (moved) console.error('Restored the previous installation.');
    if (restart) start(false);
    throw error;
  }
  if (moved) {
    writeFileSync(join(rollback, '.runtime/agentusage-backup'), 'agentusage');
    if (present(backup)) renameSync(backup, join(dirname(staged), 'expired-backup'));
    renameSync(rollback, backup);
  }
  console.log(`${updating ? 'Updated' : 'Installed'} at: ${app}`);
}

install().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
