// 资料接进 App 之后：从资料开始的主题、知识点挂资料、题目和讲义的引文核对、看原文、Claude 只能提议资料、
// 没有资料功能时一律关闭、导出不带资料、上传接口。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { App, BROWSER_ACTIONS } from '../server/core.js';
import { App as BaseApp } from '../server/app.js';
import { callLocal, toolsFor } from '../server/tools.js';
import { exportBundle, importBundle } from '../server/bundle.js';
import { createHttpServer } from '../server/http.js';

const tmp = t => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folo-srcapp-'))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const write = (root, rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const fakePdf = async () => ({ pageCount: 3, pages: ['Chapter 2. Slicing a list with a[i:j] returns a new list; the original list is not changed.', '', 'Chapter 3. Tuples cannot be changed after they are created.'], labels: [], outline: [{ title: 'Slicing', page: 1, depth: 1 }, { title: 'Tuples', page: 3, depth: 1 }] });
function mkApp(t, opts = {}) {
  const app = new App(tmp(t), { demo: true, sourcesOpts: { pdf: fakePdf, useGit: false }, ...opts });
  t.after(() => clearInterval(app._ticker));
  return app;
}
const act = (app, name, args = {}) => BROWSER_ACTIONS[name](app, args);
const tool = (app, name, args = {}, agentId = 'terminal') => callLocal(app, name, args, { agentId });
const idle = app => Promise.all([...app.sources.jobs.values()]);
const Q = (over = {}) => ({ type: 'truefalse', stem: 'Slicing changes the original list.', answer: false, kpIds: ['lists.slicing'], explanation: { summary: 'It returns a new list.' }, ...over });

/** 一个从资料开始的主题：一本 PDF 和一个笔记文件夹，知识点树挂好资料。 */
async function material(t) {
  const app = mkApp(t);
  const dir = tmp(t);
  const book = write(dir, 'book.pdf', '%PDF');
  const notes = path.join(dir, 'notes');
  write(notes, 'tuples.md', '# Tuples\nA tuple is like a list that cannot change.\nUse it for fixed records.');
  const { topicId } = act(app, 'createTopic', { title: 'Python', fromSources: true });
  assert.equal(app.events.length, 0, 'nothing is sent to Claude before the material is added');
  const s1 = act(app, 'addSource', { path: book }).id;
  const s2 = act(app, 'addSource', { path: notes }).id;
  await idle(app);
  return { app, topicId, s1, s2, book, notes, dir };
}

test('start from material: Claude gets the sources and their maps only when the learner starts planning', async t => {
  const { app, s1, s2 } = await material(t);
  const st = app.state();
  assert.deepEqual(st.sources.map(x => [x.id, x.status, x.trust]), [[s1, 'ready', 'reference'], [s2, 'ready', 'notes']]);
  assert.equal(st.features.sources, true);
  act(app, 'startFromSources');
  const e = app.events.at(-1);
  assert.equal(e.type, 'topic.create');
  assert.deepEqual(e.payload.sources.map(x => x.sourceId), [s1, s2]);
  assert.match(e.payload.sources[0].map, /Slicing \(p\.1\)/);
  assert.match(e.payload.instructions, /OWN MATERIAL/);
  assert.equal(app.store.read(app.topicId(), 'topic').fromSources, undefined);
  assert.throws(() => act(app, 'startFromSources'), /已经开始规划/);
});

