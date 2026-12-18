// 后台运行：用假的 claude 和 codex 可执行文件（tests/fixtures/fake-*.mjs）代替真的，不会调用任何模型。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENTS, childEnv, cleanModel, codexCatalog } from '../server/agents.js';
import { agentName } from '../server/util.js';
import { Background } from '../server/background.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, '..', 'server', 'index.js');
const STUB = path.join(HERE, 'fixtures', 'fake-claude.mjs');
const CODEX = path.join(HERE, 'fixtures', 'fake-codex.mjs');
const NONE = path.join(os.tmpdir(), 'no-such-agent-binary');
const PORT = 48000 + Math.floor(Math.random() * 500);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 先等服务真的退出再删文件夹：直接删时服务可能还在写 .folo，偶尔报 ENOTEMPTY。 */
async function stopAndRemove(child, ws) {
  if (child.exitCode === null && child.signalCode === null) {
    const gone = new Promise(r => child.once('exit', r));
    child.kill();
    await Promise.race([gone, sleep(3000)]);
  }
  fs.rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/** 起一个只有 HTTP 的服务（没有终端会话），返回扮演浏览器、终端 Agent 的小工具。 */
async function boot(t, n, env = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-bg-'));
  const port = PORT + n * 30;
  const logFile = path.join(ws, 'stub.log'), modeFile = path.join(ws, 'stub.mode');
  fs.writeFileSync(logFile, '');
  const child = spawn(process.execPath, [SERVER, '--workspace', ws, '--port', String(port), '--http-only'], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, HOME: ws, FOLO_VIDEO: 'off', FOLO_CLAUDE_CMD: STUB, FOLO_CODEX_CMD: NONE, CODEX_HOME: path.join(ws, 'codex-home'), FOLO_STUB_LOGIN_FILE: path.join(ws, 'stub.login'), FOLO_STUB_LOG: logFile, FOLO_STUB_MODE_FILE: modeFile, FOLO_BG_GRACE_MS: '100', FOLO_BG_IDLE_SEC: '1', FOLO_BG_BACKOFF_MS: '700', FOLO_BG_KILL_AFTER_MS: '500',
      ANTHROPIC_API_KEY: 'sk-should-never-reach-the-child', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDECODE: '1', OPENAI_API_KEY: 'sk-nor-this-one', CODEX_API_KEY: 'sk-nor-this', CODEX_THREAD_ID: 't', CLAUDE_CODE_OAUTH_TOKEN: 'subscription-token', ...env },
  });
  t.after(() => stopAndRemove(child, ws));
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
  const env = childEnv({ PATH: '/bin', ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't', ANTHROPIC_BASE_URL: 'u', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_USE_VERTEX: '1', CLAUDE_CODE_USE_FOUNDRY: '1', ANTHROPIC_PROFILE: 'p', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'x', CLAUDE_CODE_OAUTH_TOKEN: 'sub', OPENAI_API_KEY: 'k', OPENAI_BASE_URL: 'u', CODEX_API_KEY: 'k', CODEX_THREAD_ID: 't', CODEX_SANDBOX: 's', CODEX_HOME: '/c', HOME: '/h' });
  assert.deepEqual(Object.keys(env).sort(), ['CLAUDE_CODE_OAUTH_TOKEN', 'CODEX_HOME', 'HOME', 'MCP_TOOL_TIMEOUT', 'PATH']);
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
  assert.equal(first.format, 'stream-json');            // so the run says which model it is on before it does any work
  assert.equal(first.verbose, true);                    // claude -p refuses stream-json without --verbose
  assert.equal(first.tools, 18);                       // every folo tool is allowed (15 + 3 for reading sources), nothing else — not add_source, which is for the terminal only
  assert.equal(first.promptHasSkill, true);            // the /learn skill text is the prompt
  assert.equal(fs.realpathSync(first.cwd), fs.realpathSync(b.ws));
  assert.deepEqual(first.billingEnv, []);              // no API key, base URL, cloud switch or host-session marker
  assert.equal(first.oauth, 'subscription-token');
  assert.match(first.id, /^bg-/);

  // 在等下一个请求时：在线，而且标明是后台；没选模型，页面知道「默认」这次是哪个
  st = await b.until(s => s.agent.status === 'online', 'background agent waiting');
  assert.equal(st.agent.kind, 'background');
  assert.deepEqual(st.agent.background.actual, { id: 'claude-sonnet-9-1', label: 'Sonnet 9.1' });
  assert.equal(st.agent.background.defaultModel, 'Sonnet 9.1');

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
  assert.match(st.agent.background.error.message, /^Claude Code 没有处理完就退出了/);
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

  b.mode('expired');                                    // signed in once, but the sign-in has run out
  await b.act('retryBackground');
  await b.until(() => b.starts().length === 2, 'second start');
  st = await b.until(s => s.agent.background.error, 'expired login');
  assert.equal(st.agent.background.error.kind, 'login');

  b.mode('limit');
  await b.act('retryBackground');
  st = await b.until(s => s.agent.background.error?.kind === 'limit', 'limit failure');
  assert.equal(b.starts().length, 3);

  // 设置里配了 apiKeyHelper：根本不启动
  fs.mkdirSync(path.join(b.ws, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(b.ws, '.claude', 'settings.json'), JSON.stringify({ apiKeyHelper: '/bin/key.sh' }));
  await b.act('retryBackground');
  st = await b.until(s => s.agent.background.error?.kind === 'apikey', 'api key refusal');
  assert.equal(b.starts().length, 3);
  fs.rmSync(path.join(b.ws, '.claude'), { recursive: true });

  // 命令不存在
  const c = await boot(t, 5, { FOLO_CLAUDE_CMD: NONE });
  await c.act('setBackground', { enabled: true });
  await c.act('createTopic', { title: 'Math' });
  st = await c.until(s => s.agent.background.error, 'missing command');
  assert.equal(st.agent.background.error.kind, 'missing');
  assert.equal(st.pending.length, 1);
});

