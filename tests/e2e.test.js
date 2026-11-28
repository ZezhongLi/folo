// 端到端：真正启动服务进程，用 stdio 上的 MCP 扮演 Agent，用 HTTP 扮演浏览器。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'index.js');
const PORT = 47000 + Math.floor(Math.random() * 500);

function startServer(ws, extra = [], port = PORT) {
  const child = spawn(process.execPath, [SERVER, '--workspace', ws, '--port', String(port), ...extra], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, FOLO_TODAY: '2026-11-11' } });
  const pending = new Map(); let id = 0, err = '';
  child.stderr.on('data', d => { err += d; });
  readline.createInterface({ input: child.stdout }).on('line', l => { const m = JSON.parse(l); pending.get(m.id)?.(m); pending.delete(m.id); });
  const rpc = (method, params) => new Promise(res => { const i = ++id; pending.set(i, res); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n'); });
  const tool = async (name, args = {}) => {
    const r = await rpc('tools/call', { name, arguments: args });
    const text = r.result.content[0].text;
    if (r.result.isError) throw new Error(text);
    return JSON.parse(text);
  };
  return { child, rpc, tool, stderr: () => err, notify: (method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n'), nextId: () => id + 1 };
}
async function waitUp(port = PORT) {
  for (let i = 0; i < 50; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/ping`); if (r.ok) return; } catch { /* retry */ } await new Promise(r => setTimeout(r, 100)); }
  throw new Error('server did not start');
}
const browser = (port = PORT) => ({
  async act(action, args = {}, set = '') {
    const r = await fetch(`http://127.0.0.1:${port}/api/action`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, args, set }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    return j;
  },
  async state(set = '') { return (await fetch(`http://127.0.0.1:${port}/api/state?set=${set}`)).json(); },
});

const Q = (over = {}) => ({ type: 'single', stem: '1 + 1 = ?', options: ['1', '2', '3'], answer: 'B', kpIds: ['basics.add'], difficulty: 1, explanation: { summary: '一加一等于二', options: { A: '少算了', B: '正确', C: '多算了' } }, ...over });

test('full learning loop over MCP + HTTP', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const s = startServer(ws);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const b = browser();

  // --- MCP 握手 ---
  const init = await s.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  assert.equal(init.result.serverInfo.name, 'folo');
  assert.equal(init.result.protocolVersion, '2025-06-18');
  s.notify('notifications/initialized');
  const tools = (await s.rpc('tools/list')).result.tools.map(x => x.name);
  for (const n of ['get_context', 'wait_for_event', 'add_questions', 'post_message', 'save_grading', 'fix_question']) assert.ok(tools.includes(n), n);
  await waitUp();

  // --- 一开始没有主题；Agent 没在等待时是"处理中/离线" ---
  let ctx = await s.tool('get_context');
  assert.equal(ctx.topic, null);
  assert.equal(ctx.url, `http://127.0.0.1:${PORT}`);

  // --- 浏览器新建主题 → Agent 收到事件 → 提问 ---
  const waiting = s.tool('wait_for_event', { timeoutSec: 20 });
  await new Promise(r => setTimeout(r, 150));
  assert.equal((await b.state()).agent.status, 'online');
  await b.act('createTopic', { title: 'Python', goal: '数据分析' });
  let ev = await waiting;
  assert.equal(ev.type, 'topic.create');
  assert.equal(ev.payload.topicId, 'python');
  assert.match(ev.payload.languages.questions, /Chinese/);
  // 学英语的场景：题目用英文，讲解用中文；界面语言切到英文
  await b.act('updateTopic', { language: 'en', explainLanguage: 'zh' });
  await b.act('setUiLanguage', { language: 'en' });
  let lst = await b.state();
  assert.equal(lst.topic.language, 'en');
  assert.equal(lst.topic.explainLanguage, 'zh');
  assert.equal(lst.workspace.uiLanguage, 'en');
  assert.equal((await s.tool('get_context')).uiLanguage, 'English');
  await s.tool('post_message', { scope: 'assistant', text: '你的基础如何？' });
  let st = await b.state();
  assert.equal(st.assistant.at(-1).text, '你的基础如何？');
  assert.equal(st.agent.status, 'busy');

  // --- 用户回答 → Agent 保存知识点树（草稿）---
  await b.act('chat', { scope: 'assistant', text: '零基础，30 天学完' });
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'chat.message');
  assert.equal(ev.payload.text, '零基础，30 天学完');
  assert.equal(ev.payload.languages.questions, 'English');
  assert.match(ev.payload.languages.explanations, /Chinese/);
  assert.equal(ev.payload.state.syllabus, 'missing');
  const syl = await s.tool('save_syllabus', { chapters: [{ id: 'basics', title: '基础', points: [{ id: 'basics.add', title: '加法' }, { title: 'Subtraction' }] }, { title: '容器', points: ['列表'] }] });
  assert.equal(syl.status, 'draft');
  assert.deepEqual(syl.chapters[0].points, ['basics.add', 'basics.subtraction']);
  await b.act('createSet', { count: 5 });   // 草稿状态下也允许先练习

  // 上面那组题是在草稿状态下创建的（允许），先结束掉它，保持后面的流程干净
  st = await b.state();
  await b.act('finishSet', { setId: st.activeSetId });

  // --- 确认知识点树 → Agent 排计划 → 确认计划 ---
  await b.act('confirmSyllabus');
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  while (ev.type !== 'syllabus.confirm') ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.payload.planStatus, 'missing');
  const plan = await s.tool('save_plan', { mode: 'deadline', days: 3, dailyCount: 6 });
  assert.equal(plan.days, 3);
  assert.equal(plan.endDate, '2026-11-13');
  await b.act('confirmPlan');
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'plan.confirm');
  st = await b.state();
  assert.equal(st.plan.status, 'confirmed');
  assert.equal(st.stats.todayTarget, 6);
  assert.equal(st.stats.newToday[0], 'basics.add');

  // --- 生成题目：分批、校验、答案在作答前不下发 ---
  const created = await b.act('createSet', { count: 4, mode: 'mixed', feedback: 'each', types: ['single', 'multiple', 'truefalse', 'short'] });
  const setId = created.result.setId;
  assert.equal(created.state.set.meta.status, 'generating');
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'set.generate');
  assert.equal(ev.payload.count, 4);
  assert.equal(ev.payload.allocation[0].kind, 'new');
  let r = await s.tool('add_questions', { setId, questions: [Q(), Q({ kpIds: ['nope'] }), Q({ type: 'multiple', stem: '哪些是偶数', options: ['1', '2', '4'], answer: ['B', 'C'] })] });
  assert.equal(r.added, 2);
  assert.equal(r.rejected.length, 1);
  assert.match(r.rejected[0].errors.join(), /unknown kpIds/);
  st = await b.state(setId);
  assert.equal(st.set.questions.length, 2);
  assert.equal(st.set.questions[0].answer, undefined, '答案不能在作答前发给浏览器');
  assert.equal(st.set.questions[0].explanation, undefined);
  assert.match(st.agent.task, /2\/4/);
  r = await s.tool('add_questions', { setId, questions: [Q({ type: 'truefalse', stem: '2 是偶数', answer: true, options: undefined }), Q({ type: 'short', stem: '解释加法', reference: '合并数量', rubric: ['合并', '数量'], options: undefined, answer: undefined })] });
  assert.equal(r.remaining, 0);
  assert.equal((await b.state(setId)).set.meta.status, 'ready');
  await assert.rejects(s.tool('add_questions', { setId, questions: [Q()] }), /accepts no more/);

  // --- 作答：答错 → 立即判分、揭晓讲解、进错题本、掌握度更新 ---
  st = (await b.act('answer', { setId, qid: 'q01', response: ['A'], timeSpentSec: 7 }, setId)).state;
  assert.equal(st.set.answers.q01.correct, false);
  assert.deepEqual(st.set.questions[0].answer, ['B']);
  assert.equal(st.set.questions[0].explanation.options.A, '少算了');
  assert.equal(st.wrongbook.length, 1);
  assert.equal(st.wrongbook[0].ref, `${setId}/q01`);
  assert.equal(st.mastery['basics.add'].m, 0);
  assert.equal(st.stats.todayDone, 1);
  st = (await b.act('answer', { setId, qid: 'q02', response: ['C', 'B'] }, setId)).state;
  assert.equal(st.set.answers.q02.correct, true);
  assert.equal(st.mastery['basics.add'].m, 0.3);
  st = (await b.act('answer', { setId, qid: 'q03', response: ['A'] }, setId)).state;
  assert.equal(st.set.answers.q03.correct, true);

  // --- 侧边栏提问 → Agent 回复 → 浏览器看到 ---
  await b.act('chat', { scope: 'question', setId, qid: 'q01', text: '为什么我错了？' });
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'chat.message');
  assert.equal(ev.payload.revealed, true);
  assert.deepEqual(ev.payload.userAnswer.response, ['A']);
  assert.deepEqual(ev.payload.question.answer, ['B']);
  await s.tool('post_message', { scope: 'question', setId, qid: 'q01', text: '因为少算了 1。' });
  await s.tool('append_note', { kpId: 'basics.add', kind: '误区', text: '把 1+1 算成 1' });
  st = await b.state(setId);
  assert.deepEqual(st.set.threads.q01.map(m => m.role), ['user', 'agent']);
  assert.equal(st.notes['basics.add'][0].text, '把 1+1 算成 1');
  // 未作答的题：只给提示
  await b.act('chat', { scope: 'question', setId, qid: 'q04', text: '给个提示' });
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.payload.revealed, false);
  assert.match(ev.payload.rule, /hint only/i);

  // --- 简答题：浏览器提交 → Agent 判分 ---
  st = (await b.act('answer', { setId, qid: 'q04', response: '把两个数量合并' }, setId)).state;
  assert.equal(st.set.answers.q04.grading, true);
  assert.equal(st.set.questions[3].reference, undefined);
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'answer.grade');
  assert.deepEqual(ev.payload.rubric, ['合并', '数量']);
  await s.tool('save_grading', { setId, qid: 'q04', score: 1, rubricHits: [true, true], comment: '很好' });
  st = await b.state(setId);
  assert.equal(st.set.answers.q04.correct, true);
  assert.equal(st.set.questions[3].reference, '合并数量');
  assert.equal(st.stats.todayDone, 4);

  // --- 个性化分析 + 报告题目有误（Agent 修题后自动重判）---
  await b.act('explain', { setId, qid: 'q01' });
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'answer.explain');
  await s.tool('save_feedback', { setId, qid: 'q01', text: '你把加法当成了取最大值。' });
  await b.act('dispute', { setId, qid: 'q01', reason: '答案有误' });
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'question.dispute');
  const fx = await s.tool('fix_question', { setId, qid: 'q01', note: '确实有误，已改为 A。', patch: { answer: 'A' } });
  assert.equal(fx.regraded, true);
  st = await b.state(setId);
  assert.equal(st.set.answers.q01.correct, true);
  assert.equal(st.set.answers.q01.feedback, '你把加法当成了取最大值。');
  assert.equal(st.set.answers.q01.flag.status, 'resolved');
  assert.equal(st.wrongbook.length, 0, '重判为正确后应移出错题本');

  // --- 结束这组 → Agent 收到总结事件 ---
  await b.act('finishSet', { setId }, setId);
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'set.finished');
  assert.equal(ev.payload.correct, 4);
  st = await b.state(setId);
  assert.equal(st.set.meta.status, 'finished');
  assert.equal(st.set.meta.score, 1);
  assert.equal(st.activeSetId, null);

  // --- 空闲超时 ---
  ev = await s.tool('wait_for_event', { timeoutSec: 1 });
  assert.equal(ev.type, 'idle');

  // --- 数据落盘 ---
  for (const f of ['folo.json', 'topics/python/topic.json', 'topics/python/syllabus.json', 'topics/python/plan.json', 'topics/python/mastery.json', 'topics/python/progress.json', `topics/python/sets/${setId}/questions.json`, `topics/python/sets/${setId}/answers.json`, `topics/python/sets/${setId}/threads/q01.jsonl`, 'topics/python/notes/basics.add.md', 'topics/python/chat/assistant.jsonl'])
    assert.ok(fs.existsSync(path.join(ws, f)), f);
  assert.match(fs.readFileSync(path.join(ws, 'topics/python/notes/basics.add.md'), 'utf8'), /- \[误区\] 2026-11-11 把 1\+1 算成 1/);
});