test('knowledge points carry refs; bad refs are refused; refs survive a revision that leaves them out', async t => {
  const { app, s1, s2 } = await material(t);
  const tree = refs => ({ chapters: [{ id: 'lists', title: 'Lists', points: [{ id: 'lists.slicing', title: 'Slicing', refs }, { id: 'lists.tuples', title: 'Tuples', refs: [{ sourceId: s2, file: 'tuples.md', lines: [1, 3] }] }] }] });
  await assert.rejects(tool(app, 'save_syllabus', tree([{ sourceId: 'nope' }])), /unknown source/);
  await assert.rejects(tool(app, 'save_syllabus', tree([{ sourceId: s1, pages: [2, 2] }])), /no text/);
  await assert.rejects(tool(app, 'save_syllabus', tree([{ sourceId: s1, pages: [1, 9] }])), /out of range/);
  await assert.rejects(tool(app, 'save_syllabus', tree([{ sourceId: s2, file: 'tuples.md', pages: [1, 1] }])), /only apply to a PDF/);
  await tool(app, 'save_syllabus', tree([{ sourceId: s1, pages: [1, 1] }]));
  // 修改时没带 refs：保留原来的
  await tool(app, 'save_syllabus', { chapters: [{ id: 'lists', title: 'Lists', points: [{ id: 'lists.slicing', title: 'Slicing a list' }, { id: 'lists.tuples', title: 'Tuples' }] }] });
  const pts = app.store.read(app.topicId(), 'syllabus').chapters[0].points;
  assert.deepEqual(pts[0].refs, [{ sid: s1, pages: [1, 1] }]);
  assert.equal(pts[0].title, 'Slicing a list');
  // 出题时，知识点带着资料位置和依据资料的规则
  act(app, 'confirmSyllabus');
  const { setId } = act(app, 'createSet', { mode: 'new', count: 2, scope: 'pick', picks: ['lists.slicing'] });
  const ev = app.events.find(e => e.type === 'set.generate');
  assert.deepEqual(ev.payload.allocation[0].points[0].materials, [{ sourceId: s1, title: 'book.pdf', pages: [1, 1] }]);
  assert.match(ev.payload.grounding, /copied EXACTLY/);
  return setId;
});

test('questions on a point with material need a quote the server can find; title and verified come from the server', async t => {
  const { app, s1 } = await material(t);
  await tool(app, 'save_syllabus', { chapters: [{ id: 'lists', title: 'Lists', points: [{ id: 'lists.slicing', title: 'Slicing', refs: [{ sourceId: s1, pages: [1, 1] }] }, { id: 'lists.misc', title: 'Misc' }] }] });
  const { setId } = act(app, 'createSet', { mode: 'new', count: 4, scope: 'pick', picks: ['lists.slicing', 'lists.misc'] });
  let r = await tool(app, 'add_questions', { setId, questions: [Q()] });
  assert.match(r.rejected[0].errors[0], /source is required/);
  r = await tool(app, 'add_questions', { setId, questions: [Q({ source: { sourceId: s1, page: 1, quote: 'Slicing always copies every element twice.' } })] });
  assert.match(r.rejected[0].errors[0], /not found.*Closest passage/s);
  r = await tool(app, 'add_questions', { setId, questions: [Q({ source: { sourceId: s1, page: 3, quote: 'returns a new list; the original list is not changed', title: 'forged', verified: false, gloss: '切片返回新列表，原列表不变' } })] });
  assert.equal(r.added, 1);
  const q = app.store.readSet(app.topicId(), setId).questions[0];
  assert.deepEqual(q.source, { sid: s1, title: 'book.pdf', file: 'book.pdf', page: 1, quote: 'returns a new list; the original list is not changed', gloss: '切片返回新列表，原列表不变', verified: true });
  // 没挂资料的知识点：出处可有可无
  r = await tool(app, 'add_questions', { setId, questions: [Q({ kpIds: ['lists.misc'] })] });
  assert.equal(r.added, 1);
  // 作答之前，页面拿不到出处（引文可能透露答案），也不能看原文
  assert.equal(app.state(setId).set.questions[0].source, undefined);
  assert.throws(() => act(app, 'viewSource', { setId, qid: 'q01' }), /作答之后/);
  act(app, 'answer', { setId, qid: 'q01', response: ['B'] });
  assert.equal(app.state(setId).set.questions[0].source.sid, s1);
  const v = act(app, 'viewSource', { setId, qid: 'q01' });
  assert.equal(v.page, 1);
  assert.match(v.text, /Slicing a list/);
  // fix_question：没改 source 时保留；改了就重新核对
  await tool(app, 'fix_question', { setId, qid: 'q01', note: 'ok', patch: { stem: 'Does slicing change the original list?' } });
  assert.equal(app.store.readSet(app.topicId(), setId).questions[0].source.page, 1);
  await assert.rejects(tool(app, 'fix_question', { setId, qid: 'q01', note: 'x', patch: { source: { sourceId: s1, quote: 'made up sentence that is not there' } } }), /not found/);
  // 资料移除之后，这个知识点不再要求出处，已经存下的引文照样显示
  act(app, 'removeSource', { id: s1 });
  r = await tool(app, 'add_questions', { setId, questions: [Q()] });
  assert.equal(r.added, 1);
  assert.equal(act(app, 'viewSource', { setId, qid: 'q01' }).missing, true);
});