test('Codex can be the background agent: locked down to Folo tools, with its own model, and switching back and forth works', async t => {
  const b = await boot(t, 6, { FOLO_CODEX_CMD: CODEX, FOLO_BG_IDLE_SEC: '30' });
  fs.mkdirSync(path.join(b.ws, 'codex-home'));
  fs.writeFileSync(path.join(b.ws, 'codex-home', 'config.toml'), 'model = "gpt-mine"\nmodel_reasoning_effort = "high"\n\n[mcp_servers.other]\ncommand = "x"\nmodel = "not-this"\n');
  let st = await b.state();
  assert.deepEqual(st.agent.background.agents, [{ id: 'claude', label: 'Claude Code', installed: true }, { id: 'codex', label: 'Codex', installed: true }]);
  assert.equal(st.agent.background.agent, 'claude');   // nothing chosen yet: the first installed one
  assert.equal(st.agent.background.enabled, false);

  st = (await b.act('setBackground', { agent: 'codex' })).state;
  assert.equal(st.agent.background.agent, 'codex');
  assert.equal(st.agent.background.enabled, false);    // choosing does not switch it on
  assert.equal(st.agent.background.defaultModel, 'gpt-mine');   // what Default means, read from the learner's Codex settings
  assert.equal(st.agent.background.actual, null);                // …but nothing has run, so nothing is shown as used
  await b.act('setBackground', { enabled: true });
  await b.act('createTopic', { title: 'Math' });
  st = await b.until(s => s.syllabus && s.agent.status === 'online', 'codex handled topic.create');
  assert.equal(st.agent.kind, 'background');
  assert.equal(st.agent.name, 'Codex');
  const first = b.starts()[0];
  assert.equal(first.agent, 'codex');
  assert.equal(first.exec, true);
  assert.equal(first.last, '-');                        // the prompt goes in on stdin
  assert.equal(first.promptHasSkill, true);
  assert.equal(first.sandbox, 'read-only');
  assert.equal(first.ignoreConfig, true);               // the learner's other MCP servers stay out
  for (const f of ['shell_tool', 'unified_exec', 'apps', 'plugins']) assert.ok(first.disabled.includes(f), f);
  assert.equal(first.tools, 18);
  assert.ok(first.timeout >= 600);                      // Codex gives a tool 60 seconds by default; wait_for_event needs minutes
  assert.equal(first.model, 'gpt-mine');                // from the learner's own Codex settings
  assert.equal(first.effort, '"high"');
  assert.deepEqual(first.billingEnv, []);

  // 换模型、换 AI 工具：正在跑的那个退出，下一个请求由新的来做
  await b.act('setBackground', { model: 'gpt-other' });
  await b.until(s => !s.agent.background.running, 'old run told to stop');
  assert.equal(b.log().findLast(l => l.type === 'shutdown').reason, 'switched');
  await b.act('chat', { text: 'one' });
  await b.until(s => s.assistant.some(m => /reply from bg-2/.test(m.text)), 'reply from the new model');
  assert.equal(b.starts()[1].model, 'gpt-other');
  await b.act('setBackground', { agent: 'claude', model: 'opus' });
  await b.act('chat', { text: 'two' });
  st = await b.until(s => s.assistant.some(m => /reply from bg-3/.test(m.text)), 'reply from claude');
  assert.equal(b.starts()[2].agent, 'claude');
  assert.equal(b.starts()[2].model, 'opus');
  // 每个 AI 工具记着自己的模型；留空就回到默认
  st = (await b.act('setBackground', { agent: 'codex' })).state;
  assert.equal(st.agent.background.model, 'gpt-other');
  st = (await b.act('setBackground', { model: '' })).state;
  assert.equal(st.agent.background.model, '');
  for (const bad of [{ agent: 'nope' }, { agent: '__proto__' }, { model: '--dangerously-bypass' }, { model: 'a b' }, { model: 'x"; y' }]) await assert.rejects(b.act('setBackground', bad), /不认识/);
});

