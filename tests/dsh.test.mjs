import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSupportedAgents, agentCatalog } from '../src/domain/agents.mjs';
import { normalizeUnifiedReport, buildView, exportCsv } from '../src/domain/usage.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = promisify(execFile);
const bin = path.join(root, 'node_modules/ccusage/src/cli.js');
const config = path.join(root, '.ccusage/ccusage.json');
const jsonl = events => events.map(event => JSON.stringify(event)).join('\n') + '\n';
const request = (seq, time) => ({ type: 'request/header', seq, time, data: { header: { config: { provider: 'openai', model: 'gpt-6.2-sol' } } } });
const message = (seq, time, usage) => ({ type: 'assistant/message', seq, time, data: { turn: 1, step: 1, usage, stream: [], message: { role: 'assistant', content: [] } } });

test('installed ccusage advertises Harness with its readable dashboard name', async () => {
  const { stdout } = await run(process.execPath, [bin, '--help']);
  const ids = parseSupportedAgents(stdout);
  assert.ok(ids.includes('dsh'));
  assert.ok(ids.includes('cline'));
  assert.ok(!ids.includes('telemetry'));
  assert.equal(agentCatalog(ids).find(agent => agent.id === 'dsh').name, 'DeepSeek Harness');
});

test('Harness logs reach dashboard filters and costs without counting migrations or inherited fork history twice', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'agentusage-dsh-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  await mkdir(path.join(home, 'projects'));
  const time = Date.parse('2026-12-01T16:10:00Z'); // December 2 in Hong Kong.
  const later = Date.parse('2026-12-03T01:00:00Z');
  const usage = { inputTokens: 7000, cacheReadTokens: 3000, cacheWriteTokens: 1000, outputTokens: 2000, totalTokens: 13000 };
  const header = { type: 'session', version: 4, id: 'demo-parent', createdAt: time, isSeeded: false };
  const parent = [header, request(1, time), message(2, time, usage)];
  const parentDir = path.join(home, 'sessions', 'demo-project', 'demo-parent');
  const forkDir = path.join(home, 'sessions', 'demo-project', 'demo-fork');
  await mkdir(parentDir, { recursive: true });
  await mkdir(forkDir, { recursive: true });
  await writeFile(path.join(parentDir, 'session.jsonl'), jsonl(parent));
  await writeFile(path.join(parentDir, 'session.v4.jsonl'), jsonl(parent));
  await writeFile(path.join(forkDir, 'session.v4.jsonl'), jsonl([
    { ...header, id: 'demo-fork', isSeeded: true, parentSession: 'demo-parent' },
    ...parent.slice(1),
    { type: 'session/end-seed', seq: 3, time: later, data: { inherited: true } },
    request(4, later),
    message(5, later, { inputTokens: 300, cacheReadTokens: 50, cacheWriteTokens: 100, outputTokens: 40, totalTokens: 490 }),
  ]));
  const { stdout } = await run(process.execPath, [bin, 'daily', '--by-agent', '--json', '--offline', '--timezone', 'Asia/Hong_Kong', '--config', config], {
    cwd: root, env: { ...process.env, DSH_HOME: `${home},${home}`, CODEX_HOME: home, HERMES_HOME: home, CLAUDE_CONFIG_DIR: home },
    timeout: 60_000, maxBuffer: 64 * 1024 * 1024,
  });
  const rows = normalizeUnifiedReport(JSON.parse(stdout)).dsh;
  assert.ok(rows, 'The unified report must include DeepSeek Harness');
  const view = buildView(rows, { agent: 'dsh' });
  assert.equal(view.totals.freshInput, 7300);
  assert.equal(view.totals.cacheRead, 3050);
  assert.equal(view.totals.cacheWrite, 1100);
  assert.equal(view.totals.output, 2040);
  assert.equal(view.totals.total, 13490);
  assert.ok(Math.abs(view.totals.cost - 0.038055) < 1e-10);
  assert.equal(view.totals.partialCost, false);
  assert.deepEqual(view.buckets.map(row => row.date), ['2026-12-02', '2026-12-03']);
  assert.equal(buildView(rows, { agent: 'dsh', start: '2026-12-03', end: '2026-12-03' }).totals.total, 490);
  for (const group of ['week', 'month']) {
    const grouped = buildView(rows, { agent: 'dsh', group });
    assert.equal(grouped.buckets.length, 1);
    assert.equal(grouped.buckets[0].tokensByAgent.dsh, 13490);
    assert.ok(Math.abs(grouped.buckets[0].costByAgent.dsh - 0.038055) < 1e-10);
  }
  assert.match(exportCsv(view.buckets, 'zh'), /期间/);
  assert.match(exportCsv(view.buckets, 'en'), /Period/);
});
