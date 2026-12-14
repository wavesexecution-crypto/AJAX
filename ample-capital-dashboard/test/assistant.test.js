import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.js';
import { routeIntent, createRateLimiter, buildSystemInstruction } from '../server/assistant.js';

process.env.AMPL_ASSISTANT_LLM = 'off'; // deterministic demo-router in tests

let server, base, dataDir;
const admin = { 'x-ampl-actor': 'U-1', 'Content-Type': 'application/json' };
const viewer = { 'x-ampl-actor': 'U-4', 'Content-Type': 'application/json' };
before(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'ampl-assistant-'));
  server = createServer({ dataDir, adminToken: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); rmSync(dataDir, { recursive: true, force: true }); });

const chat = async (body, headers = admin) => {
  const res = await fetch(`${base}/api/assistant/chat`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const getState = async () => (await fetch(`${base}/api/state`, { headers: admin })).json();

test('routeIntent classifies search / overdue / overview / create-task / help', () => {
  assert.equal(routeIntent('search for Aarav').tool, 'search_records');
  assert.equal(routeIntent('what is overdue?').tool, 'list_overdue_tasks');
  assert.equal(routeIntent('give me an overview').tool, 'get_overview');
  const c = routeIntent('create a task to call the SME client tomorrow');
  assert.equal(c.tool, 'create_task');
  assert.match(c.params.title, /SME client/);
  assert.equal(routeIntent('hello there').tool, 'unknown');
});

test('rate limiter blocks beyond the limit within the window', () => {
  const lim = createRateLimiter({ limit: 3, windowMs: 1000 });
  assert.equal(lim.take('u', 0), true);
  assert.equal(lim.take('u', 10), true);
  assert.equal(lim.take('u', 20), true);
  assert.equal(lim.take('u', 30), false);
  assert.equal(lim.take('other', 30), true);
  assert.equal(lim.take('u', 2000), true, 'window slides');
});

test('shared brain prompt names AMPL, tools and confirmation rules', () => {
  const prompt = buildSystemInstruction();
  assert.match(prompt, /AMPL Capital/);
  assert.match(prompt, /create_task|confirmation/i);
  assert.match(prompt, /Never invent/i);
});

test('chat search uses the same records as the dashboard (demo-router mode)', async () => {
  const res = await chat({ message: 'search for Aarav' });
  assert.equal(res.status, 200);
  assert.equal(res.body.mode, 'demo-router');
  assert.equal(res.body.tool, 'search_records');
  assert.match(res.body.reply, /Aarav Mehta/);
});

test('create_task is propose-then-confirm; confirm executes once and audits', async () => {
  const beforeEnv = await getState();
  const taskCountBefore = beforeEnv.data.tasks.length;
  const proposal = await chat({ message: 'create a task to call the SME client tomorrow' });
  assert.equal(proposal.status, 200);
  assert.ok(proposal.body.pendingAction, 'proposal returned, nothing executed yet');
  const midEnv = await getState();
  assert.equal(midEnv.data.tasks.length, taskCountBefore, 'no write before confirmation');

  const confirmed = await chat({ confirm: true, action: proposal.body.pendingAction });
  assert.equal(confirmed.body.executed, true);
  const afterEnv = await getState();
  assert.equal(afterEnv.data.tasks.length, taskCountBefore + 1);
  const created = afterEnv.data.tasks.find((t) => t.id === confirmed.body.entity.id);
  assert.ok(created.title.includes('SME client'));
  assert.equal(created.ownerId, 'U-1');
  assert.ok(afterEnv.data.audit.some((a) => a.action === 'assistant.create_task'), 'execution audited');
});

test('viewer cannot propose or confirm task creation (permission enforced server-side)', async () => {
  const proposal = await chat({ message: 'create a task to do things' }, viewer);
  assert.equal(proposal.body.denied, true);
  assert.ok(!proposal.body.pendingAction);
  const forged = await chat({
    confirm: true,
    action: { type: 'create_task', payload: { title: 'Forged task', dueDate: '2026-12-20' } },
  }, viewer);
  assert.equal(forged.body.denied, true);
  assert.equal(forged.body.executed, false);
});

test('prompt endpoint serves the shared brain and audits the bridge fetch', async () => {
  const res = await fetch(`${base}/api/assistant/prompt`, { headers: admin });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.match(body.systemInstruction, /AMPL Capital/);
  assert.ok(Array.isArray(body.tools) && body.tools.length >= 4);
  assert.ok(body.contextSnapshot.counts.leads >= 1);
  const env = await getState();
  assert.ok(env.data.audit.some((a) => a.action === 'assistant.prompt.fetch'));
});
