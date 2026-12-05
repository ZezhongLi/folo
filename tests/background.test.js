// 后台 Claude：用一个假的 claude 可执行文件（tests/fixtures/fake-claude.mjs）代替真的，不会调用任何模型。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { childEnv } from '../server/background.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, '..', 'server', 'index.js');
const STUB = path.join(HERE, 'fixtures', 'fake-claude.mjs');
const PORT = 48000 + Math.floor(Math.random() * 500);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 起一个只有 HTTP 的服务（没有终端会话），返回扮演浏览器、终端 Agent 的小工具。 */
async function boot(t, n, env = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-bg-'));
  const port = PORT + n * 30;
  const logFile = path.join(ws, 'stub.log'), modeFile = path.join(ws, 'stub.mode');
  fs.writeFileSync(logFile, '');
  const child = spawn(process.execPath, [SERVER, '--workspace', ws, '--port', String(port), '--http-only'], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, HOME: ws, FOLO_VIDEO: 'off', FOLO_CLAUDE_CMD: STUB, FOLO_STUB_LOG: logFile, FOLO_STUB_MODE_FILE: modeFile, FOLO_BG_GRACE_MS: '100', FOLO_BG_IDLE_SEC: '1', FOLO_BG_BACKOFF_MS: '700', FOLO_BG_KILL_AFTER_MS: '500',
      ANTHROPIC_API_KEY: 'sk-should-never-reach-the-child', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDECODE: '1', CLAUDE_CODE_OAUTH_TOKEN: 'subscription-token', ...env },
  });
  t.after(() => { child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) { try { if ((await fetch(`${base}/api/ping`)).ok) break; } catch { /* retry */ } if (i > 50) throw new Error('server did not start'); await sleep(100); }
  const post = async (p, body) => (await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  const b = {
    ws, port,
    async act(action, args = {}) { const j = await post('/api/action', { action, args }); if (!j.ok) throw new Error(j.error); return j; },
    async state() { return (await fetch(`${base}/api/state`)).json(); },
    /** 扮演终端里的 /learn 会话 */
    async term(tool, args = {}, agentId = 'mcp-terminal') { const j = await post('/agent/call', { tool, args, agentId }); if (!j.ok) throw new Error(j.error); return j.result; },
    release: (agentId = 'mcp-terminal') => post('/agent/release', { agentId }),
    mode: m => fs.writeFileSync(modeFile, m),
    log: () => fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)),
    starts: () => b.log().filter(l => l.at === 'start'),
    events: () => JSON.parse(fs.readFileSync(path.join(ws, '.folo', 'events.json'), 'utf8')),
    async until(fn, what, ms = 8000) {
      const t0 = Date.now();
      for (;;) { const st = await b.state(); if (await fn(st)) return st; if (Date.now() - t0 > ms) throw new Error(`timed out waiting for: ${what}\n${JSON.stringify(st.agent)}\n${JSON.stringify(b.log())}`); await sleep(60); }
    },
  };
  return b;
}

test('child environment: API-key and host-session variables are removed, the subscription token stays', () => {
  const env = childEnv({ PATH: '/bin', ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't', ANTHROPIC_BASE_URL: 'u', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_USE_VERTEX: '1', CLAUDE_CODE_USE_FOUNDRY: '1', ANTHROPIC_PROFILE: 'p', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'x', CLAUDE_CODE_OAUTH_TOKEN: 'sub', HOME: '/h' });
  assert.deepEqual(Object.keys(env).sort(), ['CLAUDE_CODE_OAUTH_TOKEN', 'HOME', 'MCP_TOOL_TIMEOUT', 'PATH']);
});