test('whole-set feedback hides results until finished; wrong-book redo is instant', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 600;
  const s = startServer(ws, [], port);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const b = browser(port);
  await s.rpc('initialize', {});
  await waitUp(port);
  await s.tool('create_topic', { title: 'Math' });
  await s.tool('save_syllabus', { chapters: [{ id: 'basics', title: 'Basics', points: [{ id: 'basics.add', title: 'Add' }] }] });
  const { result: { setId } } = await b.act('createSet', { count: 2, feedback: 'whole' });
  const ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'set.generate');
  await s.tool('add_questions', { setId, questions: [Q(), Q({ stem: '2 + 2 = ?', options: ['3', '4'], answer: 'B', explanation: { summary: '四' } })] });
  let st = (await b.act('answer', { setId, qid: 'q01', response: ['C'] }, setId)).state;
  assert.equal(st.set.answers.q01.hidden, true);
  assert.equal(st.set.answers.q01.correct, undefined);
  assert.equal(st.set.questions[0].answer, undefined);
  await b.act('answer', { setId, qid: 'q02', response: ['B'] }, setId);
  st = (await b.act('finishSet', { setId }, setId)).state;
  assert.equal(st.set.answers.q01.correct, false);
  assert.deepEqual(st.set.questions[0].answer, ['B']);
  assert.equal(st.set.meta.score, 0.5);
  assert.equal(st.wrongbook.length, 1);

  // 错题重练：不经过 Agent，立即可用；连对 2 次移出
  for (let i = 0; i < 2; i++) {
    const redo = await b.act('createSet', { mode: 'wrong' });
    assert.equal(redo.state.set.meta.status, 'ready');
    assert.equal(redo.state.set.questions.length, 1);
    const rid = redo.result.setId;
    st = (await b.act('answer', { setId: rid, qid: 'q01', response: ['B'] }, rid)).state;
    assert.equal(st.set.answers.q01.correct, true);
    st = (await b.act('finishSet', { setId: rid }, rid)).state;
    assert.equal(st.wrongbook.length, i === 0 ? 1 : 0);
  }
});