test('Codex: API-key sign-in, no sign-in, limits and a wrong model are reported; what the learner writes is not mistaken for an error', async t => {
  const b = await boot(t, 7, { FOLO_CLAUDE_CMD: NONE, FOLO_CODEX_CMD: CODEX });
  const login = x => fs.writeFileSync(path.join(b.ws, 'stub.login'), x);
  const fails = async (kind, re) => { const st = await b.until(s => s.agent.background.error?.kind === kind, kind); assert.match(st.agent.background.error.message, re); };
  login('Logged in using an API key - sk-***');
  await b.act('setBackground', { enabled: true });      // claude is not on this computer → codex
  await b.act('createTopic', { title: 'Math' });
  await fails('apikey', /^Codex 配置了 API Key/);
  login('Not logged in');
  await b.act('retryBackground');
  await fails('login', /codex login/);
  assert.equal(b.starts().length, 0);                   // neither started anything
  login('');
  b.mode('limit');
  await b.act('retryBackground');
  await fails('limit', /^Codex 的用量额度/);
  b.mode('badmodel');
  await b.act('setBackground', { model: 'nope-1' });
  await fails('model', /「nope-1」/);
  b.mode('misleading');                                 // a tool result that merely talks about limits and logins
  await b.act('retryBackground');
  await fails('crash', /^Codex 没有处理完/);
});

test('Codex: a default model in the learner\'s own settings that does not work is skipped, without showing an error', async t => {
  const b = await boot(t, 10, { FOLO_CODEX_CMD: CODEX, FOLO_BG_IDLE_SEC: '30' });
  fs.mkdirSync(path.join(b.ws, 'codex-home'));
  fs.writeFileSync(path.join(b.ws, 'codex-home', 'config.toml'), 'model = "gpt-mine"\n');
  b.mode('badown');
  await b.act('setBackground', { agent: 'codex', enabled: true });
  await b.act('createTopic', { title: 'Math' });
  const st = await b.until(s => s.syllabus || s.agent.background.error, 'handled on the second try');
  assert.equal(st.agent.background.error, null);
  assert.deepEqual(b.starts().map(x => x.model), ['gpt-mine', null]);
});

test('the page learns which tool is connected; model names and agent names are read strictly', async t => {
  const b = await boot(t, 8);
  const call = agentName => fetch(`http://127.0.0.1:${b.port}/agent/call`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tool: 'get_context', args: {}, agentId: 'mcp-x', agentName }) });
  assert.equal((await b.state()).agent.name, null);
  await call('codex-mcp-client');
  assert.equal((await b.state()).agent.name, 'Codex');
  await b.release('mcp-x');
  assert.equal((await b.state()).agent.name, null);
  await call({ not: 'a string' });
  assert.equal((await b.state()).agent.name, null);
  for (const [raw, shown] of [['claude-code', 'Claude Code'], ['claude-ai', 'Claude'], ['cursor-vscode', 'Cursor'], ['opencode', 'OpenCode'], ['my <b>tool</b>', 'my btoolb'], ['', '']]) assert.equal(agentName(raw), shown);
  for (const ok of ['opus', 'gpt-6-astra', 'ollama/qwen3:8b', 'claude-opus-5-5[1m]', '']) assert.equal(cleanModel(` ${ok} `), ok);
  for (const bad of ['-m', '--x', 'a b', 'a"b', 'a\nb', 'a;b', 'x'.repeat(200)]) assert.equal(cleanModel(bad), null);
  const { args } = AGENTS.codex.launch({ prompt: 'p', mcp: { command: 'node', args: ['a b', '学'], env: { FOLO_AGENT_ID: 'bg-1' } }, tools: ['get_context'], model: 'ollama/qwen3', env: {}, root: '/w' });
  assert.ok(args.join(' ').includes('--oss --local-provider ollama -m qwen3'));
  assert.ok(args.includes('mcp_servers.folo.args=["a b","学"]'));
});