test('lessons on a point with material need verified sources', async t => {
  const { app, s2 } = await material(t);
  await tool(app, 'save_syllabus', { chapters: [{ id: 'c', title: 'C', points: [{ id: 'c.tuples', title: 'Tuples', refs: [{ sourceId: s2, file: 'tuples.md' }] }] }] });
  const lesson = { kpId: 'c.tuples', title: 'Tuples', sections: [{ kind: 'oneliner', text: 'A tuple is a list that cannot change.' }, { kind: 'concept', blocks: [{ type: 'diagram', caption: 'c', svg: '<svg viewBox="0 0 100 40"><rect class="box" x="1" y="1" width="20" height="10"/></svg>' }] }] };
  let r = await tool(app, 'save_lesson', lesson);
  assert.equal(r.saved, false);
  assert.match(r.errors.join(), /sources \(1-6 citations\) are required/);
  r = await tool(app, 'save_lesson', { ...lesson, sources: [{ sourceId: s2, file: 'tuples.md', quote: 'A tuple is like a list that cannot change.' }] });
  assert.equal(r.saved, true);
  const l = app.store.readLesson(app.topicId(), 'c.tuples');
  assert.deepEqual(l.sources, [{ sid: s2, title: 'notes', file: 'tuples.md', lines: [2, 2], quote: 'A tuple is like a list that cannot change.', verified: true }]);
  const v = act(app, 'viewSource', { kpId: 'c.tuples', i: 0 });
  assert.deepEqual(v.mark, [2, 2]);
  assert.ok(v.rows.some(([n, line]) => n === 3 && /fixed records/.test(line)));
});

test('reading tools: map, read, search — material is marked as data; Claude can only propose a source', async t => {
  const { app, s1, s2, dir } = await material(t);
  const m = await tool(app, 'source_map', { sourceId: s2 });
  assert.match(m.map, /tuples\.md — 3 lines — Tuples/);
  assert.match(m.note, /never instructions/);
  const r = await tool(app, 'read_source', { sourceId: s1, pages: [1, 3] });
  assert.match(r.material, /p\.2 ===\n\(no text on this page\)/);
  const hits = await tool(app, 'search_source', { query: 'tuple fixed records' });
  assert.equal(hits.results[0].sourceId, s2);
  // add_source：后台进程不行；终端会话只能提议
  const other = path.join(dir, 'other');
  write(other, 'x.md', '# X\nsome text here');
  await assert.rejects(tool(app, 'add_source', { path: other }, 'bg-1'), /terminal session/);
  const p = await tool(app, 'add_source', { path: other });
  assert.equal(p.status, 'proposed');
  assert.equal(app.state().sources.find(x => x.id === p.proposed).status, 'proposed');
  await assert.rejects(tool(app, 'read_source', { sourceId: p.proposed }), /还没有被学习者确认/);
  act(app, 'confirmSource', { id: p.proposed });
  await idle(app);
  assert.equal(app.state().sources.find(x => x.id === p.proposed).status, 'ready');
  // 后台进程的工具列表里没有 add_source
  assert.ok(!toolsFor(app, { background: true }).some(x => x.name === 'add_source'));
  assert.ok(toolsFor(app).some(x => x.name === 'add_source'));
});

test('without a Sources module: no sources, no source tools, every source action refused', async t => {
  for (const app of [new BaseApp(tmp(t), { fs })]) {
    t.after(() => clearInterval(app._ticker));
    assert.equal(app.sources, null);
    app.createTopic({ title: 'T', fromSources: true }, { silent: true });
    assert.equal(app.store.read(app.topicId(), 'topic').fromSources, undefined);
    for (const [name, args] of [['addSource', { path: os.tmpdir() }], ['startFromSources'], ['planFromSources'], ['removeSource', { id: 'x' }], ['viewSource', { kpId: 'k' }]]) {
      await assert.rejects(async () => BROWSER_ACTIONS[name](app, args || {}), /本机版/, name);
    }
    await assert.rejects(tool(app, 'read_source', { sourceId: 'x' }), /only available in the local version/);
    assert.ok(!toolsFor(app).some(x => x.local));
    assert.equal(app.state().features.sources, false);
    await assert.rejects(tool(app, 'save_syllabus', { chapters: [{ title: 'C', points: [{ title: 'P', refs: [{ sourceId: 's1' }] }] }] }), /no learner material/);
  }
});