test('events survive an agent disconnect; a second instance attaches as proxy', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 1200;
  const primary = startServer(ws, ['--http-only'], port);
  t.after(() => { primary.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  await waitUp(port);
  const b = browser(port);
  assert.equal((await b.state()).agent.status, 'offline');
  await b.act('createTopic', { title: 'Go' });           // Agent 不在线：事件排队
  assert.equal((await b.state()).agent.queued, 1);

  const a1 = startServer(ws, [], port);                   // 第一个 Claude 会话：附着到已有服务
  await a1.rpc('initialize', {});
  let ev = await a1.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'topic.create');
  assert.match(a1.stderr(), /attached to the running server/);
  a1.child.stdin.end();                                   // 会话没处理完就退出了
  await new Promise(r => a1.child.on('exit', r));
  let st = await b.state();
  assert.equal(st.agent.status, 'offline');
  assert.equal(st.agent.queued, 1, '没处理完的事件应该回到队列');

  const a2 = startServer(ws, [], port);                   // 新会话接着处理
  t.after(() => a2.child.kill());
  await a2.rpc('initialize', {});
  ev = await a2.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'topic.create');

  // 取消等待（用户在终端按 Esc）不会吞掉事件
  const reqId = a2.nextId();
  const w = a2.tool('wait_for_event', { timeoutSec: 30 });
  await new Promise(r => setTimeout(r, 200));
  a2.notify('notifications/cancelled', { requestId: reqId });
  assert.equal((await w).type, 'cancelled');
  await b.act('chat', { scope: 'assistant', text: 'hi' });
  assert.equal((await b.state()).agent.queued, 1);
  ev = await a2.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.payload.text, 'hi');
});

