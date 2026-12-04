import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeUnifiedReport, buildView } from '../src/domain/usage.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = promisify(execFile);

async function fixture(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'agentusage-pricing-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  await mkdir(path.join(home, 'sessions'));
  const usage = { input_tokens: 11000, cached_input_tokens: 3000, cache_creation_input_tokens: 1000, output_tokens: 2000, total_tokens: 13000 };
  const events = [
    { type: 'session_meta', payload: { id: '00000000-0000-0000-0000-000000000062', timestamp: '2026-11-23T01:00:00Z' } },
    { type: 'turn_context', payload: { model: 'gpt-6.2-sol', service_tier: 'default' } },
    { type: 'event_msg', timestamp: '2026-11-23T01:01:00Z', payload: { type: 'token_count', info: { total_token_usage: usage, last_token_usage: usage } } },
  ];
  await writeFile(path.join(home, 'sessions', 'rollout-fixture.jsonl'), events.map(event => JSON.stringify(event)).join('\n') + '\n');
  return home;
}

async function report(home, args) {
  const { stdout } = await run(process.execPath, [path.join(root, 'node_modules/ccusage/src/cli.js'), ...args], {
    cwd: root, env: { ...process.env, CODEX_HOME: home }, timeout: 60_000, maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

test('offline GPT-6.2 Sol pricing charges separate fresh input, cache reads, writes, and output', async t => {
  const home = await fixture(t);
  const standard = await report(home, ['codex', 'daily', '--json', '--offline', '--speed', 'standard']);
  // 7K fresh × $2 + 3K read × $0.10 + 1K write × $2.50 + 2K output × $10, per million.
  assert.ok(Math.abs(standard.totals.costUSD - 0.0368) < 1e-10);
  assert.equal(standard.daily[0].inputTokens, 7000);
  assert.equal(standard.daily[0].cacheCreationTokens, 1000);
  assert.ok(!standard.totals.unpricedModels?.includes('gpt-6.2-sol'));
});

test('GPT-6.2 Sol Fast pricing doubles all token categories', async t => {
  const home = await fixture(t);
  const fast = await report(home, ['codex', 'daily', '--json', '--offline', '--speed', 'fast']);
  assert.ok(Math.abs(fast.totals.costUSD - 0.0736) < 1e-10);
});

test('the unified dashboard report exposes GPT-6.2 Sol costs in totals and model breakdowns', async t => {
  const home = await fixture(t);
  const unified = await report(home, ['daily', '--by-agent', '--json', '--offline', '--timezone', 'Asia/Hong_Kong']);
  const rows = normalizeUnifiedReport(unified).codex;
  const view = buildView(rows);
  assert.ok(Math.abs(view.totals.cost - 0.0368) < 1e-10);
  assert.ok(Math.abs(view.models[0].cost - 0.0368) < 1e-10);
  assert.equal(view.models[0].name, 'gpt-6.2-sol');
  assert.equal(view.totals.partialCost, false);
  assert.deepEqual(view.totals.unpricedModels, []);
});