test('a service started over MCP knows the tool from its clientInfo', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-bg-'));
  const port = PORT + 9 * 30;
  const child = spawn(process.execPath, [SERVER, '--workspace', ws, '--port', String(port)], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, HOME: ws, FOLO_VIDEO: 'off' } });
  t.after(() => stopAndRemove(child, ws));
  let out = ''; child.stdout.on('data', d => { out += d; });
  const send = m => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-mcp-client', version: '1' } } });
  send({ id: 2, method: 'tools/call', params: { name: 'get_context', arguments: {} } });
  for (let i = 0; i < 60 && !/"id":2/.test(out); i++) await sleep(100);
  const st = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json();
  assert.equal(st.agent.name, 'Codex');
  assert.equal(st.agent.kind, 'terminal');
});

test('an AI tool that kills its MCP process does not leave the request it was working on stuck', async t => {
  const b = await boot(t, 11);
  await b.act('createTopic', { title: 'Math' });
  const child = spawn(process.execPath, [SERVER, '--workspace', b.ws, '--port', String(b.port)], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, HOME: b.ws, FOLO_VIDEO: 'off' } });
  t.after(() => child.kill('SIGKILL'));
  let out = ''; child.stdout.on('data', d => { out += d; });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'wait_for_event', arguments: {} } }) + '\n');
  await b.until(s => s.pending[0]?.status === 'processing', 'the terminal session has the request');
  child.kill('SIGTERM');
  const st = await b.until(s => s.pending[0]?.status === 'pending', 'the request is back in the queue');
  assert.equal(st.agent.status, 'offline');
  assert.match(out, /topic\.create/);
});

test('model picker: each tool lists its models, and the page learns which model a run really used', async t => {
  const b = await boot(t, 12, { FOLO_CODEX_CMD: CODEX, FOLO_BG_IDLE_SEC: '30' });
  let st = await b.state();
  const bg = () => st.agent.background;
  assert.deepEqual(bg().models.map(m => m.id), ['fable', 'opus', 'sonnet', 'haiku']);   // Claude Code: its aliases, always the newest of each
  assert.equal(bg().actual, null);                      // nothing has run yet
  assert.equal(bg().defaultModel, '');

  // 存的是大写的 Opus（以前的输入框里这么写的）：照样交给它，页面上显示实际的模型
  await b.act('setBackground', { enabled: true, model: 'Opus' });
  await b.act('createTopic', { title: 'Math' });
  st = await b.until(s => s.agent.background.actual?.id === 'claude-opus-9-9', 'the model claude reported');
  assert.deepEqual(bg().actual, { id: 'claude-opus-9-9', label: 'Opus 9.9' });
  assert.equal(bg().running, true);
  assert.equal(b.starts()[0].model, 'Opus');
  assert.match(fs.readFileSync(path.join(b.ws, '.folo', 'background.log'), 'utf8'), /bg-1-\S+ model: claude-opus-9-9/);
  // 设置里没写模型，「默认」由账号决定：服务问了 Claude Code 一次（读到 init 就停，不算一次运行），之后不再问
  st = await b.until(s => s.agent.background.defaultModel, 'what Default means');
  assert.equal(bg().defaultModel, 'Sonnet 9.1');
  st = (await b.act('setBackground', { model: '' })).state;
  assert.equal(bg().defaultModel, 'Sonnet 9.1');
  assert.equal(bg().actual, null);                       // asked, not used: nothing is shown as "last used"
  st = (await b.act('setBackground', { model: 'Opus' })).state;
  const probes = b.log().filter(l => l.at === 'probe');
  assert.equal(probes.length, 1);
  assert.equal(probes[0].tools, '');                     // no tools at all, and no Folo MCP: it cannot do anything
  assert.equal(b.starts().length, 1);
  assert.match(fs.readFileSync(path.join(b.ws, '.folo', 'background.log'), 'utf8'), /claude: the default model is claude-sonnet-9-1/);

  // Codex：模型列表来自它自己的目录，藏起来的和名字不对的不要，按 priority 排
  st = (await b.act('setBackground', { agent: 'codex' })).state;
  st = await b.until(s => s.agent.background.models.length === 2, 'the codex catalog');
  assert.deepEqual(bg().models, [{ id: 'gpt-a', label: 'GPT-A' }, { id: 'gpt-b', label: 'GPT-B' }]);
  st = (await b.act('setBackground', { model: 'gpt-b' })).state;
  await b.act('chat', { text: 'hi' });
  st = await b.until(s => s.agent.background.running && s.agent.background.actual, 'codex running');
  assert.deepEqual(bg().actual, { id: 'gpt-b', label: 'GPT-B' });   // Codex does not report it; the one we passed is what it used

  // 换回 Claude Code：上次选的 Opus 还记得，实际模型也还在
  st = (await b.act('setBackground', { agent: 'claude' })).state;
  assert.equal(bg().model, 'Opus');
  assert.deepEqual(bg().actual, { id: 'claude-opus-9-9', label: 'Opus 9.9' });

  // stream-json 里有工具结果，学习者写的字不能被当成「没登录」
  await b.act('setBackground', { enabled: false });
  await b.until(s => !s.agent.background.running, 'the run to stop');
  b.mode('misleading');
  await b.act('setBackground', { enabled: true });
  await b.act('chat', { text: 'how do I fix "not logged in"?' });
  st = await b.until(s => s.agent.background.error, 'the misleading run to fail');
  assert.equal(bg().error.kind, 'crash');
});