test('two servers started at the same moment for one folder end up as a single service', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 1800;
  const a = startServer(ws, ['--http-only'], port), b2 = startServer(ws, ['--http-only'], port);
  t.after(() => { a.child.kill(); b2.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  await waitUp(port);
  await new Promise(r => setTimeout(r, 2500));
  const alive = [];
  for (const p of [port, port + 1, port + 2]) { try { const r = await (await fetch(`http://127.0.0.1:${p}/api/ping`)).json(); alive.push(r.pid); } catch { /* 没有服务 */ } }
  assert.equal(alive.length, 1, '同一个文件夹只能有一个服务');
});

test('placement quiz: measure level first, then Claude recommends the topics map and plan', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 2400;
  const s = startServer(ws, [], port);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const b = browser(port);
  await s.rpc('initialize', {});
  await waitUp(port);

  // 新建主题时选择"先做摸底测试"
  const w = s.tool('wait_for_event', { timeoutSec: 10 });
  await new Promise(r => setTimeout(r, 100));
  await b.act('createTopic', { title: 'Python', placement: true });
  let ev = await w;
  assert.equal(ev.type, 'topic.create');
  assert.equal(ev.payload.placement, true);
  assert.match(ev.payload.instructions, /PLACEMENT QUIZ/);
  assert.equal((await b.state()).topic.placement, 'pending');
  await assert.rejects(b.act('createSet', { mode: 'placement' }), /知识点树/);   // 还没有草稿时不能开始

  // Claude 先给一份覆盖全范围的草稿
  const chapters = ['Basics', 'Collections', 'Functions', 'Classes'].map((c, ci) => ({ id: `c${ci}`, title: c, points: Array.from({ length: 6 }, (_, i) => ({ id: `c${ci}.p${i}`, title: `${c} ${i}` })) }));
  await s.tool('save_syllabus', { chapters });

  // 开始摸底测试：均匀抽样、只出客观题、整套做完再看结果
  const created = await b.act('createSet', { mode: 'placement', count: 8 });
  const setId = created.result.setId;
  assert.equal(created.state.set.meta.title, '摸底测试');
  assert.equal(created.state.set.meta.feedback, 'whole');
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'set.generate');
  assert.equal(ev.payload.placement, true);
  assert.deepEqual(ev.payload.types, ['single', 'multiple', 'truefalse']);
  const pts = ev.payload.allocation[0].points.map(p => p.id);
  assert.equal(pts.length, 8);
  assert.equal(pts[0], 'c0.p0'); assert.equal(pts[7], 'c3.p5');            // 从第一个到最后一个
  assert.equal(new Set(pts.map(p => p.split('.')[0])).size, 4);             // 四章都覆盖到
  await s.tool('add_questions', { setId, questions: pts.map((kp, i) => Q({ kpIds: [kp], difficulty: 1 + Math.floor(i / 2), stem: `Q${i}` })) });

  // 作答：前 3 题对，第 4 题错，第 5、6 题"我不会"，其余不答
  let st;
  for (let i = 1; i <= 3; i++) st = (await b.act('answer', { setId, qid: `q0${i}`, response: ['B'] }, setId)).state;
  await b.act('answer', { setId, qid: 'q04', response: ['A'] }, setId);
  await b.act('answer', { setId, qid: 'q05', skip: true }, setId);
  st = (await b.act('answer', { setId, qid: 'q06', skip: true }, setId)).state;
  assert.equal(st.set.answers.q01.hidden, true);                            // 做完之前不揭晓
  assert.equal(st.wrongbook.length, 0);                                     // 摸底答错不进错题本
  assert.equal(st.mastery['c0.p0'].attempts, 1);                            // 但会作为初始掌握度

  st = (await b.act('finishSet', { setId }, setId)).state;
  assert.equal(st.topic.placement, 'done');
  assert.equal(st.set.answers.q05.skipped, true);
  assert.equal(st.wrongbook.length, 0);
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'set.finished');
  assert.equal(ev.payload.placement, true);
  assert.deepEqual(ev.payload.results.map(r => r.result), ['correct', 'correct', 'correct', 'wrong', 'did not know', 'did not know', 'unanswered', 'unanswered']);
  assert.equal(ev.payload.results[0].difficulty, 1);
  assert.match(ev.payload.results[0].points[0], /Basics \/ Basics 0/);
  assert.match(ev.payload.instructions, /save_syllabus[\s\S]*save_plan/);

  // Claude 按结果裁剪知识点树并排计划；学习者照常确认
  await s.tool('save_syllabus', { chapters: chapters.slice(1) });
  await s.tool('save_plan', { mode: 'deadline', days: 5, dailyCount: 10 });
  st = await b.state();
  assert.equal(st.syllabus.status, 'draft');
  assert.equal(st.syllabus.chapters.length, 3);
  assert.equal(st.plan.status, 'draft');

  // 普通练习不能用"我不会"跳过
  await b.act('confirmSyllabus'); await b.act('confirmPlan');
  const normal = await b.act('createSet', { count: 1 });
  while ((ev = await s.tool('wait_for_event', { timeoutSec: 5 })).type !== 'set.generate') { /* 跳过确认事件 */ }
  await s.tool('add_questions', { setId: normal.result.setId, questions: [Q({ kpIds: ['c1.p0'] })] });
  await assert.rejects(b.act('answer', { setId: normal.result.setId, qid: 'q01', skip: true }), /请先选择答案/);
});

test('placement can be skipped', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 3000;
  const s = startServer(ws, ['--http-only'], port);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  await waitUp(port);
  const b = browser(port);
  await b.act('createTopic', { title: 'Go', placement: true });
  assert.equal((await b.state()).topic.placement, 'pending');
  await b.act('skipPlacement');
  assert.equal((await b.state()).topic.placement, undefined);
});

test('set timer: never starts by itself; the user starts it, can restart or reset it; timed-out sets are marked', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 3600;
  const s = startServer(ws, [], port);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const b = browser(port);
  await s.rpc('initialize', {});
  await waitUp(port);
  await s.tool('create_topic', { title: 'Math' });
  await s.tool('save_syllabus', { chapters: [{ id: 'basics', title: 'Basics', points: [{ id: 'basics.add', title: 'Add' }] }] });

  const a = await b.act('createSet', { count: 2, limit: 10 });   // an old-style limit is ignored
  const id = a.result.setId;
  assert.equal(a.state.set.meta.limitSec, 0);
  assert.equal(a.state.set.meta.timerStartedAt, undefined);
  await s.tool('wait_for_event', { timeoutSec: 5 });
  await s.tool('add_questions', { setId: id, questions: [Q(), Q({ stem: '2 + 2 = ?' })] });

  let st = (await b.act('setTimer', { setId: id, minutes: 10 }, id)).state;
  assert.equal(st.set.meta.limitSec, 600);
  assert.ok(st.set.meta.timerStartedAt);
  st = (await b.act('setTimer', { setId: id, minutes: 0 }, id)).state;   // reset
  assert.equal(st.set.meta.limitSec, 0);
  assert.equal(st.set.meta.timerStartedAt, undefined);
  st = (await b.act('setTimer', { setId: id, minutes: 5 }, id)).state;   // start again
  assert.equal(st.set.meta.limitSec, 300);

  await b.act('answer', { setId: id, qid: 'q01', response: ['A'] }, id);
  st = (await b.act('finishSet', { setId: id, timedOut: true }, id)).state;
  assert.equal(st.set.meta.timedOut, true);
  assert.equal(st.set.meta.status, 'finished');
  await assert.rejects(b.act('setTimer', { setId: id, minutes: 5 }, id));   // finished sets cannot be timed

  const next = await b.act('createSet', { mode: 'wrong' });   // each set has its own timer
  assert.equal(next.state.set.meta.limitSec, 0);
  st = (await b.act('finishSet', { setId: next.result.setId, timedOut: true }, next.result.setId)).state;
  assert.equal(st.set.meta.timedOut, undefined);
});