test('off by default; when on, a pending request starts one background run that produces questions and exits when idle', async t => {
  const b = await boot(t, 0);
  // 关着：和以前一样，请求排队，什么也不启动
  await b.act('createTopic', { title: 'Math', pace: 'self' });
  await sleep(500);
  let st = await b.state();
  assert.equal(st.agent.status, 'offline');
  assert.equal(st.agent.background.enabled, false);
  assert.equal(st.pending.length, 1);
  assert.equal(b.starts().length, 0);

  // 打开：排队的请求被后台进程处理掉
  st = (await b.act('setBackground', { enabled: true })).state;
  assert.equal(st.agent.background.enabled, true);
  st = await b.until(s => s.syllabus && !s.pending.length, 'the queued topic.create to be handled');
  const first = b.starts()[0];
  assert.equal(first.print, true);
  assert.equal(first.strict, true);
  assert.equal(first.tools, 18);                       // every folo tool is allowed (15 + 3 for reading sources), nothing else — not add_source, which is for the terminal only
  assert.equal(first.promptHasSkill, true);            // the /learn skill text is the prompt
  assert.equal(fs.realpathSync(first.cwd), fs.realpathSync(b.ws));
  assert.deepEqual(first.billingEnv, []);              // no API key, base URL, cloud switch or host-session marker
  assert.equal(first.oauth, 'subscription-token');
  assert.match(first.id, /^bg-/);

  // 在等下一个请求时：在线，而且标明是后台
  st = await b.until(s => s.agent.status === 'online', 'background agent waiting');
  assert.equal(st.agent.kind, 'background');

  // 确认知识点树 → 计划；再建一组练习 → 题目出来了，全程没有终端
  await b.act('confirmSyllabus');
  await b.until(s => s.plan, 'plan');
  await b.act('confirmPlan');
  const set = await b.act('createSet', { count: 3 });
  st = await b.until(s => s.set?.questions.length === 3 && s.set.meta.status === 'ready', 'questions');
  assert.equal(st.set.meta.id, set.result.setId);

  // 空闲 1 秒后自己退出，回到"待命"
  st = await b.until(s => s.agent.status === 'standby', 'standby after idle');
  assert.equal(st.agent.kind, null);
  assert.equal(st.agent.background.running, false);
  assert.equal(st.agent.background.error, null);
  assert.equal(b.log().filter(l => l.type === 'shutdown').at(-1).reason, 'idle');
  const n = b.starts().length;
  await sleep(600);
  assert.equal(b.starts().length, n);                  // nothing pending → nothing starts

  // 关掉之后又和以前一样
  await b.act('setBackground', { enabled: false });
  await b.act('chat', { text: 'hello' });
  await sleep(500);
  st = await b.state();
  assert.equal(st.agent.status, 'offline');
  assert.equal(st.pending.length, 1);
  assert.equal(b.starts().length, n);
});

test('one background run at a time: a burst of requests is drained by a single process', async t => {
  const b = await boot(t, 1, { FOLO_BG_IDLE_SEC: '2' });
  await b.act('setBackground', { enabled: true });
  await b.act('createTopic', { title: 'Math' });
  await b.until(s => s.syllabus && !s.pending.length, 'topic.create handled');
  b.mode('slow');                                      // only affects processes started later; this one stays fast
  for (let i = 0; i < 5; i++) { await b.act('chat', { text: `q${i}` }); await sleep(120); }
  await b.until(s => !s.pending.length, 'burst drained');
  assert.equal(b.starts().length, 1);
  const done = b.events().filter(e => e.type === 'chat.message');
  assert.equal(done.length, 5);
  assert.ok(done.every(e => e.status === 'done' && e.agentId === b.starts()[0].id));
});

test('a terminal session always wins: the background run finishes its current event and exits', async t => {
  const b = await boot(t, 2, { FOLO_BG_IDLE_SEC: '30' });
  b.mode('slow');
  await b.act('setBackground', { enabled: true });
  await b.act('createTopic', { title: 'Math' });
  await b.until(s => s.syllabus && s.agent.status === 'online' && s.agent.kind === 'background', 'background agent waiting');

  // 后台进程正在处理一个事件时，终端会话接入，随后又来了一个新事件
  await b.act('chat', { text: 'first' });
  await b.until(s => s.pending.some(e => e.status === 'processing'), 'background run busy');
  const waiting = b.term('wait_for_event', { timeoutSec: 20 });
  await sleep(100);
  let st = await b.state();
  assert.equal(st.agent.kind, 'terminal');
  assert.equal(st.agent.status, 'online');
  await b.act('chat', { text: 'second' });
  const ev = await waiting;
  assert.equal(ev.type, 'chat.message');
  assert.equal(ev.payload.text, 'second');             // the terminal session gets the new event…
  await b.term('complete_event', { eventId: ev.eventId });

  // …而后台进程把手上的做完，然后收到 shutdown 退出
  await b.until(() => b.log().some(l => l.type === 'shutdown'), 'background run told to stop');
  assert.equal(b.log().find(l => l.type === 'shutdown').reason, 'terminal');
  st = await b.until(s => !s.agent.background.running, 'background run exited');
  const chats = b.events().filter(e => e.type === 'chat.message');
  assert.deepEqual(chats.map(e => [e.payload.text, e.status, /^bg-/.test(e.agentId)]), [['first', 'done', true], ['second', 'done', false]]);   // no event was handled twice
  assert.equal(st.assistant.filter(m => /reply from bg-/.test(m.text)).length, 1);

  // 终端会话在场期间，新的请求不会再启动后台进程
  const again = b.term('wait_for_event', { timeoutSec: 20 });
  await b.act('chat', { text: 'third' });
  assert.equal((await again).payload.text, 'third');
  await sleep(500);
  assert.equal(b.starts().length, 1);
  assert.equal((await b.state()).agent.background.error, null);

  // 终端会话走了之后，后台进程重新接手
  await b.release();
  await b.act('chat', { text: 'fourth' });
  await b.until(() => b.starts().length === 2, 'background run started again after the terminal left');
});