test('model names: Claude ids read nicely, Codex catalog is filtered, and only real errors count in Claude output', () => {
  const c = AGENTS.claude;
  for (const [id, shown] of [['claude-opus-5-5', 'Opus 5.5'], ['claude-sonnet-4-5-20250929', 'Sonnet 4.5'], ['claude-opus-4-20250514', 'Opus 4'], ['claude-fable-5-2[1m]', 'Fable 5.2 (1M)'], ['my-model', 'my-model']]) assert.equal(c.pretty(id), shown);
  assert.equal(c.reported('{"type":"system","subtype":"init","model":"claude-opus-5-5"}'), 'claude-opus-5-5');
  for (const no of ['{"type":"system","subtype":"hook_started"}', 'not json', '{"type":"assistant","model":"x"}']) assert.equal(c.reported(no), null);
  const out = [
    '{"type":"user","message":{"content":[{"type":"tool_result","content":"Not logged in · Please run /login and usage limit"}]}}',
    '{"type":"assistant","message":{"content":[{"type":"text","text":"You\'ve hit your session limit"}]}}',
    '{"type":"assistant","error":"authentication_failed","message":{}}',
    '{"type":"result","result":"done"}',
    '[claude-code:unrecognized_model] {"model":"x"}',
  ].join('\n');
  assert.equal(c.errorText(out), 'authentication_failed\ndone\n[claude-code:unrecognized_model] {"model":"x"}');
  assert.equal(codexCatalog({ models: [{ slug: 'a', visibility: 'hide' }, { slug: 'b', priority: 2 }, { slug: 'c', display_name: 'C', priority: 1 }, { slug: '--x' }, null] }).map(m => m.label).join(), 'C,b');
  for (const bad of [null, {}, { models: 'x' }, { models: [] }]) assert.equal(codexCatalog(bad), null);
  assert.equal(AGENTS.claude.launch({ prompt: 'p', mcp: {}, tools: [], model: 'opus', runtimeDir: fs.mkdtempSync(path.join(os.tmpdir(), 'folo-l-')) }).model, 'opus');
  assert.equal(AGENTS.codex.launch({ prompt: 'p', mcp: { command: 'n', args: [], env: {} }, tools: [], model: '', env: { CODEX_HOME: '/nonexistent' }, root: '/w' }).model, '');
});

test('the background prompt uses the skill that came with this program, not an old copy in the study folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-bg-skill-'));
  try {
    fs.mkdirSync(path.join(root, '.claude', 'skills', 'learn'), { recursive: true });
    fs.writeFileSync(path.join(root, '.claude', 'skills', 'learn', 'SKILL.md'), '---\nname: learn\n---\nOLD COPY without the video section\n');
    const text = Object.create(Background.prototype, { app: { value: { store: { root } } } }).skillText();
    assert.ok(!text.includes('OLD COPY'));
    assert.match(text, /## Making a lesson video/);
    assert.ok(!text.includes('{{FOLO}}'));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