test('lessons: opening a point asks the agent to write it; save_lesson validates; reading is tracked', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 3700;
  const s = startServer(ws, [], port);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const b = browser(port);
  const st = async (lesson = '') => (await fetch(`http://127.0.0.1:${port}/api/state?lesson=${lesson}`)).json();
  await s.rpc('initialize', {});
  await waitUp(port);
  await s.tool('create_topic', { title: 'Math', language: 'en', explainLanguage: 'en' });
  await s.tool('save_syllabus', { chapters: [{ id: 'basics', title: 'Basics', points: [{ id: 'basics.add', title: 'Add' }, { id: 'basics.sub', title: 'Subtract' }] }] });
  await s.tool('save_plan', { mode: 'daily', dailyCount: 10, profile: { background: 'Java developer' } });

  assert.deepEqual((await st()).lessons, {});
  await assert.rejects(b.act('requestLesson', { kpId: 'nope' }));
  const r = await b.act('requestLesson', { kpId: 'basics.add' });
  assert.equal(r.result.status, 'generating');
  assert.equal(r.state.lessons['basics.add'].status, 'generating');
  await b.act('requestLesson', { kpId: 'basics.add' });   // asking twice does not queue twice

  const ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'lesson.generate');
  assert.equal(ev.payload.kpId, 'basics.add');
  assert.equal(ev.payload.point.title, 'Add');
  assert.equal(ev.payload.learner.profile.background, 'Java developer');
  assert.match(ev.payload.languages.explanations, /English/);
  assert.match(ev.payload.instructions, /save_lesson/);

  const svg = '<svg viewBox="0 0 680 80"><rect class="box" x="40" y="20" width="120" height="40"/><text class="t" x="100" y="40">2 + 2</text></svg>';
  const lesson = { kpId: 'basics.add', title: 'Adding numbers', minutes: 3, sections: [
    { kind: 'oneliner', text: 'Adding joins two amounts.' },
    { kind: 'concept', blocks: [{ type: 'text', text: 'Put them together.' }, { type: 'diagram', svg, caption: 'Two plus two.' }] },
  ] };
  const bad = await s.tool('save_lesson', { ...lesson, sections: [lesson.sections[0], { kind: 'concept', blocks: [{ type: 'diagram', svg: '<svg viewBox="0 0 9 9"><rect fill="red" width="1" height="1"/></svg>', caption: 'x' }] }] });
  assert.equal(bad.saved, false);
  assert.match(bad.errors.join(' '), /dark mode/);
  assert.equal((await st()).lessons['basics.add'].status, 'generating');

  const ok = await s.tool('save_lesson', lesson);
  assert.equal(ok.saved, true);
  assert.equal(ok.version, 1);
  let state = await st('basics.add');
  assert.equal(state.lessons['basics.add'].status, 'ready');
  assert.equal(state.lessons['basics.add'].read, false);
  assert.equal(state.lesson.title, 'Adding numbers');
  assert.equal(state.lesson.sections[1].blocks[1].kind, 'svg');
  assert.equal((await st()).lesson, null);
  assert.ok(fs.existsSync(path.join(ws, 'topics', 'math', 'lessons', 'basics.add.json')));

  state = (await b.act('markLessonRead', { kpId: 'basics.add' })).state;
  assert.equal(state.lessons['basics.add'].read, true);
  assert.equal((await b.act('requestLesson', { kpId: 'basics.add' })).result.status, 'ready');   // already written: no new event

  // "make it simpler": a revision request queues a new event and a new version marks it unread again
  await s.tool('wait_for_event', { timeoutSec: 1 });
  await b.act('requestLesson', { kpId: 'basics.add', ask: 'simpler please' });
  const ev2 = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev2.payload.revise.ask, 'simpler please');
  assert.equal((await s.tool('get_detail', { ref: 'lesson:basics.add' })).version, 1);
  assert.equal((await s.tool('save_lesson', lesson)).version, 2);
  assert.equal((await st()).lessons['basics.add'].read, false);

  // a widget that fails in the browser is recorded and handed to the agent on the next rewrite
  const widget = { type: 'widget', html: '<div id="a"></div><script>document.getElementById("a").textContent = 1;</script>', caption: 'Click.', fallback: 'One.' };
  const withWidget = { ...lesson, sections: [lesson.sections[0], { kind: 'concept', blocks: [{ type: 'text', text: 'Try it.' }, widget] }] };
  assert.equal((await s.tool('save_lesson', withWidget)).version, 3);
  assert.equal((await st('basics.add')).lesson.sections[1].blocks[1].html, widget.html);
  state = (await b.act('reportWidgetError', { kpId: 'basics.add', message: 'x is not defined' })).state;
  assert.equal(state.lessons['basics.add'].widgetError, 'x is not defined');
  await s.tool('wait_for_event', { timeoutSec: 1 });
  await b.act('requestLesson', { kpId: 'basics.add', ask: 'redo the widget' });
  assert.equal((await s.tool('wait_for_event', { timeoutSec: 5 })).payload.revise.widgetFailedInBrowser, 'x is not defined');
  assert.equal((await s.tool('save_lesson', lesson)).version, 4);
  assert.equal((await st()).lessons['basics.add'].widgetError, undefined);   // a new version clears the old error

  // a lesson the agent never wrote shows as failed
  await b.act('requestLesson', { kpId: 'basics.sub' });
  const ev3 = await s.tool('wait_for_event', { timeoutSec: 5 });
  await s.tool('complete_event', { eventId: ev3.eventId, ok: false, error: 'boom' });
  assert.equal((await st()).lessons['basics.sub'].status, 'failed');
});