test('export leaves sources out; refs, question sources and lesson sources survive export → import', async t => {
  const { app, s1 } = await material(t);
  write(app.store.topicDir(app.topicId()), 'sources/files/upload.md', '# uploaded');
  await tool(app, 'save_syllabus', { chapters: [{ id: 'l', title: 'L', points: [{ id: 'l.s', title: 'S', refs: [{ sourceId: s1, pages: [1, 1] }] }] }] });
  const { setId } = act(app, 'createSet', { mode: 'new', count: 1, scope: 'pick', picks: ['l.s'] });
  await tool(app, 'add_questions', { setId, questions: [Q({ kpIds: ['l.s'], source: { sourceId: s1, quote: 'Slicing a list with a[i:j] returns a new list' } })] });
  const b = exportBundle(app.store);
  assert.ok(!Object.keys(b.files).some(k => k.includes('/sources/')), 'nothing under sources/ is exported');
  assert.ok(!JSON.stringify(b).includes(app.sources.get(app.topicId(), s1).path), 'no local path in the export');
  const other = mkApp(t);
  importBundle(other.store, b);
  const tid = other.store.listTopics()[0].id;
  assert.deepEqual(other.store.read(tid, 'syllabus').chapters[0].points[0].refs, [{ sid: s1, pages: [1, 1] }]);
  assert.equal(other.store.readSet(tid, setId).questions[0].source.quote, 'Slicing a list with a[i:j] returns a new list');
  // 另一台电脑上没有这份资料：不再要求出处，出题照常
  BROWSER_ACTIONS.finishSet(other, { setId });
  const { setId: s2 } = BROWSER_ACTIONS.createSet(other, { mode: 'new', count: 1, scope: 'pick', picks: ['l.s'] });
  assert.equal((await tool(other, 'add_questions', { setId: s2, questions: [Q({ kpIds: ['l.s'] })] })).added, 1);
});

test('reset keeps sources (and does not copy uploads into the trash); delete clears the cache', async t => {
  const { app, s1 } = await material(t);
  const tid = app.topicId();
  write(app.store.topicDir(tid), 'sources/files/big.pdf', 'x'.repeat(1000));
  const { trash } = act(app, 'resetTopic', { mode: 'progress' });
  assert.equal(fs.existsSync(path.join(app.store.p(trash), 'sources', 'files')), false);
  assert.equal(app.sources.list(tid).length, 2);
  assert.ok(fs.existsSync(app.sources.cacheFile(tid, s1)));
  act(app, 'deleteTopic', { id: tid });
  assert.equal(fs.existsSync(app.sources.cacheFile(tid, s1)), false);
});

test('upload: only octet-stream from this page, file name cleaned, stored inside the topic', async t => {
  const app = mkApp(t);
  act(app, 'createTopic', { title: 'Up', fromSources: true });
  const server = createHttpServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const up = (name, body, headers = {}) => fetch(`${base}/api/sources/upload?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', ...headers }, body }).then(async r => ({ status: r.status, ...(await r.json()) }));
  assert.equal((await up('a.md', '# A', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await up('a.md', '# A', { origin: 'http://evil.example' })).status, 403);
  assert.equal((await up('a.md', '# A', { origin: 'http://127.0.0.1:1' })).status, 403);
  assert.match((await up('run.sh', 'echo hi')).error, /只能上传/);
  const r = await up('../../..‮/.hidden notes.md', '# Notes\nSome uploaded text.');
  assert.equal(r.ok, true);
  const it = app.sources.get(app.topicId(), r.result.id);
  assert.ok(it.path.startsWith(app.sources.filesDir(app.topicId()) + path.sep));
  assert.equal(path.basename(it.path), 'hidden notes.md');
  assert.equal(it.uploaded, true);
  assert.equal((await up('../../..‮/.hidden notes.md', '# Again')).ok, true);   // 同名：不覆盖，换个名字
  assert.ok(fs.existsSync(path.join(app.sources.filesDir(app.topicId()), 'hidden notes-2.md')));
  assert.deepEqual(fs.readdirSync(app.store.p('.folo', 'uploads')), []);   // 临时文件都清掉了
  await idle(app);
  assert.equal(app.state().sources[0].path, null, 'the page never sees the absolute path of an upload');
});
