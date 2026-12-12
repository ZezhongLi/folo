// 界面语言不混用：英文界面下，把一个全英文内容的主题从头走到尾，
// 每一步都把所有画面（每个页面、弹窗、弹出层）渲染出来，检查没有任何中文留下。
// 页面上新加了中文界面文字却没加英文翻译，这里会失败并把那句话列出来。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPage, leftovers, CJK } from './fixtures/page-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, '..', 'server', 'index.js');
const PORT = 48700 + Math.floor(Math.random() * 200);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function boot(t, n, today) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-lang-'));
  const port = PORT + n;
  const child = spawn(process.execPath, [SERVER, '--workspace', ws, '--port', String(port), '--http-only'], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, HOME: ws, FOLO_TODAY: today, FOLO_VOICE: 'off' } });
  t.after(() => { child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) { try { if ((await fetch(`${base}/api/ping`)).ok) break; } catch { /* retry */ } if (i > 50) throw new Error('server did not start'); await sleep(100); }
  const post = async (p, body) => (await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  return {
    async act(action, args = {}, set = '', lesson = '') { const j = await post('/api/action', { action, args, set, lesson }); if (!j.ok) throw new Error(`${action}: ${j.error}`); return j; },
    async tryAct(action, args = {}) { return post('/api/action', { action, args }); },
    async state(set = '', lesson = '') { return (await fetch(`${base}/api/state?set=${set}&lesson=${lesson}`)).json(); },
    async tool(tool, args = {}) { const j = await post('/agent/call', { tool, args, agentId: 'mcp-test' }); if (!j.ok) throw new Error(`${tool}: ${j.error}`); return j.result; },
    release: () => post('/agent/release', { agentId: 'mcp-test' }),
  };
}

// 语言名称本来就用各自的文字写（中文、日本語），界面语言按钮上的「中」也是
const ALLOWED = new Set(['中文', '日本語', '中', 'English / 中文']);
const allow = s => ALLOWED.has(s);
const note = (found, s, where) => { if (!found.has(s)) found.set(s, where); };

/** 把一个状态快照在页面里能出现的画面都渲染一遍，返回还留着中文的文字。 */
function sweep(page, state, label, found) {
  page.run(`__state = ${JSON.stringify(state)}; U.modal = null; U.pop = null; U.setId = __state.set ? __state.set.meta.id : null; applyState(__state);`);
  const shot = (what, setup) => {
    let html;
    try { page.run(`U.modal = null; U.pop = null; U.flagOpen = null; U.kpEdit = false; U.showArch = false; U.connected = true; U.showSetup = false; U.reviewing = false; ${setup}; render(); `); html = page.run('__html'); }
    catch (e) { throw new Error(`${label} / ${what}: ${e.stack}`); }
    for (const s of leftovers(html, t => page.run(`trString(${JSON.stringify(t)})`), allow)) note(found, s, `${label} / ${what}`);
  };
  if (!state.topic) { shot('welcome', ''); shot('welcome+agent', "U.pop = 'agent'"); shot('welcome+me', "U.pop = 'me'"); return; }
  shot('today+me', "U.view = 'today'; U.pop = 'me'");
  const points = (state.syllabus?.chapters || []).flatMap(c => c.points.map(p => p.id));
  const days = (state.plan?.schedule || []).map(d => d.day);
  for (const v of ['today', 'wrong', 'kps', 'plan', 'learn', 'stats']) shot(v, `U.view = '${v}'; U.lessonId = null; U.kpOpen = null`);
  shot('disconnected', "U.view = 'today'; U.connected = false");
  for (const p of ['agent', 'topic']) shot('pop ' + p, `U.view = 'today'; U.pop = '${p}'; U.showArch = true`);
  for (const r of [14, 90]) shot('stats ' + r, `U.view = 'stats'; U.statRange = ${r}`);
  for (const f of ['all', ...points.slice(0, 2)]) shot('wrong ' + f, `U.view = 'wrong'; U.wrongFilter = '${f}'`);
  page.run("U.wrongFilter = 'all'");
  for (const id of points.slice(0, 6)) {
    shot('kp ' + id, `U.view = 'kps'; U.kpOpen = ${JSON.stringify(id)}`);
    shot('path stop ' + id, `U.view = 'plan'; U.pathSel = ${JSON.stringify(id)}`);
  }
  shot('kps edit', "U.view = 'kps'; U.kpEdit = true");
  for (const d of days.slice(0, 6)) shot('plan day ' + d, `U.view = 'plan'; U.planSel = ${d}`);
  if (state.lesson) {
    const kp = JSON.stringify(state.lesson.kpId);
    shot('lesson', `U.view = 'learn'; U.lessonId = ${kp}`);
    shot('lesson later steps', `U.view = 'learn'; U.lessonId = ${kp}; U.lstep = { [${kp}]: 9 }; U.lshow = { [${kp}]: true }; U.lcheck = { [${kp}]: { 0: 0, 1: 1 } }`);
    shot('lesson widget error', `U.view = 'learn'; U.lessonId = ${kp}; U.werr = { [${kp}]: 'x is not defined' }`);
    // 视频讲解的每一种卡片（本机有没有装 Manim 都要看一遍）
    const video = (what, info, v) => shot('lesson video ' + what, `U.view = 'learn'; U.lessonId = ${kp}; D.video = ${JSON.stringify(info)}; D.videos = ${v ? `{ [${kp}]: ${JSON.stringify(v)} }` : '{}'}`);
    const on = { available: true, tex: false, sandbox: true }, made = { has: true, version: 2, title: 'Packages', duration: 88, lessonVersion: 1, chapters: [{ title: 'Why packages', start: 0 }, { title: 'Importing', start: 31 }] };
    video('not installed', { ...on, available: false });
    video('offer', on);
    for (const [stage, attempts] of [['script', 0], ['render', 1], ['render', 2], ['check', 1]]) video(`${stage} ${attempts}`, on, { status: 'generating', stage, chapter: 2, total: 5, attempts });
    video('failed', on, { status: 'failed', error: '渲染了 4 次都没有成功：NameError: name is not defined' });
    video('failed, no Manim', on, { status: 'failed', error: '本机没有装 Manim，不能生成视频。' });
    video('failed, no sandbox', on, { status: 'failed', error: '这台电脑上没有沙盒，后台运行时不能渲染视频。在终端里运行 /learn 后再试。' });
    video('failed, nothing made', on, { status: 'failed', error: 'Agent 没有做出视频' });
    video('ready', on, { status: 'ready', ...made });
    video('ready, last try failed', on, { status: 'failed', error: '已取消', ...made });
    const ver = page.run('D.lesson.version');
    page.run('D.lesson.version = 9');   // 讲义比视频新：卡片上多一个「讲义已更新」
    video('ready, lesson changed', on, { status: 'ready', ...made });
    page.run(`D.lesson.version = ${ver}`);
    page.run('U.werr = {}; U.lstep = {}; U.lshow = {}; U.lcheck = {}; D.videos = {}');
  }
  for (const id of points.slice(0, 3)) shot('lesson page ' + id, `U.view = 'learn'; U.lessonId = ${JSON.stringify(id)}`);
  shot('setup', "U.view = 'practice'; U.showSetup = true");
  for (const [k, v] of [['mode', 'weak'], ['mode', 'review'], ['mode', 'new'], ['scope', 'all'], ['scope', 'learned'], ['scope', 'pick'], ['feedback', 'whole'], ['difficulty', '3']]) {
    shot(`setup ${k}=${v}`, `U.view = 'practice'; U.showSetup = true; U.cfg.${k} = '${v}'`);
  }
  page.run("U.cfg.mode = 'mixed'; U.cfg.scope = 'plan'; U.cfg.feedback = 'each'; U.cfg.difficulty = 'auto'");
  if (state.set) {
    const sid = JSON.stringify(state.set.meta.id);
    for (let i = 0; i < Math.max(1, state.set.questions.length); i++) {
      shot('question ' + i, `U.view = 'practice'; U.idx[${sid}] = ${i}; U.reviewing = true`);
      shot('question flag ' + i, `U.view = 'practice'; U.idx[${sid}] = ${i}; U.reviewing = true; U.flagOpen = __state.set.questions[${i}] && __state.set.questions[${i}].id`);
    }
    shot('set', `U.view = 'practice'; U.idx[${sid}] = 0`);
    shot('set timer pop', `U.view = 'practice'; U.idx[${sid}] = 0; U.reviewing = true; U.pop = 'timer'`);
  }
  // 弹窗
  const modals = {
    help: "U.modal = { type: 'help' }",
    newtopic: "U.nt = { title: '', goal: '', lang: '', explain: '', placement: true }; U.modal = { type: 'newtopic' }",
    settings: "U.ts = { title: D.topic.title, lang: 'en', explain: 'en' }; U.modal = { type: 'topicsettings' }",
    pace: "U.pd = { kind: 'daily', dailyCount: 20, days: 14 }; U.modal = { type: 'pace' }",
    pace2: "U.pd = { kind: 'deadline', dailyCount: 20, days: 14 }; U.modal = { type: 'pace' }",
  };
  for (const k of ['progress', 'all', 'delete']) modals['danger ' + k] = `U.td = { typed: '', placement: false }; U.modal = { type: 'topicdanger', kind: '${k}' }`;
  for (const [k, code] of Object.entries(modals)) shot('modal ' + k, `U.view = 'today'; ${code}`);
}

/** 页面里用代码打开的弹窗（确认框、编辑知识点）：真的去点那个动作，再渲染。 */
function clicks(page, state, label, found) {
  page.run(`__state = ${JSON.stringify(state)}; U.modal = null; U.pop = null; applyState(__state);`);
  const go = (what, code) => {
    let html;
    try { page.run(`U.modal = null; ${code}; render();`); html = page.run('__html'); } catch (e) { throw new Error(`${label} / ${what}: ${e.stack}`); }
    for (const s of leftovers(html, t => page.run(`trString(${JSON.stringify(t)})`), allow)) note(found, s, `${label} / ${what}`);
    const pre = page.run("JSON.stringify([document.__draft || '', ...Object.values(U.drafts || {})])");
    if (CJK.test(pre)) note(found, pre, `${label} / ${what} (text put in the chat box)`);
    page.run('U.drafts = {}');
  };
  const chapters = state.syllabus?.chapters || [];
  const c = chapters[0], p = c?.points[0];
  if (p) {
    go('rename point', `A.sylrename('p:${p.id}')`);
    go('rename chapter', `A.sylrename('c:${c.id}')`);
    go('add point', `A.syladd('${c.id}')`);
    go('add chapter', 'A.syladdch()');
    go('delete point', `A.syldel('p:${p.id}')`);
    go('delete chapter', `A.syldel('c:${c.id}')`);
  }
  for (const h of (state.sets || []).slice(0, 2)) go('delete set', `A.delset('${h.id}')`);
  if (state.set && state.set.meta.status !== 'finished') go('finish with unanswered', `U.view = 'practice'; U.setId = '${state.set.meta.id}'; finish(true)`);
  // 所有「把一句话放进输入框」的按钮：data-v 里不该有中文
}

test('english UI: no Chinese is left on any screen of an all-English topic', async t => {
  const b = await boot(t, 0, '2026-11-11');
  const page = loadPage('en');
  const found = new Map();
  const snap = async (label, set = '', lesson = '') => { const s = await b.state(set, lesson); sweep(page, s, label, found); clicks(page, s, label, found); return s; };

  await snap('empty');
  await b.act('setUiLanguage', { language: 'en' });
  await b.act('createTopic', { title: 'Bazel', goal: 'Build a monorepo', language: 'en', explainLanguage: 'en', pace: 'self', placement: true });
  await snap('new topic, Claude offline');

  // Claude 上线，处理新主题：摸底测试
  let ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  assert.equal(ev.type, 'topic.create');
  await b.tool('report_progress', { eventId: ev.eventId, text: 'Drafting the topics map' });
  await snap('Claude working');
  await b.tool('post_message', { scope: 'assistant', text: 'What is your goal?' });
  const chapters = [
    { id: 'core', title: 'Core concepts', points: [{ id: 'core.labels', title: 'Labels' }, { id: 'core.pkg', title: 'Workspace, packages and BUILD files' }, { id: 'core.targets', title: 'Targets' }] },
    { id: 'rules', title: 'Rules', points: [{ id: 'rules.cc', title: 'C++ rules' }, { id: 'rules.test', title: 'Tests' }] },
    { id: 'adv', title: 'Advanced', points: [{ id: 'adv.cache', title: 'Remote caching' }, { id: 'adv.query', title: 'Query' }] },
  ];
  await b.tool('save_syllabus', { chapters });
  await b.tool('complete_event', { eventId: ev.eventId });
  await snap('placement offered');
  const pl = await b.act('createSet', { mode: 'placement', count: 4 });
  const pid = pl.result.setId;
  await snap('placement generating', pid);
  ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  const Q = (kp, over = {}) => ({ type: 'single', stem: 'Which label is valid?', options: ['//a:b', 'a/b', '@x'], answer: 'A', kpIds: [kp], difficulty: 2, explanation: { summary: 'Labels start with //.', options: { A: 'Right.', B: 'No slashes.', C: 'Incomplete.' } }, ...over });
  await b.tool('add_questions', { setId: pid, questions: [Q('core.labels'), Q('core.pkg'), Q('rules.cc'), Q('adv.cache')] });
  await b.tool('complete_event', { eventId: ev.eventId });
  await snap('placement ready', pid);
  await b.act('answer', { setId: pid, qid: 'q01', response: ['A'] }, pid);
  await b.act('answer', { setId: pid, qid: 'q02', response: ['B'] }, pid);
  await b.act('answer', { setId: pid, qid: 'q03', skip: true }, pid);
  await snap('placement half done', pid);
  await b.act('answer', { setId: pid, qid: 'q04', skip: true }, pid);
  await b.act('finishSet', { setId: pid }, pid);
  await snap('placement finished', pid);
  ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  await b.tool('save_syllabus', { chapters });
  await b.tool('save_plan', { mode: 'self', perSession: 2, profile: { background: 'C++ developer' } });
  await b.tool('complete_event', { eventId: ev.eventId });
  await snap('drafts to confirm');
  await b.act('confirmSyllabus');
  await snap('map confirmed, path draft');
  await b.act('confirmPlan');
  for (let i = 0; i < 3; i++) { const e = await b.tool('wait_for_event', { timeoutSec: 1 }); if (e.eventId) await b.tool('complete_event', { eventId: e.eventId }); else break; }
  await snap('self-paced, ready');

  // 讲义
  await b.act('requestLesson', { kpId: 'core.pkg' });
  await snap('lesson generating', '', 'core.pkg');
  ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  const svg = '<svg viewBox="0 0 680 80"><rect class="box" x="40" y="20" width="120" height="40"/><text class="t" x="100" y="40">pkg</text></svg>';
  const saved = await b.tool('save_lesson', { kpId: 'core.pkg', title: 'Packages', minutes: 3, sections: [
    { kind: 'oneliner', text: 'A package is a directory with a BUILD file.', why: 'Everything is addressed by package.' },
    { kind: 'concept', blocks: [{ type: 'text', text: 'Put them together.' }, { type: 'diagram', svg, caption: 'One package.' }, { type: 'code', code: 'cc_library(name = "a")', lang: 'python', caption: 'A rule.' }, { type: 'callout', tone: 'warn', text: 'Careful.' }, { type: 'widget', html: '<div id="a"></div><script>document.getElementById("a").textContent = 1;</script>', caption: 'Click.', fallback: 'One.' }] },
    { kind: 'walkthrough', code: 'a = 1\nprint(a)', lang: 'python', output: '1', predict: true, steps: [{ lines: [1], text: 'Assign.' }, { lines: [2], text: 'Print.' }] },
    { kind: 'foryou', blocks: [{ type: 'text', text: 'Like CMake targets.' }, { type: 'table', head: ['A', 'B'], rows: [['1', '2']] }, { type: 'diagram', compare: { left: { title: 'Make', points: ['files'] }, right: { title: 'Bazel', points: ['targets'] } }, caption: 'Compared.' }] },
    { kind: 'pitfalls', items: [{ think: 'Folders are packages.', actually: 'Only with a BUILD file.', yours: true }] },
    { kind: 'cheatsheet', rows: [['//a:b', 'target b in package a']] },
    { kind: 'check', items: [{ q: 'Is a folder a package?', options: ['Always', 'With BUILD'], answer: 1, why: 'Needs BUILD.' }, { q: 'Again?', options: ['Yes', 'No'], answer: 0, why: 'Yes.' }] },
  ] });
  assert.ok(saved.version, JSON.stringify(saved));
  await b.tool('complete_event', { eventId: ev.eventId });
  await snap('lesson ready', '', 'core.pkg');
  await b.act('markLessonRead', { kpId: 'core.pkg' });
  await b.act('requestLesson', { kpId: 'core.pkg', ask: 'simpler please' });
  await snap('lesson being rewritten', '', 'core.pkg');
  ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  await b.tool('complete_event', { eventId: ev.eventId, ok: false, error: 'boom' });
  await snap('lesson rewrite failed', '', 'core.pkg');

  // 一组练习：每种题型，对的、错的、没答的
  const st = await b.act('createSet', { count: 5, mode: 'mixed', feedback: 'each', types: ['single', 'multiple', 'truefalse', 'short'], limit: 10 });
  const sid = st.result.setId;
  ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  await b.tool('report_progress', { eventId: ev.eventId, text: 'Writing questions' });
  await b.tool('add_questions', { setId: sid, questions: [Q('core.labels'), Q('core.pkg', { type: 'multiple', stem: 'Pick two', answer: ['A', 'B'] })] });
  await snap('set generating', sid);
  await b.tool('add_questions', { setId: sid, questions: [Q('core.labels', { type: 'truefalse', stem: 'Labels start with //', answer: true, options: undefined }), Q('core.pkg', { type: 'short', stem: 'Explain packages', reference: 'A directory with BUILD', rubric: ['directory', 'BUILD'], options: undefined, answer: undefined }), Q('core.pkg', { stem: 'What prints?', code: 'print(1)' })] });
  await b.tool('complete_event', { eventId: ev.eventId });
  await snap('set ready', sid);
  await b.act('setTimer', { setId: sid, minutes: 10 }, sid);
  await b.act('answer', { setId: sid, qid: 'q01', response: ['B'], timeSpentSec: 7 }, sid);
  await b.act('answer', { setId: sid, qid: 'q02', response: ['A'] }, sid);
  await b.act('answer', { setId: sid, qid: 'q03', response: ['A'] }, sid);
  await b.act('answer', { setId: sid, qid: 'q04', response: 'A directory' }, sid);
  await b.act('chat', { scope: 'question', setId: sid, qid: 'q01', text: 'Why was I wrong?' }, sid);
  await b.act('explain', { setId: sid, qid: 'q01' }, sid);
  await b.act('dispute', { setId: sid, qid: 'q02', reason: '答案有误' }, sid);
  await b.act('chat', { scope: 'assistant', text: 'Can we slow down?' });
  await snap('set in progress, requests queued', sid);
  for (let i = 0; i < 8; i++) {
    const e = await b.tool('wait_for_event', { timeoutSec: 1 });
    if (!e.eventId) break;
    if (e.type === 'answer.grade') await b.tool('save_grading', { setId: sid, qid: 'q04', score: 0.5, rubricHits: [true, false], comment: 'Half right.' });
    else if (e.type === 'question.dispute') await b.tool('fix_question', { setId: sid, qid: 'q02', note: 'Fixed.', patch: { answer: ['A'] } });
    else if (e.type === 'question.explain') await b.tool('save_feedback', { setId: sid, qid: 'q01', text: 'You mixed up labels.' });
    else await b.tool('post_message', e.payload?.qid ? { scope: 'question', setId: sid, qid: e.payload.qid, text: 'Because.' } : { scope: 'assistant', text: 'Sure.' });
    await b.tool('complete_event', { eventId: e.eventId });
  }
  await b.tool('append_note', { kpId: 'core.labels', kind: '误区', text: 'Forgets the // prefix' });
  await snap('set graded', sid);
  await b.act('finishSet', { setId: sid }, sid);
  await snap('set finished', sid);
  await b.release();
  await snap('after practice, Claude offline');

  // 错题重练、整组反馈、到时自动交卷
  const w = await b.act('createSet', { mode: 'wrong' });
  await snap('redo mistakes', w.result.setId);
  await b.act('answer', { setId: w.result.setId, qid: 'q01', response: ['A'] }, w.result.setId);
  await b.act('finishSet', { setId: w.result.setId }, w.result.setId);
  const wh = await b.act('createSet', { count: 2, feedback: 'whole' });
  const wid = wh.result.setId;
  await snap('set queued while offline', wid);
  ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  await b.tool('add_questions', { setId: wid, questions: [Q('core.targets'), Q('core.targets', { stem: 'Second' })] });
  await b.tool('complete_event', { eventId: ev.eventId });
  await b.act('answer', { setId: wid, qid: 'q01', response: ['A'] }, wid);
  await snap('whole-set feedback', wid);
  await b.act('finishSet', { setId: wid, timedOut: true }, wid);
  await snap('timed out', wid);
  ev = await b.act('createSet', { count: 1 });
  const fid = ev.result.setId;
  ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  await b.tool('complete_event', { eventId: ev.eventId, ok: false, error: 'boom' });
  await snap('set failed', fid);
  await b.act('finishSet', { setId: fid }, fid).catch(() => {});
  await b.act('deleteSet', { setId: fid }).catch(() => {});

  // 按日程的主题，以及归档
  await b.act('setPace', { pace: 'scheduled', days: 5 });
  await snap('switched to scheduled');
  await b.act('createTopic', { title: 'Maths', language: 'en', explainLanguage: 'en' });
  await b.act('archiveTopic', {});
  await snap('one archived topic');

  // 后台运行的各种状态（文字来自 server/agents.js）
  const base = await b.state();
  const { AGENTS, agentMessage } = await import('../server/agents.js');
  const agents = Object.values(AGENTS).map((a, i) => ({ id: a.id, label: a.label, installed: i === 0 }));
  const errors = Object.values(AGENTS).flatMap(a => ['missing', 'login', 'limit', 'apikey', 'crash', 'timeout', 'model'].flatMap(kind => [{ kind, message: agentMessage(a, kind) }, { kind, message: agentMessage(a, kind, { model: 'some-model' }) }]));
  for (const [status, kind, bg] of [
    ['standby', null, { enabled: true, running: false, starting: false, error: null, retryInSec: 0 }],
    ['busy', 'background', { enabled: true, running: true, starting: true, error: null, retryInSec: 0 }],
    ['online', 'background', { enabled: true, running: true, starting: false, error: null, retryInSec: 0 }],
    ['online', 'terminal', { enabled: true, running: false, starting: false, error: null, retryInSec: 0 }],
    ...errors.flatMap(error => [45, 600].map(retryInSec => ['offline', null, { enabled: true, running: false, starting: false, error, retryInSec }])),
  ]) {
    const s = { ...base, agent: { ...base.agent, status, kind, queued: 2, name: kind === 'background' ? 'Codex' : null, task: status === 'busy' ? '正在启动 Codex' : '', background: { ...bg, agent: 'claude', model: '', agents } } };
    page.run(`applyState(${JSON.stringify(s)}); U.view = 'today'; U.modal = null; U.pop = 'agent'; render();`);
    for (const x of leftovers(page.run('__html'), t2 => page.run(`trString(${JSON.stringify(t2)})`), allow)) note(found, x, `background ${status}/${kind}/${bg.error?.kind || ''}`);
  }

  // 屏幕是英文而服务记的是中文（新账号、英文浏览器）：页面要告诉服务，而且只说一次
  {
    const p2 = loadPage('en');
    p2.run('var __acts = []; act = (a, x) => { __acts.push([a, x]); };');
    const zh = { ...base, workspace: { ...base.workspace, uiLanguage: 'zh' } };
    p2.run(`applyState(${JSON.stringify(zh)}); applyState(${JSON.stringify(zh)});`);
    assert.deepEqual(JSON.parse(p2.run('JSON.stringify(__acts)')), [['setUiLanguage', { language: 'en' }]]);
    p2.run(`__acts = []; U.langSynced = false; applyState(${JSON.stringify(base)});`);
    assert.equal(p2.run('__acts.length'), 0, 'no sync when the server already agrees');
  }


  // 落后的按日程主题
  const b2 = await boot(t, 1, '2026-11-11');
  await b2.act('setUiLanguage', { language: 'en' });
  await b2.act('createTopic', { title: 'Go', language: 'en', explainLanguage: 'en' });
  ev = await b2.tool('wait_for_event', { timeoutSec: 5 });
  await b2.tool('save_syllabus', { chapters });
  await b2.tool('save_plan', { mode: 'deadline', days: 4, dailyCount: 6, startDate: '2026-11-09', profile: { level: 'new' } });
  await b2.tool('complete_event', { eventId: ev.eventId });
  const snap2 = async label => { const s = await b2.state(); sweep(page, s, label, found); clicks(page, s, label, found); };
  await snap2('scheduled drafts');
  await b2.act('confirmSyllabus'); await b2.act('confirmPlan');
  await snap2('scheduled, behind');

  // 页面上出现过的提示条
  for (const s of page.run('JSON.stringify(__toasts)') && JSON.parse(page.run('JSON.stringify(__toasts)'))) if (CJK.test(s)) note(found, s, 'toast');

  assert.deepEqual([...found].map(([s, where]) => `${s}    ← first seen: ${where}`).sort(), [], 'Chinese text left in the English interface');
});

// 画面渲染覆盖不到的文字：提示条，以及服务端返回给页面的错误提示。
test('english UI: every toast and every server error message has an English translation', () => {
  const page = loadPage('en');
  const tr = s => page.run(`trString(${JSON.stringify(s)})`);
  const missing = [];
  const check = (file, re) => {
    for (const m of fs.readFileSync(path.join(HERE, '..', file), 'utf8').matchAll(re)) {
      let lit = m[1].slice(1, -1);
      if (!/[㐀-鿿]/.test(lit)) continue;
      if (/：$/.test(lit)) lit += '${x}';                                      // 后面接着拼了别的内容
      const ok = ['3', 'Abc'].some(v => !CJK.test(tr(lit.replace(/\$\{[^{}]*\}/g, v))));   // ${…} 换成一个数字或一个名字再试
      if (!ok) missing.push(`${file}: ${lit}`);
    }
  };
  check('web/app.js', /toast\((`[^`]*`|'[^']*')/g);
  for (const f of fs.readdirSync(path.join(HERE, '..', 'server'))) check('server/' + f, /new Error\((`[^`]*`|'[^']*')/g);
  for (const f of ['server/app.js', 'server/background.js']) check(f, /(?:task|message|error)\s*[:=]\s*(`[^`]*`|'[^']*')/g);
  assert.deepEqual(missing, [], 'add these to web/i18n.js (EXACT or PATTERNS)');
});

test('chinese UI: the same screens keep Chinese list punctuation', async () => {
  const page = loadPage('zh');
  assert.equal(page.run('SEP()'), '、');
  assert.equal(loadPage('en').run('SEP()'), ', ');
});

test('the page does not assume Claude: no screen names it unless it is the tool in use', async t => {
  const b = await boot(t, 3, '2026-11-11');
  for (const lang of ['zh', 'en']) for (const f of ['app.js', 'i18n.js', 'index.html']) assert.ok(!fs.readFileSync(path.join(HERE, '..', 'web', f), 'utf8').includes('Claude'), `${f} mentions Claude`);
  await b.act('createTopic', { title: 'Bazel', language: 'en', explainLanguage: 'en' });
  const base = await b.state();
  const agents = [{ id: 'claude', label: 'Claude Code', installed: true }, { id: 'codex', label: 'Codex', installed: false }];
  const page = loadPage('zh');
  const show = agent => { page.run(`applyState(${JSON.stringify({ ...base, agent: { ...base.agent, ...agent } })}); U.view = 'today'; U.panel = true; U.modal = null; U.pop = 'agent'; render();`); return page.run('__html'); };
  const bg = (o = {}) => ({ enabled: false, running: false, starting: false, error: null, retryInSec: 0, agent: 'claude', model: '', agents, ...o });
  let html = show({ status: 'online', kind: 'terminal', name: 'Codex', background: bg() });
  assert.match(html, /Codex · 终端会话/);
  assert.match(html, /已连接 Codex/);
  assert.ok(!html.includes('Claude'));
  html = show({ status: 'online', kind: 'terminal', name: null, background: bg() });
  assert.match(html, /已连接 AI 老师/);
  html = show({ status: 'standby', kind: null, name: null, background: bg({ enabled: true, model: 'opus' }) });   // the picker does name the choices
  assert.match(html, /data-a="bgagent" data-v="claude"/);
  assert.match(html, /data-v="codex" disabled/);
  assert.match(html, /id="bgModel" value="opus"/);
  html = show({ status: 'online', kind: 'terminal', name: '<img src=x>', background: bg({ enabled: true, model: '"><img src=x>' }) });
  assert.ok(!html.includes('<img src=x>'));
  show({ status: 'online', kind: 'terminal', background: { enabled: true } });   // a page newer than the running service still draws
});