test('a crash puts the event back in the queue, says so, and backs off instead of respawning in a loop', async t => {
  const b = await boot(t, 3);
  b.mode('crash');
  await b.act('setBackground', { enabled: true });
  await b.act('createTopic', { title: 'Math' });
  let st = await b.until(s => s.agent.background.error, 'first failure');
  assert.equal(st.agent.background.error.kind, 'crash');
  assert.match(st.agent.background.error.message, /后台 Claude/);
  assert.equal(st.agent.status, 'offline');            // not "standby": the page must not promise an answer
  assert.ok(st.agent.background.retryInSec >= 1);
  assert.deepEqual(st.pending.map(e => e.status), ['pending']);   // back in the queue
  assert.equal(b.starts().length, 1);

  // 退避时间翻倍：约 0.7 秒后第二次，再约 1.4 秒后第三次；同一个事件失败三次后不再重试
  await b.until(() => b.starts().length === 3, 'third attempt');
  const [t1, t2, t3] = b.starts().map(l => l.t);
  assert.ok(t2 - t1 >= 650, `first wait was ${t2 - t1} ms`);          // never a tight respawn loop
  assert.ok(t3 - t2 >= 1300, `second wait was ${t3 - t2} ms`);        // and each wait is longer than the last
  st = await b.until(s => !s.pending.length, 'event given up');
  assert.equal(b.events().find(e => e.type === 'topic.create').status, 'failed');
  await sleep(900);
  assert.equal(b.starts().length, 3);

  // "现在重试"清掉退避；成功处理一个事件后错误消失
  b.mode('ok');
  await b.act('chat', { text: 'hi' });
  await sleep(300);
  assert.equal(b.starts().length, 3);                  // backing off
  await b.act('retryBackground');
  st = await b.until(s => s.assistant.some(m => /reply from bg-/.test(m.text)), 'reply after retry');
  assert.equal(st.agent.background.error, null);
});

test('not logged in, usage limit, missing command and an API-key setup are reported in plain words and retried slowly', async t => {
  const b = await boot(t, 4);
  await b.act('setBackground', { enabled: true });
  b.mode('login');
  await b.act('createTopic', { title: 'Math' });
  let st = await b.until(s => s.agent.background.error, 'login failure');
  assert.equal(st.agent.background.error.kind, 'login');
  assert.match(st.agent.background.error.message, /\/login/);
  assert.ok(st.agent.background.retryInSec > 5);       // 20× the base backoff: it needs the learner
  assert.equal(st.pending.length, 1);
  await sleep(900);
  assert.equal(b.starts().length, 1);

  b.mode('limit');
  await b.act('retryBackground');
  st = await b.until(s => s.agent.background.error?.kind === 'limit', 'limit failure');
  assert.equal(b.starts().length, 2);

  // 设置里配了 apiKeyHelper：根本不启动
  fs.mkdirSync(path.join(b.ws, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(b.ws, '.claude', 'settings.json'), JSON.stringify({ apiKeyHelper: '/bin/key.sh' }));
  await b.act('retryBackground');
  st = await b.until(s => s.agent.background.error?.kind === 'apikey', 'api key refusal');
  assert.equal(b.starts().length, 2);
  fs.rmSync(path.join(b.ws, '.claude'), { recursive: true });

  // 命令不存在
  const c = await boot(t, 5, { FOLO_CLAUDE_CMD: path.join(os.tmpdir(), 'no-such-claude-binary') });
  await c.act('setBackground', { enabled: true });
  await c.act('createTopic', { title: 'Math' });
  st = await c.until(s => s.agent.background.error, 'missing command');
  assert.equal(st.agent.background.error.kind, 'missing');
  assert.equal(st.pending.length, 1);
});
