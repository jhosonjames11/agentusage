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
const config = path.join(root, '.ccusage/ccusage.json');
const unifiedArgs = ['daily', '--by-agent', '--json', '--offline', '--timezone', 'Asia/Hong_Kong'];

async function fixture(t, { model = 'gpt-6.2-sol', input = 11000, serviceTier = 'default' } = {}) {
  const home = await mkdtemp(path.join(tmpdir(), 'agentusage-pricing-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  await Promise.all(['sessions', 'projects'].map(directory => mkdir(path.join(home, directory))));
  const usage = { input_tokens: input, cached_input_tokens: 3000, cache_creation_input_tokens: 1000, output_tokens: 2000, total_tokens: input + 2000 };
  const events = [
    { type: 'session_meta', payload: { id: '00000000-0000-0000-0000-000000000062', timestamp: '2026-12-22T01:00:00Z' } },
    { type: 'turn_context', payload: { model } },
    { type: 'event_msg', timestamp: '2026-12-22T01:00:30Z', payload: { type: 'thread_settings_applied', thread_settings: { service_tier: serviceTier } } },
    { type: 'event_msg', timestamp: '2026-12-22T01:01:00Z', payload: { type: 'token_count', info: { total_token_usage: usage, last_token_usage: usage } } },
  ];
  await writeFile(path.join(home, 'sessions', 'rollout-fixture.jsonl'), events.map(event => JSON.stringify(event)).join('\n') + '\n');
  return home;
}

async function report(home, args) {
  const { stdout } = await run(process.execPath, [path.join(root, 'node_modules/ccusage/src/cli.js'), ...args, '--config', config], {
    cwd: root,
    env: { ...process.env, CODEX_HOME: home, CLAUDE_CONFIG_DIR: home, CCUSAGE_TELEMETRY_DISABLED: '1' },
    timeout: 60_000, maxBuffer: 64 * 1024 * 1024,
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
  const unified = await report(home, unifiedArgs);
  const rows = normalizeUnifiedReport(unified).codex;
  const view = buildView(rows);
  assert.ok(Math.abs(view.totals.cost - 0.0368) < 1e-10);
  assert.ok(Math.abs(view.models[0].cost - 0.0368) < 1e-10);
  assert.equal(view.models[0].name, 'gpt-6.2-sol');
  assert.equal(view.totals.partialCost, false);
  assert.deepEqual(view.totals.unpricedModels, []);
});

test('the unified report applies recorded Codex Fast pricing for current OpenAI models', async t => {
  const cases = [
    ['gpt-6.3-astra', 0.2944],
    ['gpt-6.2-astra', 0.2944],
    ['gpt-6.2-sol', 0.0736],
    ['gpt-6.1-terra', 0.0368],
    ['gpt-6-luna', 0.00371],
  ];
  for (const [model, cost] of cases) {
    await t.test(model, async t => {
      const home = await fixture(t, { model, serviceTier: 'priority' });
      const unified = await report(home, unifiedArgs);
      const view = buildView(normalizeUnifiedReport(unified).codex);
      assert.equal(view.models[0].name, model);
      assert.ok(Math.abs(view.models[0].cost - cost) < 1e-10, `Expected ${cost}, got ${view.models[0].cost}`);
      assert.ok(Math.abs(view.totals.cost - cost) < 1e-10);
      assert.deepEqual(view.totals.unpricedModels, []);
    });
  }
});

test('GPT-6.3 Astra keeps the 272K whole-request pricing boundary with the Fast override', async t => {
  const model = 'gpt-6.3-astra';
  const cases = [
    [272000, 'default', 2.2352],
    [272001, 'default', 4.430416],
    [272001, 'priority', 8.860832],
  ];
  for (const [input, serviceTier, cost] of cases) {
    const home = await fixture(t, { model, input, serviceTier });
    const focused = await report(home, ['codex', 'daily', '--json', '--offline']);
    assert.ok(Math.abs(focused.totals.costUSD - cost) < 1e-10, `Expected ${cost}, got ${focused.totals.costUSD}`);
  }
});

test('Claude 5.6 models reach the dashboard with separate 5-minute and 1-hour cache write costs', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'agentusage-claude-pricing-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const project = path.join(home, 'projects', 'demo');
  await mkdir(project, { recursive: true });
  const costs = { 'claude-opus-5-6': 0.0748, 'claude-sonnet-5-6': 0.0374 };
  const events = Object.keys(costs).map((model, index) => ({
    type: 'assistant',
    timestamp: `2026-12-22T01:0${index}:00Z`,
    sessionId: 'claude-pricing-fixture',
    requestId: `req_${index}`,
    message: {
      id: `msg_${index}`,
      model,
      usage: {
        input_tokens: 7000, output_tokens: 2000, cache_read_input_tokens: 3000,
        cache_creation_input_tokens: 1000,
        cache_creation: { ephemeral_5m_input_tokens: 600, ephemeral_1h_input_tokens: 400 },
      },
    },
  }));
  await writeFile(path.join(project, 'session.jsonl'), events.map(event => JSON.stringify(event)).join('\n') + '\n');
  const unified = await report(home, unifiedArgs);
  const view = buildView(normalizeUnifiedReport(unified).claude);
  assert.equal(view.models.length, 2);
  for (const { name, cost } of view.models) {
    assert.ok(Math.abs(cost - costs[name]) < 1e-10, `Expected ${costs[name]} for ${name}, got ${cost}`);
  }
  assert.ok(Math.abs(view.totals.cost - 0.1122) < 1e-10);
  assert.deepEqual(view.totals.unpricedModels, []);
});
