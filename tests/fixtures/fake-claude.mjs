#!/usr/bin/env node
// 测试用的假 claude：不调用任何模型，按 FOLO_STUB_MODE_FILE 里写的模式扮演后台 Agent。
// 它读 --mcp-config 找到服务的端口和自己的 agentId，然后直接走 HTTP 的 /agent/call。
import fs from 'node:fs';

const argv = process.argv.slice(2);
const after = f => argv[argv.indexOf(f) + 1];
const cfg = JSON.parse(fs.readFileSync(after('--mcp-config'), 'utf8')).mcpServers.folo;
const port = cfg.args[cfg.args.indexOf('--port') + 1];
const id = cfg.env.FOLO_AGENT_ID;
const mode = (() => { try { return fs.readFileSync(process.env.FOLO_STUB_MODE_FILE, 'utf8').trim() || 'ok'; } catch { return 'ok'; } })();
const log = o => fs.appendFileSync(process.env.FOLO_STUB_LOG, JSON.stringify({ id, mode, t: Date.now(), ...o }) + '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));

log({
  at: 'start', cwd: process.cwd(), print: argv[0] === '-p', strict: argv.includes('--strict-mcp-config'),
  tools: argv.filter(a => a.startsWith('mcp__folo__')).length, promptHasSkill: /wait_for_event/.test(argv[1] || ''),
  billingEnv: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDECODE'].filter(k => process.env[k] !== undefined),
  oauth: process.env.CLAUDE_CODE_OAUTH_TOKEN || null,
});

async function call(tool, args = {}) {
  const r = await fetch(`http://127.0.0.1:${port}/agent/call`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tool, args, agentId: id }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return j.result;
}
const Q = kp => ({ type: 'single', stem: '1 + 1 = ?', options: ['1', '2', '3'], answer: 'B', kpIds: [kp], difficulty: 1, explanation: { summary: 'two' } });

if (mode === 'login') { console.log('Not logged in · Please run /login'); process.exit(1); }
if (mode === 'limit') { console.log("You've hit your session limit · resets 3am"); process.exit(1); }
if (mode === 'silent') { await sleep(60_000); process.exit(0); }   // 启动了但从不连接

for (;;) {
  const ev = await call('wait_for_event', { timeoutSec: 240 });
  log({ at: 'event', type: ev.type, eventId: ev.eventId, reason: ev.reason });
  if (ev.type === 'shutdown') { console.log(JSON.stringify({ type: 'result', result: 'done' })); process.exit(0); }
  if (mode === 'crash') process.exit(1);            // 拿了事件，没做完就退出
  if (mode === 'slow') await sleep(1200);
  const p = ev.payload || {};
  if (ev.type === 'topic.create') await call('save_syllabus', { chapters: [{ id: 'a', title: 'A', points: [{ id: 'a.1', title: 'one' }, { id: 'a.2', title: 'two' }] }] });
  else if (ev.type === 'syllabus.confirm') await call('save_plan', { pace: 'self', profile: {} });
  else if (ev.type === 'set.generate') await call('add_questions', { setId: p.setId, questions: Array.from({ length: p.count }, () => Q(p.allocation[0].points[0].id)) });
  else if (ev.type === 'chat.message') await call('post_message', { scope: 'assistant', text: `reply from ${id}` });
}