test('topic management: rename, reset progress, start over and delete keep the old data in .trash', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 3800;
  const s = startServer(ws, [], port);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const b = browser(port);
  const trash = () => (fs.existsSync(path.join(ws, '.trash')) ? fs.readdirSync(path.join(ws, '.trash')).sort() : []);
  const has = (...p) => fs.existsSync(path.join(ws, 'topics', 'math', ...p));
  await s.rpc('initialize', {});
  await waitUp(port);
  await s.tool('create_topic', { title: 'Math' });
  await s.tool('create_topic', { title: 'Other' });
  await b.act('selectTopic', { id: 'math' });
  await s.tool('save_syllabus', { chapters: [{ id: 'basics', title: 'Basics', points: [{ id: 'basics.add', title: 'Add' }, { id: 'basics.sub', title: 'Subtract' }] }] });
  await b.act('confirmSyllabus');
  await s.tool('save_plan', { mode: 'daily', dailyCount: 10, startDate: '2020-01-01', profile: { level: 'new' } });
  await b.act('confirmPlan');
  const svg = '<svg viewBox="0 0 680 80"><rect class="box" x="40" y="20" width="120" height="40"/></svg>';
  await s.tool('save_lesson', { kpId: 'basics.add', title: 'Adding', sections: [{ kind: 'oneliner', text: 'x' }, { kind: 'concept', blocks: [{ type: 'diagram', svg, caption: 'c' }] }] });
  await b.act('markLessonRead', { kpId: 'basics.add' });
  await s.tool('append_note', { kpId: 'basics.add', text: 'careful' });
  while ((await s.tool('wait_for_event', { timeoutSec: 1 })).type !== 'idle');
  const set = await b.act('createSet', { count: 2 });
  await s.tool('wait_for_event', { timeoutSec: 5 });
  await s.tool('add_questions', { setId: set.result.setId, questions: [Q(), Q({ stem: '2 + 2 = ?' })] });
  await b.act('answer', { setId: set.result.setId, qid: 'q01', response: ['B'] }, set.result.setId);
  await b.act('chat', { text: 'hello' });   // leaves a pending event for this topic

  // rename
  await assert.rejects(b.act('renameTopic', { title: '  ' }));
  let st = (await b.act('renameTopic', { title: 'Maths' })).state;
  assert.equal(st.topic.title, 'Maths');
  assert.equal(st.topic.id, 'math');

  // reset progress
  let r = await b.act('resetTopic', { mode: 'progress' });
  st = r.state;
  assert.match(r.result.trash, /^\.trash\/math-.*-reset$/);
  assert.ok(fs.existsSync(path.join(ws, r.result.trash, 'sets', set.result.setId, 'answers.json')));   // the backup has the old answers
  assert.deepEqual(st.sets, []);
  assert.deepEqual(st.mastery, {});
  assert.deepEqual(st.wrongbook, []);
  assert.deepEqual(st.notes, {});
  assert.equal(st.pending.length, 0);
  assert.equal(st.syllabus.status, 'confirmed');
  assert.equal(st.plan.status, 'confirmed');
  assert.equal(st.plan.startDate, st.today);                 // rescheduled from today
  assert.equal(st.plan.profile.level, 'new');
  assert.equal(st.lessons['basics.add'].status, 'ready');    // lessons stay
  assert.equal(st.lessons['basics.add'].read, false);        // but count as unread again
  assert.equal(st.assistant.length > 0, true);

  // start over, with a placement quiz
  r = await b.act('resetTopic', { mode: 'all', placement: true });
  st = r.state;
  assert.match(r.result.trash, /-start-over$/);
  assert.equal(st.syllabus, null);
  assert.equal(st.plan, null);
  assert.deepEqual(st.lessons, {});
  assert.deepEqual(st.assistant, []);
  assert.equal(st.topic.title, 'Maths');
  assert.equal(st.topic.placement, 'pending');
  assert.ok(!has('lessons') && !has('sets') && has('topic.json'));
  const ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'topic.create');
  assert.equal(ev.payload.placement, true);

  // delete: moved to the trash, another topic becomes current
  r = await b.act('deleteTopic', {});
  st = r.state;
  assert.match(r.result.trash, /-deleted$/);
  assert.ok(!fs.existsSync(path.join(ws, 'topics', 'math')));
  assert.ok(fs.existsSync(path.join(ws, r.result.trash, 'topic.json')));
  assert.deepEqual(st.workspace.topics.map(x => x.id), ['other']);
  assert.equal(st.workspace.current, 'other');
  assert.equal(trash().length, 3);

  // deleting the last topic leaves an empty workspace
  st = (await b.act('deleteTopic', {})).state;
  assert.equal(st.topic, null);
  assert.deepEqual(st.workspace.topics, []);
});

test('pace: self-paced topics have a path without dates; switching adds or removes dates and keeps progress', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 3900;
  const s = startServer(ws, [], port);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const b = browser(port);
  await s.rpc('initialize', {});
  await waitUp(port);

  // the learner picks self-paced when creating the topic; the agent is told not to ask about time
  await b.act('createTopic', { title: 'Math', pace: 'self' });
  const ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'topic.create');
  assert.equal(ev.payload.pace.mode, 'self');
  assert.match(ev.payload.pace.rule, /SELF-PACED/);
  let st = await b.state();
  assert.equal(st.topic.pace, 'self');
  assert.equal(st.stats.pace, 'self');

  await s.tool('save_syllabus', { chapters: [
    { id: 'a', title: 'A', points: [{ id: 'a.1', title: 'one' }, { id: 'a.2', title: 'two' }, { id: 'a.3', title: 'three' }] },
    { id: 'b', title: 'B', points: [{ id: 'b.1', title: 'four' }, { id: 'b.2', title: 'five' }] },
  ] });
  await b.act('confirmSyllabus');
  // even if the agent forgets `pace` and passes schedule-style arguments, the learner's choice wins
  const saved = await s.tool('save_plan', { mode: 'daily', dailyCount: 20, profile: { level: 'new' } });
  assert.equal(saved.pace, 'self');
  st = (await b.act('confirmPlan')).state;
  assert.equal(st.plan.mode, 'self');
  assert.equal(st.plan.schedule, undefined);
  assert.equal(st.plan.startDate, undefined);
  assert.deepEqual(st.plan.steps.map(x => x.newPoints), [['a.1', 'a.2'], ['a.3'], ['b.1', 'b.2']]);   // stops do not cross topic groups
  assert.equal(st.stats.todayTarget, null);
  assert.equal(st.stats.planDay, null);
  assert.equal(st.stats.learned, 0);
  assert.deepEqual(st.stats.newToday, ['a.1', 'a.2']);          // the next two unlearned topics on the path
  while ((await s.tool('wait_for_event', { timeoutSec: 1 })).type !== 'idle');

  // session size
  st = (await b.act('setPerSession', { n: 1 })).state;
  assert.deepEqual(st.stats.newToday, ['a.1']);
  st = (await b.act('setPerSession', { n: 3 })).state;
  assert.deepEqual(st.stats.newToday, ['a.1', 'a.2', 'a.3']);
  await b.act('setPerSession', { n: 2 });

  // learn the first stop: "up next" moves along the path
  const set = await b.act('createSet', { count: 2 });
  const gen = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(gen.payload.pace.mode, 'self');
  assert.deepEqual(gen.payload.allocation.find(g => g.kind === 'new').points.map(p => p.id), ['a.1', 'a.2']);
  await s.tool('add_questions', { setId: set.result.setId, questions: [Q({ kpIds: ['a.1'] }), Q({ kpIds: ['a.2'], stem: '2 + 2 = ?' })] });
  await b.act('answer', { setId: set.result.setId, qid: 'q01', response: ['A'] }, set.result.setId);
  await b.act('answer', { setId: set.result.setId, qid: 'q02', response: ['A'] }, set.result.setId);
  st = (await b.act('finishSet', { setId: set.result.setId }, set.result.setId)).state;
  assert.equal(st.stats.learned, 2);
  assert.deepEqual(st.stats.newToday, ['a.3', 'b.1']);

  // the agent can reorder the path
  await s.tool('save_plan', { pace: 'self', schedule: [{ newPoints: ['b.2'] }, { newPoints: ['a.3'] }] });
  st = await b.state();
  assert.deepEqual(st.plan.steps.map(x => x.newPoints), [['b.2'], ['a.3'], ['a.1', 'a.2'], ['b.1']]);   // anything left out is appended
  assert.equal(st.plan.status, 'confirmed');
  assert.deepEqual(st.stats.newToday, ['b.2', 'a.3']);

  // switch to scheduled: only the unlearned topics are laid out from today; progress is kept
  st = (await b.act('setPace', { pace: 'scheduled', days: 3 })).state;
  assert.equal(st.stats.pace, 'scheduled');
  assert.equal(st.plan.mode, 'deadline');
  assert.equal(st.plan.startDate, st.today);
  assert.equal(st.plan.schedule.length, 3);
  assert.deepEqual(st.plan.schedule.flatMap(d => d.newPoints).sort(), ['a.3', 'b.1', 'b.2']);
  assert.equal(st.plan.status, 'confirmed');
  assert.equal(st.plan.profile.level, 'new');
  assert.equal(st.stats.learned, 2);
  assert.equal(st.stats.planDay, 1);
  assert.equal(typeof st.stats.todayTarget, 'number');
  assert.equal(st.topic.pace, 'scheduled');
  await assert.rejects(b.act('setPerSession', { n: 2 }));

  // and back: the dates go, the order stays, nothing is lost
  const order = st.plan.schedule.flatMap(d => d.newPoints);
  st = (await b.act('setPace', { pace: 'self' })).state;
  assert.equal(st.plan.mode, 'self');
  assert.equal(st.plan.schedule, undefined);
  assert.deepEqual(st.plan.steps.flatMap(x => x.newPoints).slice(0, 3), order);
  assert.deepEqual(st.plan.steps.flatMap(x => x.newPoints).sort(), ['a.1', 'a.2', 'a.3', 'b.1', 'b.2']);
  assert.equal(st.stats.learned, 2);
  assert.equal(st.sets.length, 1);

  // a topic created by the agent without a pace still follows the arguments it passes (old behaviour)
  await s.tool('create_topic', { title: 'Legacy' });
  await s.tool('save_syllabus', { chapters: [{ id: 'c', title: 'C', points: [{ id: 'c.1', title: 'x' }] }] });
  assert.equal((await s.tool('save_plan', { mode: 'daily', dailyCount: 10 })).pace, undefined);
  assert.equal((await b.state()).stats.pace, 'scheduled');
});

