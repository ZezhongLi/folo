// 页面这一侧的安全检查：
//   1. 状态里本该是数字、枚举值、id 的字段换成带标签的字符串，所有画面都不能把它当成 HTML 输出，也不能崩；
//   2. 讲义里的图（svg）不是字符串时什么都不画；
//   3. 页面符合内容安全策略：没有内联脚本和内联事件处理器，小组件在单独的宿主页（web/widget.html）里运行；
//   4. 小组件宿主页和页面之间的 postMessage 约定（在 Node 里用假的 window 跑真正的脚本）。
// 这里没有浏览器：能验证的是"页面生成的 HTML 字符串"和"脚本的消息逻辑"，浏览器对 CSP 和 sandbox 的实际执行要手工验证。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadPage } from './fixtures/page-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(HERE, '..', 'web');
const SERVER = path.join(HERE, '..', 'server', 'index.js');
const PORT = 48950 + Math.floor(Math.random() * 40);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const read = f => fs.readFileSync(path.join(WEB, f), 'utf8');

// ---------- 检查一段 HTML 里有没有不该出现的标签和属性 ----------
// 不能只搜 "onerror="：被正确转义的文字里照样有这几个字（&lt;img src=x onerror=…&gt;），那是安全的。
// 所以像浏览器一样把标签和属性拆出来看：有没有 <img> 之类的元素、有没有 on* 属性、有没有 javascript: 地址。
const FORBIDDEN = new Set(['img', 'script', 'iframe', 'frame', 'object', 'embed', 'link', 'meta', 'base', 'form', 'style', 'audio', 'video', 'source']);
function markupProblems(html) {
  const bad = [];
  if (html.includes('<img')) bad.push('raw <img');
  if (/<svg[^>]*\sonload/i.test(html)) bad.push('raw <svg onload');
  let i = 0;
  while ((i = html.indexOf('<', i)) >= 0) {
    const m = /^<\/?([a-zA-Z][^\s/>]*)/.exec(html.slice(i, i + 80));
    if (!m) { i++; continue; }                       // 不成标签的 <，浏览器当文字
    const tag = m[1].toLowerCase();
    let j = i + m[0].length;
    for (;;) {
      while (j < html.length && /[\s/]/.test(html[j])) j++;
      if (j >= html.length || html[j] === '>') break;
      let k = j; while (k < html.length && !/[\s=>/]/.test(html[k])) k++;
      const name = html.slice(j, k).toLowerCase(); j = k;
      while (j < html.length && /\s/.test(html[j])) j++;
      let val = '';
      if (html[j] === '=') {
        j++; while (j < html.length && /\s/.test(html[j])) j++;
        const q = html[j];
        if (q === '"' || q === "'") { const e = html.indexOf(q, j + 1); val = html.slice(j + 1, e < 0 ? html.length : e); j = e < 0 ? html.length : e + 1; }
        else { k = j; while (k < html.length && !/[\s>]/.test(html[k])) k++; val = html.slice(j, k); j = k; }
      }
      if (/^on/.test(name)) bad.push(`<${tag} ${name}=…>`);
      if (name === 'srcdoc') bad.push(`<${tag} srcdoc>`);
      if (/^(href|src|action|formaction|xlink:href)$/.test(name) && /^(javascript|vbscript|data):/i.test(val.replace(/[\u0000- ]/g, ''))) bad.push(`<${tag} ${name}="${val.slice(0, 30)}">`);
    }
    if (FORBIDDEN.has(tag)) bad.push(`<${tag}>`);
    i = j + 1;
  }
  return [...new Set(bad)];
}

test('the markup check itself catches injected tags and handlers, and accepts escaped text', () => {
  assert.deepEqual(markupProblems('<span data-v="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;">&lt;svg onload=alert(1)&gt; onerror=1</span>'), []);
  assert.ok(markupProblems('<span data-v=""><img src=x onerror=alert(1)>">').length);
  assert.ok(markupProblems('<b><svg onload=alert(1)></b>').includes('<svg onload=…>'));
  assert.ok(markupProblems('<button data-v="x" onmouseover="alert(1)">').includes('<button onmouseover=…>'));
  assert.ok(markupProblems('<a href="java\tscript:alert(1)">x</a>').length);
  assert.ok(markupProblems('<div onclick=go()>').length);
});

