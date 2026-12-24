import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, mkdir, writeFile, readFile, chmod, access, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const installer = fileURLToPath(new URL('../scripts/install-macos.sh', import.meta.url));
async function setup(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'agentusage-install-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin'), fixture = path.join(root, 'fixture', 'agentusage-main');
  await mkdir(bin, { recursive: true });
  await mkdir(path.join(fixture, 'scripts'), { recursive: true });
  await copyFile(path.join(path.dirname(installer), 'install-app.mjs'), path.join(fixture, 'scripts/install-app.mjs'));
  await writeFile(path.join(fixture, 'scripts', 'manage.mjs'), `
    if (process.env.TEST_FAIL_START) process.exit(1);
    console.log('started fixture dashboard');
  `);
  await mkdir(path.join(fixture, '.ccusage'));
  await writeFile(path.join(fixture, '.ccusage/ccusage.json'), '{"default":true}');
  await writeFile(path.join(fixture, 'package.json'), '{"name":"agentusage"}');
  const archive = path.join(root, 'source.tar.gz');
  assert.equal(spawnSync('tar', ['-czf', archive, '-C', path.dirname(fixture), 'agentusage-main']).status, 0);
  for (const [name, contents] of Object.entries({
    uname: '#!/bin/sh\nprintf "Darwin\\n"\n',
    curl: '#!/bin/sh\nwhile [ "$#" -gt 0 ]; do if [ "$1" = "-o" ]; then shift; cp "$TEST_FIXTURE_ARCHIVE" "$1"; exit $?; fi; shift; done\nexit 2\n',
    npm: '#!/bin/sh\nexit ${TEST_BUILD_STATUS:-0}\n',
  })) {
    const file = path.join(bin, name); await writeFile(file, contents); await chmod(file, 0o755);
  }
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  const target = path.join(root, 'Agent Usage');
  const env = { ...process.env, USAGE_DASHBOARD_PORT: String(port), PATH: `${bin}:${process.env.PATH}`, TEST_FIXTURE_ARCHIVE: archive, AGENTUSAGE_INSTALL_DIR: target, AGENTUSAGE_NO_OPEN: '1' };
  return { root, target, env };
}
const run = env => spawnSync('/bin/bash', [installer], { env, encoding: 'utf8' });

test('installer installs to an isolated directory and starts the dashboard', async t => {
  const { root, target, env } = await setup(t);
  const result = run(env);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  await access(path.join(target, 'app', 'scripts', 'manage.mjs'));
  assert.match(result.stdout, /started fixture dashboard/);
  assert.deepEqual((await readdir(root)).filter(name => name.startsWith('.agentusage-install-')), []);
});

test('installer refuses to replace an unrelated directory', async t => {
  const { target, env } = await setup(t);
  await mkdir(target); await writeFile(path.join(target, 'keep'), 'important');
  const result = run(env);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /already exists/);
  assert.equal(await readFile(path.join(target, 'keep'), 'utf8'), 'important');
});

test('failed downloads do not leave a partial installation', async t => {
  const { root, target, env } = await setup(t);
  env.TEST_FIXTURE_ARCHIVE = path.join(root, 'missing.tar.gz');
  const result = run(env);
  assert.notEqual(result.status, 0);
  await assert.rejects(access(target));
  assert.deepEqual((await readdir(root)).filter(name => name.startsWith('.agentusage-install-')), []);
});

test('older macOS without compatible Node reports the runtime requirement', async t => {
  const { root, target, env } = await setup(t);
  for (const [name, contents] of Object.entries({ node: '#!/bin/sh\nexit 1\n', sw_vers: '#!/bin/sh\nprintf "12.6.0\\n"\n' })) {
    const file = path.join(root, 'bin', name); await writeFile(file, contents); await chmod(file, 0o755);
  }
  const result = run(env);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /macOS 13\.5 or later/);
  await assert.rejects(access(target));
});

test('repeat installs preserve user data, custom pricing and port, rotating one backup', async t => {
  const { target, env } = await setup(t);
  const app = path.join(target, 'app');
  assert.equal(run(env).status, 0);
  const port = env.USAGE_DASHBOARD_PORT;
  delete env.USAGE_DASHBOARD_PORT;
  await mkdir(path.join(app, '.data'));
  await writeFile(path.join(app, '.data/usage.json'), 'private snapshot');
  await writeFile(path.join(app, '.env.local'), 'TEST=local');
  await writeFile(path.join(app, '.ccusage/ccusage.json'), '{"custom":true}');
  for (const version of ['v1', 'v2']) {
    await writeFile(path.join(app, 'version'), version);
    const result = run(env);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(await readFile(path.join(target, 'previous/version'), 'utf8'), version);
    assert.equal(await readFile(path.join(app, '.data/usage.json'), 'utf8'), 'private snapshot');
    assert.equal(await readFile(path.join(app, '.env.local'), 'utf8'), 'TEST=local');
    assert.equal(await readFile(path.join(app, '.ccusage/ccusage.json'), 'utf8'), '{"custom":true}');
    assert.equal(await readFile(path.join(app, '.runtime/install-port'), 'utf8'), port);
  }
  assert.deepEqual((await readdir(target)).sort(), ['app', 'previous']);
});

test('legacy installer directory upgrades and unmodified defaults follow new releases', async t => {
  const { target, env } = await setup(t);
  const app = path.join(target, 'app');
  assert.equal(run(env).status, 0);
  await rm(path.join(app, '.runtime/install-port'));
  await rm(path.join(app, '.runtime/default-pricing.json'));
  await writeFile(path.join(app, '.ccusage/ccusage.json'), '{"custom":true}');
  assert.equal(run(env).status, 0);
  assert.equal(await readFile(path.join(app, '.ccusage/ccusage.json'), 'utf8'), '{"custom":true}');
  await writeFile(path.join(app, '.runtime/default-pricing.json'), '{"custom":true}');
  assert.equal(run(env).status, 0);
  assert.equal(await readFile(path.join(app, '.ccusage/ccusage.json'), 'utf8'), '{"default":true}');
});

test('failed build or startup leaves the existing app in place and releases the lock', async t => {
  const { target, env } = await setup(t);
  assert.equal(run(env).status, 0);
  const sentinel = path.join(target, 'app', 'version');
  await writeFile(sentinel, 'keep');
  for (const failure of [{ TEST_BUILD_STATUS: '1' }, { TEST_FAIL_START: '1' }]) {
    const result = run({ ...env, ...failure });
    assert.notEqual(result.status, 0);
    assert.equal(await readFile(sentinel, 'utf8'), 'keep');
    await assert.rejects(access(target + '.install-lock'));
  }
  assert.equal(run(env).status, 0);
});

test('failed first startup is retryable and a checkout is never overwritten', async t => {
  const { target, env } = await setup(t);
  assert.notEqual(run({ ...env, TEST_FAIL_START: '1' }).status, 0);
  await assert.rejects(access(target));
  assert.equal(run(env).status, 0);
  await mkdir(path.join(target, 'app/.git'));
  assert.notEqual(run(env).status, 0);
  await access(path.join(target, 'app/.git'));
});

test('installer leaves a busy directory or unrelated backup untouched', async t => {
  const { target, env } = await setup(t);
  await mkdir(target + '.install-lock');
  assert.notEqual(run(env).status, 0);
  await rm(target + '.install-lock', { recursive: true });
  assert.equal(run(env).status, 0);
  await mkdir(path.join(target, 'previous'));
  const result = run(env);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unrelated directory/);
  await access(path.join(target, 'previous'));
});
