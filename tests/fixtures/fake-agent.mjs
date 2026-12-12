// 假的后台 AI 工具共用的部分：不调用任何模型，按 FOLO_STUB_MODE_FILE 里写的模式扮演后台 Agent，
// 直接走 HTTP 的 /agent/call。fake-claude.mjs 和 fake-codex.mjs 各自负责读自己那一套命令行参数。
import fs from 'node:fs';

export const mode = (() => { try { return fs.readFileSync(process.env.FOLO_STUB_MODE_FILE, 'utf8').trim() || 'ok'; } catch { return 'ok'; } })();
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function play({ cfg, start, fail }) {
  const port = cfg.args[cfg.args.indexOf('--port') + 1];
  const id = cfg.env.FOLO_AGENT_ID;
  const log = o => fs.appendFileSync(process.env.FOLO_STUB_LOG, JSON.stringify({ id, mode, t: Date.now(), ...o }) + '\n');
  log({
    at: 'start', cwd: process.cwd(),
    billingEnv: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDECODE', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_THREAD_ID'].filter(k => process.env[k] !== undefined),
    ...start,
  });
  if (fail[mode]) { console.log(fail[mode]); process.exit(1); }
  if (mode === 'silent') { await sleep(60_000); process.exit(0); }   // 启动了但从不连接

  async function call(tool, args = {}) {
    const r = await fetch(`http://127.0.0.1:${port}/agent/call`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tool, args, agentId: id }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    return j.result;
  }
  const Q = kp => ({ type: 'single', stem: '1 + 1 = ?', options: ['1', '2', '3'], answer: 'B', kpIds: [kp], difficulty: 1, explanation: { summary: 'two' } });
  for (;;) {
    const ev = await call('wait_for_event', { timeoutSec: 240 });
    log({ at: 'event', type: ev.type, eventId: ev.eventId, reason: ev.reason });
    if (ev.type === 'shutdown') { console.log(JSON.stringify({ type: 'result', result: 'done' })); process.exit(0); }
    if (mode === 'crash') process.exit(1);            // 拿了事件，没做完就退出
    if (mode === 'misleading') { console.log(JSON.stringify({ type: 'item.completed', item: { type: 'mcp_tool_call', result: 'the learner asked about a usage limit and how to say "not logged in"' } })); process.exit(1); }
    if (mode === 'slow') await sleep(1200);
    const p = ev.payload || {};
    if (ev.type === 'topic.create') await call('save_syllabus', { chapters: [{ id: 'a', title: 'A', points: [{ id: 'a.1', title: 'one' }, { id: 'a.2', title: 'two' }] }] });
    else if (ev.type === 'syllabus.confirm') await call('save_plan', { pace: 'self', profile: {} });
    else if (ev.type === 'set.generate') await call('add_questions', { setId: p.setId, questions: Array.from({ length: p.count }, () => Q(p.allocation[0].points[0].id)) });
    else if (ev.type === 'chat.message') await call('post_message', { scope: 'assistant', text: `reply from ${id}` });
  }
}