// ---------- 一个真实的状态：起一个服务，把主题从头走一遍 ----------
async function boot(t, n, today) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'folo-secpage-'));
  const port = PORT + n;
  const child = spawn(process.execPath, [SERVER, '--workspace', ws, '--port', String(port), '--http-only'], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, HOME: ws, FOLO_TODAY: today, FOLO_VOICE: 'off' } });
  t.after(() => { child.kill(); fs.rmSync(ws, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) { try { if ((await fetch(`${base}/api/ping`)).ok) break; } catch { /* retry */ } if (i > 50) throw new Error('server did not start'); await sleep(100); }
  const post = async (p, body) => (await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  return {
    async act(action, args = {}, set = '', lesson = '') { const j = await post('/api/action', { action, args, set, lesson }); if (!j.ok) throw new Error(`${action}: ${j.error}`); return j; },
    async state(set = '', lesson = '') { return (await fetch(`${base}/api/state?set=${set}&lesson=${lesson}`)).json(); },
    async tool(tool, args = {}) { const j = await post('/agent/call', { tool, args, agentId: 'mcp-test' }); if (!j.ok) throw new Error(`${tool}: ${j.error}`); return j.result; },
  };
}

const SVG = '<svg viewBox="0 0 680 80"><rect class="box" x="40" y="20" width="120" height="40"/><text class="t" x="100" y="40">pkg</text></svg>';
const LESSON = {
  kpId: 'core.pkg', title: 'Packages', minutes: 3, sections: [
    { kind: 'oneliner', text: 'A package is a directory with a BUILD file.', why: 'Everything is addressed by package.' },
    { kind: 'concept', blocks: [{ type: 'text', text: 'Put them together.' }, { type: 'diagram', svg: SVG, caption: 'One package.' }, { type: 'code', code: 'cc_library(name = "a")', lang: 'python', caption: 'A rule.' }, { type: 'callout', tone: 'warn', text: 'Careful.' }, { type: 'widget', html: '<div id="a"></div><script>document.getElementById("a").textContent = 1;</script>', caption: 'Click.', fallback: 'One.' }] },
    { kind: 'walkthrough', code: 'a = 1\nprint(a)', lang: 'python', output: '1', steps: [{ lines: [1], text: 'Assign.', svg: SVG }, { lines: [2], text: 'Print.' }] },
    { kind: 'foryou', blocks: [{ type: 'text', text: 'Like CMake targets.' }, { type: 'table', head: ['A', 'B'], rows: [['1', '2']] }, { type: 'diagram', compare: { left: { title: 'Make', points: ['files'] }, right: { title: 'Bazel', points: ['targets'] } }, caption: 'Compared.' }] },
    { kind: 'pitfalls', items: [{ think: 'Folders are packages.', actually: 'Only with a BUILD file.', yours: true }] },
    { kind: 'cheatsheet', rows: [['//a:b', 'target b in package a']] },
    { kind: 'check', items: [{ q: 'Is a folder a package?', options: ['Always', 'With BUILD'], answer: 1, why: 'Needs BUILD.' }] },
  ],
};

/** 返回几份状态快照：按日程的主题（有做完的题组、错题、讲义），题组做到一半时的，以及改成自定进度之后的。 */
async function realisticStates(t) {
  const b = await boot(t, 0, '2026-11-11');
  const drain = async () => { for (let i = 0; i < 6; i++) { const e = await b.tool('wait_for_event', { timeoutSec: 1 }); if (e.eventId) await b.tool('complete_event', { eventId: e.eventId }); else break; } };
  await b.act('createTopic', { title: 'Bazel', goal: 'Build a monorepo', language: 'en', explainLanguage: 'en', pace: 'scheduled' });
  let ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  const chapters = [
    { id: 'core', title: 'Core concepts', points: [{ id: 'core.labels', title: 'Labels', summary: 'How targets are named.' }, { id: 'core.pkg', title: 'Packages' }, { id: 'core.targets', title: 'Targets' }] },
    { id: 'rules', title: 'Rules', points: [{ id: 'rules.cc', title: 'C++ rules' }, { id: 'rules.test', title: 'Tests' }] },
  ];
  await b.tool('save_syllabus', { chapters });
  await b.tool('save_plan', { mode: 'deadline', days: 4, dailyCount: 6, startDate: '2026-11-09', profile: { level: 'new' } });
  await b.tool('complete_event', { eventId: ev.eventId });
  await b.act('confirmSyllabus'); await b.act('confirmPlan');
  await drain();

  await b.act('requestLesson', { kpId: 'core.pkg' });
  ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  const saved = await b.tool('save_lesson', LESSON);
  assert.ok(saved.version, JSON.stringify(saved));
  await b.tool('complete_event', { eventId: ev.eventId });

  const st = await b.act('createSet', { count: 5, mode: 'mixed', feedback: 'each', types: ['single', 'multiple', 'truefalse', 'short'] });
  const sid = st.result.setId;
  ev = await b.tool('wait_for_event', { timeoutSec: 5 });
  const Q = (kp, over = {}) => ({ type: 'single', stem: 'Which label is valid?', options: ['//a:b', 'a/b', '@x'], answer: 'A', kpIds: [kp], difficulty: 2, explanation: { summary: 'Labels start with //.', options: { A: 'Right.', B: 'No slashes.', C: 'Incomplete.' }, tip: 'Remember //.' }, ...over });
  await b.tool('add_questions', { setId: sid, questions: [
    Q('core.labels'), Q('core.pkg', { type: 'multiple', stem: 'Pick two', answer: ['A', 'B'] }),
    Q('core.labels', { type: 'truefalse', stem: 'Labels start with //', answer: true, options: undefined }),
    Q('core.pkg', { type: 'short', stem: 'Explain packages', reference: 'A directory with BUILD', rubric: ['directory', 'BUILD'], options: undefined, answer: undefined }),
    Q('core.pkg', { stem: 'What prints?', code: 'print(1)' }),
  ] });
  await b.tool('complete_event', { eventId: ev.eventId });
  await b.act('setTimer', { setId: sid, minutes: 10 }, sid);
  await b.act('answer', { setId: sid, qid: 'q01', response: ['B'], timeSpentSec: 7 }, sid);
  await b.act('answer', { setId: sid, qid: 'q02', response: ['A'] }, sid);
  await b.act('answer', { setId: sid, qid: 'q03', response: ['A'] }, sid);
  await b.act('answer', { setId: sid, qid: 'q04', response: 'A directory' }, sid);
  await b.act('explain', { setId: sid, qid: 'q01' }, sid);
  await b.act('dispute', { setId: sid, qid: 'q02', reason: '答案有误' }, sid);
  await b.act('chat', { scope: 'question', setId: sid, qid: 'q01', text: 'Why was I wrong?' }, sid);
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
  const running = await b.state(sid, 'core.pkg');
  await b.act('finishSet', { setId: sid }, sid);
  await drain();
  const scheduled = await b.state(sid, 'core.pkg');
  await b.act('setPace', { pace: 'self' });
  await drain();
  const self = await b.state(sid, 'core.pkg');
  return { running, scheduled, self };
}

// ---------- 把状态里的字段换成带标签的字符串 ----------
const PAYLOADS = ['"><img src=x onerror=alert(1)>', '<svg onload=alert(1)>', 'x" onmouseover="alert(1)'];
const ENUM_KEYS = new Set(['type', 'kind', 'status', 'tone', 'mode', 'pace', 'feedback', 'placement']);

function walk(v, f, p = []) {
  if (Array.isArray(v)) return v.map((x, i) => walk(x, f, [...p, i]));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [f.key ? f.key(k, p) : k, walk(x, f, [...p, k])]));
  return f.value ? f.value(v, p) : v;
}
/** 状态里所有当 id 用的短字符串：主题、章节、知识点、题组、题目的 id，以及选项的键（A、B…）。 */
function idsOf(s) {
  const ids = new Set();
  for (const tp of s.workspace?.topics || []) ids.add(tp.id);
  for (const c of s.syllabus?.chapters || []) { ids.add(c.id); for (const pt of c.points) ids.add(pt.id); }
  for (const h of s.sets || []) ids.add(h.id);
  const qs = [...(s.set?.questions || []), ...(s.wrongbook || []).map(w => w.question)];
  if (s.set) ids.add(s.set.meta.id);
  for (const q of qs) { ids.add(q.id); for (const o of q.options || []) ids.add(o.key); }
  ids.delete(undefined);
  return ids;
}
/** 这几个数字决定画面走哪条分支（题组有几道题、讲义的步骤和自测答案）：有一种换法保留它们，好让题目卡片和讲义照常画出来。 */
const structural = p => (p.at(-1) === 'total' && p.at(-2) === 'meta') || p.includes('lines') || (p.at(-1) === 'answer' && p.includes('lesson'));
const PROFILES = {
  // 所有数字
  numbers: (s, x) => walk(s, { value: v => (typeof v === 'number' ? x : v) }),
  // 所有数字，但保留决定分支的那几个
  'numbers, structure kept': (s, x) => walk(s, { value: (v, p) => (typeof v === 'number' && !structural(p) ? x : v) }),
  // 所有 id（值和对象的键一起换，换完仍然对得上）
  ids: (s, x) => { const ids = idsOf(s), m = v => (typeof v === 'string' && ids.has(v) ? x + v : v); return walk(s, { value: m, key: m }); },
  // 枚举值：题型、小节种类、状态、模式…
  enums: (s, x) => walk(s, { value: (v, p) => (typeof v === 'string' && ENUM_KEYS.has(p.at(-1)) ? x : v) }),
  // 题型和状态保持原样（画面走正常的分支），其余的数字、id、枚举全换
  'everything at once': (s, x) => {
    const ids = idsOf(s), m = v => (typeof v === 'string' && ids.has(v) ? x + v : v);
    return walk(s, { key: m, value: (v, p) => (typeof v === 'number' ? (structural(p) ? v : x) : typeof v !== 'string' ? v : ['kind', 'tone', 'mode', 'pace'].includes(p.at(-1)) ? x : m(v)) });
  },
};