test('archive a topic, delete a set, and edit the topic map in the page', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 4000;
  const s = startServer(ws, [], port);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const b = browser(port);
  await s.rpc('initialize', {});
  await waitUp(port);
  await s.tool('create_topic', { title: 'Math', pace: 'self' });
  await s.tool('create_topic', { title: 'Other' });
  await b.act('selectTopic', { id: 'math' });
  await s.tool('save_syllabus', { chapters: [
    { id: 'a', title: 'A', points: [{ id: 'a.1', title: 'one' }, { id: 'a.2', title: 'two' }] },
    { id: 'b', title: 'B', points: [{ id: 'b.1', title: 'three' }] },
  ] });
  await b.act('confirmSyllabus');
  await s.tool('save_plan', { pace: 'self', profile: {} });
  let st = (await b.act('confirmPlan')).state;
  assert.deepEqual(st.plan.steps.map(x => x.newPoints), [['a.1', 'a.2'], ['b.1']]);
  while ((await s.tool('wait_for_event', { timeoutSec: 1 })).type !== 'idle');

  // ---- edit the map: add, rename, move, remove; the path follows ----
  let r = await b.act('editSyllabus', { op: 'addPoint', chapterId: 'a', title: 'New thing' });
  assert.equal(r.result.id, 'a.new-thing');
  st = r.state;
  assert.deepEqual(st.syllabus.chapters[0].points.map(p => p.id), ['a.1', 'a.2', 'a.new-thing']);
  assert.deepEqual(st.plan.steps.map(x => x.newPoints), [['a.1', 'a.2', 'a.new-thing'], ['b.1']]);   // placed after its chapter's previous topic
  st = (await b.act('editSyllabus', { op: 'addPoint', chapterId: 'a', title: 'Fourth' })).state;
  assert.deepEqual(st.plan.steps.map(x => x.newPoints), [['a.1', 'a.2', 'a.new-thing'], ['a.fourth'], ['b.1']]);   // a full stop spills into a new one
  assert.deepEqual(st.plan.steps.map(x => x.step), [1, 2, 3]);
  r = await b.act('editSyllabus', { op: 'addChapter', title: 'Extra', pointTitle: 'Bonus' });
  st = r.state;
  assert.equal(st.syllabus.chapters[2].id, 'extra');
  assert.deepEqual(st.plan.steps.at(-1).newPoints, ['extra.bonus']);
  st = (await b.act('editSyllabus', { op: 'renamePoint', pointId: 'a.1', title: '  First  ' })).state;
  assert.equal(st.syllabus.chapters[0].points[0].title, 'First');
  assert.equal(st.syllabus.chapters[0].points[0].id, 'a.1');                // ids never change
  st = (await b.act('editSyllabus', { op: 'renameChapter', chapterId: 'a', title: 'Alpha' })).state;
  assert.equal(st.syllabus.chapters[0].title, 'Alpha');
  st = (await b.act('editSyllabus', { op: 'movePoint', pointId: 'a.2', dir: -1 })).state;
  assert.deepEqual(st.syllabus.chapters[0].points.map(p => p.id).slice(0, 2), ['a.2', 'a.1']);
  st = (await b.act('editSyllabus', { op: 'moveChapter', chapterId: 'extra', dir: -1 })).state;
  assert.deepEqual(st.syllabus.chapters.map(c => c.id), ['a', 'extra', 'b']);
  st = (await b.act('editSyllabus', { op: 'removePoint', pointId: 'a.fourth' })).state;
  assert.deepEqual(st.plan.steps.map(x => x.newPoints), [['a.1', 'a.2', 'a.new-thing'], ['b.1'], ['extra.bonus']]);
  st = (await b.act('editSyllabus', { op: 'removeChapter', chapterId: 'extra' })).state;
  assert.deepEqual(st.syllabus.chapters.map(c => c.id), ['a', 'b']);
  assert.deepEqual(st.plan.steps.map(x => x.newPoints), [['a.1', 'a.2', 'a.new-thing'], ['b.1']]);
  st = (await b.act('editSyllabus', { op: 'removePoint', pointId: 'b.1' })).state;   // the last topic of a chapter takes the chapter with it
  assert.deepEqual(st.syllabus.chapters.map(c => c.id), ['a']);
  assert.equal(st.syllabus.status, 'confirmed');
  assert.equal(st.plan.status, 'confirmed');
  await assert.rejects(b.act('editSyllabus', { op: 'renamePoint', pointId: 'a.1', title: ' ' }));
  await assert.rejects(b.act('editSyllabus', { op: 'removeChapter', chapterId: 'a' }));
  await assert.rejects(b.act('editSyllabus', { op: 'renamePoint', pointId: 'nope', title: 'x' }));
  assert.equal((await b.state()).pending.length, 0);                        // editing needs no agent

  // a scheduled plan: a new topic lands on a day that has not passed
  await b.act('setPace', { pace: 'scheduled', days: 3 });
  st = (await b.act('editSyllabus', { op: 'addPoint', chapterId: 'a', title: 'Late' })).state;
  const day = st.plan.schedule.find(d => d.newPoints.includes('a.late'));
  assert.ok(day && day.date >= st.today);
  await b.act('setPace', { pace: 'self' });

  // ---- delete a set: moved to .trash, its pending work is dropped, progress stays ----
  const set = await b.act('createSet', { count: 2 });
  const sid = set.result.setId;
  await s.tool('wait_for_event', { timeoutSec: 5 });
  await s.tool('add_questions', { setId: sid, questions: [Q({ kpIds: ['a.1'] }), Q({ kpIds: ['a.2'], stem: '2 + 2 = ?' })] });
  await b.act('answer', { setId: sid, qid: 'q01', response: ['A'] }, sid);
  await b.act('chat', { scope: 'question', setId: sid, qid: 'q01', text: 'why?' }, sid);
  const before = await b.state();
  assert.equal(before.sets.length, 1);
  r = await b.act('deleteSet', { setId: sid });
  st = r.state;
  assert.match(r.result.trash, /^\.trash\/math-.*-set-/);
  assert.ok(fs.existsSync(path.join(ws, r.result.trash, 'answers.json')));
  assert.ok(!fs.existsSync(path.join(ws, 'topics', 'math', 'sets', sid)));
  assert.deepEqual(st.sets, []);
  assert.equal(st.activeSetId, null);
  assert.equal(st.set, null);
  assert.equal(st.pending.length, 0);                                     // the set's unfinished requests are dropped
  assert.equal(st.stats.totalAnswered, before.stats.totalAnswered);        // what was practised still counts
  assert.deepEqual(st.mastery, before.mastery);
  await assert.rejects(b.act('deleteSet', { setId: sid }));
  await b.act('createSet', { count: 2 });                                   // a new set can start right away
  while ((await s.tool('wait_for_event', { timeoutSec: 1 })).type !== 'idle');

  // ---- archive: hidden from the list, data untouched, restorable ----
  st = (await b.act('archiveTopic', {})).state;
  assert.equal(st.workspace.current, 'other');
  assert.deepEqual(st.workspace.topics.map(x => [x.id, !!x.archived]), [['math', true], ['other', false]]);
  assert.ok(fs.existsSync(path.join(ws, 'topics', 'math', 'syllabus.json')));
  await assert.rejects(b.act('selectTopic', { id: 'math' }));
  st = (await b.act('archiveTopic', {})).state;                             // archiving the last active topic leaves the welcome page
  assert.equal(st.topic, null);
  assert.equal(st.workspace.topics.filter(x => x.archived).length, 2);
  st = (await b.act('archiveTopic', { id: 'math', archived: false })).state;
  assert.equal(st.workspace.current, 'math');
  assert.equal(st.topic.archived, undefined);
  assert.deepEqual(st.syllabus.chapters.map(c => c.id), ['a']);
});