/** 把一份状态能画出来的主要画面都画一遍，返回 [画面名, HTML]。任何一个画面抛错都算失败。 */
function renderAll(state, label) {
  const page = loadPage('zh');
  const J = JSON.stringify;
  const out = [];
  const run = (what, code) => { try { return page.run(code); } catch (e) { throw new Error(`${label} / ${what} threw: ${e.stack}`); } };
  run('applyState', `__state = ${J(state)}; U.setId = __state.set ? __state.set.meta.id : null; applyState(__state);`);
  const shot = (what, setup) => {
    run(what, `U.modal = null; U.pop = null; U.flagOpen = null; U.kpEdit = false; U.showSetup = false; U.reviewing = false; U.panel = true; U.lessonId = null; U.kpOpen = null; ${setup}; render();`);
    out.push([what, page.run('__html')]);
  };
  shot('today', "U.view = 'today'");
  for (const p of ['agent', 'topic', 'me']) shot('today + ' + p, `U.view = 'today'; U.pop = '${p}'`);
  shot('learn', "U.view = 'learn'");
  const points = (state.syllabus?.chapters || []).flatMap(c => c.points.map(p => p.id));
  if (state.lesson) {
    const kp = J(state.lesson.kpId);
    shot('lesson', `U.view = 'learn'; U.lessonId = ${kp}; U.lstep = {}; U.lshow = {}; U.lcheck = {}; U.werr = {}`);
    shot('lesson, later step', `U.view = 'learn'; U.lessonId = ${kp}; U.lstep = { [${kp}]: 1 }; U.lshow = { [${kp}]: true }; U.lcheck = { [${kp}]: { 0: 0 } }`);
    shot('lesson, widget error', `U.view = 'learn'; U.lessonId = ${kp}; U.werr = { [${kp}]: ${J(PAYLOADS[0])} }`);
    run('reset', 'U.werr = {}; U.lstep = {}; U.lshow = {}; U.lcheck = {}');
  }
  for (const id of points.slice(0, 2)) shot('lesson page ' + id, `U.view = 'learn'; U.lessonId = ${J(id)}`);
  shot('practice setup', "U.view = 'practice'; U.showSetup = true");
  shot('practice setup, pick', "U.view = 'practice'; U.showSetup = true; U.cfg.scope = 'pick'");
  shot('practice setup, wrong', "U.view = 'practice'; U.showSetup = true; U.cfg.scope = 'plan'; U.cfg.mode = 'wrong'");
  run('reset', "U.cfg.mode = 'mixed'");
  if (state.set) {
    const sid = J(state.set.meta.id);
    shot('practice (summary or current question)', `U.view = 'practice'; U.idx[${sid}] = 0`);
    for (let i = 0; i < state.set.questions.length; i++) {
      shot('question ' + i, `U.view = 'practice'; U.idx[${sid}] = ${i}; U.reviewing = true`);
      shot('question ' + i + ' + flag box', `U.view = 'practice'; U.idx[${sid}] = ${i}; U.reviewing = true; U.flagOpen = __state.set.questions[${i}].id`);
    }
    shot('question + timer pop', `U.view = 'practice'; U.idx[${sid}] = 0; U.reviewing = true; U.pop = 'timer'`);
  }
  shot('wrong book', "U.view = 'wrong'; U.wrongFilter = 'all'");
  for (const id of points.slice(0, 2)) shot('wrong book ' + id, `U.view = 'wrong'; U.wrongFilter = ${J(id)}`);
  run('reset', "U.wrongFilter = 'all'");
  shot('topics map', "U.view = 'kps'");
  for (const id of points) shot('topics map, open ' + id, `U.view = 'kps'; U.kpOpen = ${J(id)}`);
  shot('topics map, editing', "U.view = 'kps'; U.kpEdit = true");
  shot('plan', "U.view = 'plan'");
  for (let d = 1; d <= (state.plan?.schedule || []).length; d++) shot('plan day ' + d, `U.view = 'plan'; U.planSel = ${d}`);
  for (const st of state.plan?.steps || []) shot('path stop', `U.view = 'plan'; U.pathSel = ${J(st.step)}`);
  for (const r of [14, 30, 90]) shot('stats ' + r, `U.view = 'stats'; U.statRange = ${r}`);
  shot('pace dialog', "U.view = 'today'; U.pd = { kind: 'daily', dailyCount: 20, days: 14 }; U.modal = { type: 'pace' }");
  return out;
}

test('hostile strings in numeric, enum and id fields never become markup, on any screen', async t => {
  const states = await realisticStates(t);

  // 没改过的状态：画面是正常的（否则下面的检查可能什么都没检查到）
  for (const [name, s] of Object.entries(states)) {
    const shots = renderAll(s, name);
    const all = shots.map(x => x[1]).join('\n');
    for (const [what, html] of shots) assert.deepEqual(markupProblems(html), [], `${name} / ${what} (unmodified state)`);
    for (const cls of ['qcard', 'xcard', 'wcard', 'lsec', 'lsvg', 'lwidget', 'kpdetail', 'histline', 'stat']) assert.ok(all.includes(`class="${cls}`) || all.includes(` ${cls}`), `${name}: expected to see .${cls}`);
    assert.ok(all.includes(name === 'self' ? 'class="prow' : 'class="cal"'), `${name}: the plan or path is rendered`);
    assert.ok(name === 'running' || all.includes('sumhero'), `${name}: the finished set shows its summary`);
  }

  const problems = [];
  for (const [name, s] of Object.entries(states)) {
    for (const [profile, change] of Object.entries(PROFILES)) {
      for (const x of PAYLOADS) {
        const label = `${name} / ${profile} / ${x}`;
        const shots = renderAll(change(structuredClone(s), x), label);
        for (const [what, html] of shots) for (const p of markupProblems(html)) problems.push(`${label} / ${what}: ${p}`);
        // 换进去的字符串确实被画出来过（转义之后），说明这些字段真的经过了页面
        if (profile !== 'enums') assert.ok(shots.some(([, html]) => html.includes(x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'))) || profile.startsWith('numbers'), `${label}: the hostile string never reached the page`);
      }
    }
  }
  assert.deepEqual(problems, [], 'markup injected through a field the page assumed was a number, an enum or an id');

});

test('a lesson drawing that is not a string renders nothing', async () => {
  const page = loadPage('zh');
  const IMG = '<img src=x onerror=alert(1)>';
  const block = b => page.run(`lessonBlock(${JSON.stringify(b)})`);
  // 正常的图（字符串）照常画
  assert.ok(block({ type: 'diagram', svg: SVG, caption: 'ok' }).includes('<div class="lsvg"><svg viewBox'));
  for (const svg of [[IMG], { a: IMG }, [[IMG]], 7, true, null]) {
    assert.equal(block({ type: 'diagram', svg, caption: 'c' }), '', 'non-string svg: ' + JSON.stringify(svg));
  }
  // 步进图：某一步的 svg 不是字符串
  page.run("D = { topic: { title: 'x' } }; U.lstep = {}; U.lshow = {};");
  const walkthrough = steps => page.run(`lessonSection(${JSON.stringify({ kind: 'walkthrough', code: 'a = 1\nprint(a)', lang: 'python', steps })}, 'kp')`);
  for (const svg of [[IMG], { toString: IMG }, 5]) {
    const html = walkthrough([{ lines: [1], text: 'one', svg }, { lines: [2], text: 'two' }]);
    assert.deepEqual(markupProblems(html), []);
    assert.ok(!html.includes('lframe'), 'no frame is drawn for a non-string svg');
    assert.ok(html.includes('class="lstep'), 'the rest of the walkthrough is still there');
  }
  // 后面的步骤沿用前面最近的一张"字符串"画面，跳过不是字符串的
  page.run("U.lstep = { kp: 1 }");
  const html = walkthrough([{ lines: [1], text: 'one', svg: SVG }, { lines: [2], text: 'two', svg: [IMG] }]);
  assert.ok(html.includes('<div class="lsvg lframe" data-raw><svg viewBox') && !html.includes('<img'));
  // 小组件的 html 不是字符串：不放占位，也不会去挂框架
  assert.equal(block({ type: 'widget', html: [IMG], caption: 'c', fallback: 'f' }), '');
  page.run(`D.lesson = { kpId: 'kp', sections: [{ kind: 'concept', blocks: [{ type: 'widget', html: ${JSON.stringify([IMG])} }] }] };`);
  assert.equal(page.run('lessonWidget()'), undefined);
});

// ---------- 内容安全策略 ----------
test('the page has no inline scripts or inline event handlers; widgets live in their own host document', () => {
  const index = read('index.html'), app = read('app.js'), i18n = read('i18n.js');
  // index.html：脚本都是外部文件，没有内联事件处理器
  const scripts = [...index.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 2);
  for (const [, attrs, body] of scripts) { assert.match(attrs, /\bsrc="\/[\w.-]+\.js"/); assert.equal(body.trim(), '', 'inline script in index.html'); }
  // 网页图标是 data: 图片（策略里 img-src 允许 data:），其余不该有别的问题
  assert.deepEqual(markupProblems(index).filter(p => !['<meta>', '<link>', '<script>'].includes(p) && !p.startsWith('<link href="data:image/svg+xml,')), []);
  assert.ok(!/<style\b/i.test(index) && !/http-equiv/i.test(index));
  // app.js / i18n.js 拼出来的 HTML：没有 on* 属性、没有 <script>、没有 javascript: 地址、没有 srcdoc，也不用 eval
  for (const [name, src] of [['app.js', app], ['i18n.js', i18n]]) {
    assert.ok(!/<[a-zA-Z][^<>`]*\son[a-z]+\s*=\s*["'$\\]/.test(src), `${name}: inline event handler in an HTML string`);
    assert.ok(!/<script/i.test(src), `${name}: builds a <script>`);
    assert.ok(!/javascript:/i.test(src.replace(/\/\/.*$/gm, '')), `${name}: javascript: URL`);
    assert.ok(!/\beval\s*\(|new\s+Function\b|setTimeout\s*\(\s*['"`]|setInterval\s*\(\s*['"`]/.test(src), `${name}: eval-like call`);
    assert.ok(!/\.srcdoc\b|srcdoc=/.test(src), `${name}: srcdoc`);
    assert.ok(!/\b(blob|data):/.test(src.replace(/\/\/.*$/gm, '')) && !/createObjectURL|new\s+Worker|@import|@font-face/.test(src), `${name}: something the policy would block (blob:/data: URL, worker, web font)`);
  }
  assert.ok(!/url\(|@import|@font-face/.test(read('style.css')), 'style.css loads nothing the policy would block');
  // 小组件框架：只有 allow-scripts，指向宿主页
  assert.match(app, /setAttribute\('sandbox', 'allow-scripts'\)/);
  assert.ok(!/allow-same-origin'|allow-same-origin"|allow-same-origin /.test(app.replace(/\/\/.*$/gm, '')), 'the widget frame must not get allow-same-origin');
  assert.match(app, /f\.src = '\/widget\.html'/);

  // 宿主页存在，带着自己的后备策略
  const widget = read('widget.html');
  assert.match(widget, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:/);
  assert.ok(!/\bsrc=|href=|https?:\/\//.test(widget.replace(/<!--[\s\S]*?-->/g, '')), 'widget.html loads nothing external');

});

// ---------- 小组件宿主页：真正的脚本，假的 window ----------
function fakeWindow(parent) {
  const listeners = {}, docListeners = {};
  const win = {
    parent, written: [], opened: 0, intervals: 0,
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
    setInterval: () => { win.intervals++; },
    ResizeObserver: function (fn) { win.onResize = fn; return { observe() {} }; },
    document: {
      getElementById: id => (id === 'folo-base' ? { textContent: 'BASE{}' } : null),
      addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); },
      body: { getBoundingClientRect: () => ({ height: 123.4 }) },
      open() { win.opened++; }, write(s) { win.written.push(s); }, close() {},
    },
    fire: (type, ev = {}) => (listeners[type] || []).forEach(fn => fn(ev)),
    fireDoc: (type, ev = {}) => (docListeners[type] || []).forEach(fn => fn(ev)),
  };
  win.window = win;
  return win;
}
const plain = v => JSON.parse(JSON.stringify(v));   // vm 里创建的对象原型不同，比较前先转成普通对象
const inlineScripts = html => [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);

test('widget host: takes one init message from its parent, writes the widget, reports height / ready / errors', () => {
  const src = inlineScripts(read('widget.html'));
  assert.equal(src.length, 1);
  const posted = [];
  const parent = { postMessage: (m, origin) => posted.push([m, origin]) };
  const win = fakeWindow(parent);
  vm.runInNewContext(src[0], win);

  // 载入完成后告诉页面可以发 init 了
  assert.deepEqual(posted, []);
  win.fire('load');
  assert.deepEqual(plain(posted), [[{ folo: 1, t: 'host' }, '*']]);

  const init = { folo: 1, t: 'init', html: '<div id="a"></div><script>window.ran = 1</script>', vars: '--bg:#fff;--text:#111', dark: true };
  // 不是父页面发来的、形状不对的，都不理
  win.fire('message', { source: {}, data: init });
  win.fire('message', { source: win, data: init });
  win.fire('message', { source: parent, data: { ...init, html: ['<img src=x onerror=alert(1)>'] } });
  win.fire('message', { source: parent, data: { ...init, folo: 2 } });
  win.fire('message', { source: parent, data: { ...init, t: 'h' } });
  win.fire('message', { source: parent, data: null });
  assert.equal(win.written.length, 0);
  // 父页面发来的 init：写一次
  win.fire('message', { source: parent, data: init });
  assert.equal(win.opened, 1);
  assert.equal(win.written.length, 1);
  const doc = win.written[0];
  assert.ok(doc.includes('<body>' + init.html + '</body>'));
  assert.ok(doc.includes(':root{--bg:#fff;--text:#111;color-scheme:dark}BASE{}'));
  assert.match(doc, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'/);
  // 只接受一次
  win.fire('message', { source: parent, data: { ...init, html: '<p>second</p>' } });
  assert.equal(win.written.length, 1);

  // 被直接打开（不在框架里）时什么都不做
  const top = fakeWindow(null); top.parent = top;
  vm.runInNewContext(src[0], top);
  top.fire('load'); top.fire('message', { source: top, data: init });
  assert.equal(top.written.length, 0);

  // 写出来的文档里最先运行的脚本：报告高度、ready、错误，和以前的约定一样
  const boot = /<script>([\s\S]*?)<\/script>/.exec(doc)[1];
  assert.ok(doc.indexOf(boot) < doc.indexOf('<body>'), 'the reporting script runs before the widget');
  const got = [];
  const inner = fakeWindow({ postMessage: (m, origin) => got.push([m, origin]) });
  vm.runInNewContext(boot, inner);
  inner.fire('error', { message: 'x is not defined' });
  inner.fire('unhandledrejection', { reason: { message: 'nope' } });
  inner.fireDoc('DOMContentLoaded'); inner.fire('load');
  inner.onResize();
  assert.deepEqual(plain(got), [
    [{ t: 'error', msg: 'x is not defined', folo: 1 }, '*'],
    [{ t: 'error', msg: 'nope', folo: 1 }, '*'],
    [{ t: 'h', h: 124, folo: 1 }, '*'],
    [{ t: 'ready', folo: 1 }, '*'],
    [{ t: 'h', h: 124, folo: 1 }, '*'],
  ]);
});

test('page side of the widget protocol: mounts a sandboxed frame, posts init once to its own frame, never forwards widget text to the tutor', () => {
  const page = loadPage('zh');
  const html = '<div id="a"></div><script>1</script>';
  page.run(`
    var __acts = [], __posted = [], __frames = [];
    act = (a, x) => { __acts.push([a, x]); return Promise.resolve(true); };
    getComputedStyle = () => ({ getPropertyValue: v => ' val(' + v + ') ' });
    var __mkFrame = () => { const f = { attrs: {}, dataset: {}, style: {}, parentElement: { classList: { add: c => { f.cls = c; } } }, setAttribute(k, v) { this.attrs[k] = v; } }; f.contentWindow = { postMessage: (m, o) => __posted.push([m, o]) }; __frames.push(f); return f; };
    var __box = { dataset: {}, appendChild() {} };
    document.createElement = () => __mkFrame();
    document.querySelectorAll = sel => (sel === '.lwidget:not([data-m])' ? (__box.dataset.m ? [] : [__box]) : sel === '.lwidget iframe' ? __frames : []);
    D = { topic: { title: 'x' }, lessons: { kp: { widgetError: ${JSON.stringify(PAYLOADS[0])} } }, lesson: { kpId: 'kp', sections: [{ kind: 'concept', blocks: [{ type: 'widget', html: ${JSON.stringify(html)}, caption: 'Click.' }] }] } };
    U.view = 'learn'; U.lessonId = 'kp';
    mountWidgets(); mountWidgets();
  `);
  const frames = JSON.parse(page.run('JSON.stringify(__frames.map(f => ({ attrs: f.attrs, src: f.src, srcdoc: f.srcdoc, title: f.title, kp: f.dataset.kp })))'));
  assert.deepEqual(frames, [{ attrs: { sandbox: 'allow-scripts', referrerpolicy: 'no-referrer' }, src: '/widget.html', title: 'Click.', kp: 'kp' }]);
  assert.equal(page.run('__posted.length'), 0, 'nothing is posted before the host says it is ready');

  // 别的窗口发来的消息不理
  page.run("onWidgetMessage({ source: {}, data: { folo: 1, t: 'host' } }); onWidgetMessage({ source: {}, data: { folo: 1, t: 'error', msg: 'x' } });");
  assert.equal(page.run('__posted.length + __acts.length'), 0);
  // 自己的框架说"好了"：发一次 init，之后不再发
  page.run("{ const w = __frames[0].contentWindow; onWidgetMessage({ source: w, data: { folo: 1, t: 'host' } }); onWidgetMessage({ source: w, data: { folo: 1, t: 'host' } }); }");
  const posted = JSON.parse(page.run('JSON.stringify(__posted)'));
  assert.equal(posted.length, 1);
  assert.equal(posted[0][1], '*');
  assert.deepEqual({ ...posted[0][0], vars: undefined }, { folo: 1, t: 'init', html, vars: undefined, dark: false });
  assert.ok(posted[0][0].vars.startsWith('--bg:val(--bg);--surface:val(--surface)'));
  // 高度、ready、错误
  page.run("{ const w = __frames[0].contentWindow; onWidgetMessage({ source: w, data: { folo: 1, t: 'h', h: 5000 } }); onWidgetMessage({ source: w, data: { folo: 1, t: 'ready' } }); onWidgetMessage({ source: w, data: { folo: 1, t: 'error', msg: 'boom' } }); onWidgetMessage({ source: w, data: { folo: 1, t: 'error', msg: 'again' } }); }");
  assert.equal(page.run('__frames[0].style.height'), '640px');
  assert.equal(page.run('__frames[0].cls'), 'ready');
  assert.deepEqual(JSON.parse(page.run('JSON.stringify(__acts)')), [['reportWidgetError', { kpId: 'kp', message: 'boom' }]]);

  // 「让 Claude 重做」：发给 Claude 的是一句固定的话，里面没有小组件报的任何文字
  page.run('__acts = []; A.widgetredo();');
  const [[action, args]] = JSON.parse(page.run('JSON.stringify(__acts)'));
  assert.equal(action, 'requestLesson');
  assert.equal(args.kpId, 'kp');
  assert.equal(args.ask, 'The interactive widget in this lesson failed to run in the browser. Fix it, or replace it with a simpler widget or a diagram.');
  assert.ok(!args.ask.includes('boom') && !args.ask.includes('img'));
});