test('page and button names reach the agent in the UI language', async t => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-e2e-'));
  const port = PORT + 4100;
  const s = startServer(ws, [], port);
  t.after(() => { s.child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const b = browser(port);
  await s.rpc('initialize', {});
  await waitUp(port);
  const CJK = /[㐀-鿿]/;

  // English UI, self-paced: no Chinese page names anywhere in what the agent is told
  await b.act('setUiLanguage', { language: 'en' });
  await b.act('createTopic', { title: 'Bazel', language: 'en', explainLanguage: 'en', pace: 'self', placement: true });
  let ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.payload.ui.language, 'English');
  assert.equal(ev.payload.ui.pages.topicsMap, 'Topics map');
  assert.equal(ev.payload.ui.pages.plan, 'Path');                 // self-paced: the plan page is called Path
  assert.equal(ev.payload.ui.buttons.confirmPlan, 'Confirm path');
  assert.match(ev.payload.instructions, /"Today" page \(button "Start the placement quiz"\)/);
  assert.doesNotMatch(ev.payload.instructions, CJK);
  let r = await s.tool('save_syllabus', { chapters: [{ id: 'a', title: 'A', points: [{ id: 'a.1', title: 'one' }] }] });
  assert.match(r.next, /"Topics map" page/);
  assert.doesNotMatch(r.next, CJK);
  await b.act('skipPlacement');
  await b.act('confirmSyllabus');
  ev = await s.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'syllabus.confirm');
  assert.match(ev.payload.instructions, /"Path" page/);
  assert.doesNotMatch(ev.payload.instructions, CJK);
  r = await s.tool('save_plan', { pace: 'self', profile: {} });
  assert.match(r.next, /"Path" page/);
  assert.doesNotMatch(r.next, CJK);
  assert.equal((await s.tool('get_context', {})).ui.pages.today, 'Today');

  // Chinese UI: the Chinese names
  await b.act('setUiLanguage', { language: 'zh' });
  await b.act('chat', { text: 'hi' });
  while ((ev = await s.tool('wait_for_event', { timeoutSec: 5 })).type !== 'chat.message');
  assert.equal(ev.payload.ui.pages.topicsMap, '知识点');
  assert.equal(ev.payload.ui.pages.plan, '路径');
});
