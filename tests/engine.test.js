import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../server/engine.js';

const syllabus = { chapters: [
  { id: 'a', title: 'A', points: [{ id: 'a.1', title: 'one' }, { id: 'a.2', title: 'two' }, { id: 'a.3', title: 'three' }] },
  { id: 'b', title: 'B', points: [{ id: 'b.1', title: 'four' }, { id: 'b.2', title: 'five' }] },
] };
const valid = new Set(E.flattenPoints(syllabus).map(p => p.id));
const base = { stem: 's', kpIds: ['a.1'], explanation: { summary: 'because' } };

test('normalizeQuestion: single choice maps letters and validates', () => {
  const { q } = E.normalizeQuestion({ ...base, type: 'single', options: ['x', 'y', 'z'], answer: 'b' }, { validKpIds: valid });
  assert.deepEqual(q.answer, ['B']);
  assert.deepEqual(q.options.map(o => o.key), ['A', 'B', 'C']);
  assert.equal(q.difficulty, 3);
  assert.ok(E.normalizeQuestion({ ...base, type: 'single', options: ['x', 'y'], answer: 'D' }, { validKpIds: valid }).errors.length);
  assert.ok(E.normalizeQuestion({ ...base, type: 'single', options: ['x', 'y'], answer: ['A', 'B'] }, { validKpIds: valid }).errors.length);
});
test('normalizeQuestion: multiple, truefalse, short', () => {
  assert.deepEqual(E.normalizeQuestion({ ...base, type: 'multiple', options: ['x', 'y', 'z'], answer: ['C', 'A'] }, { validKpIds: valid }).q.answer, ['A', 'C']);
  const tf = E.normalizeQuestion({ ...base, type: 'truefalse', answer: false }, { validKpIds: valid }).q;
  assert.deepEqual(tf.answer, ['B']);
  assert.equal(tf.options.length, 2);
  const sh = E.normalizeQuestion({ ...base, type: 'short', reference: 'ref', rubric: ['p1', 'p2'] }, { validKpIds: valid }).q;
  assert.deepEqual(sh.rubric, ['p1', 'p2']);
  assert.ok(E.normalizeQuestion({ ...base, type: 'short' }, { validKpIds: valid }).errors.length);
});
test('normalizeQuestion: rejects unknown kp, missing explanation, bad type', () => {
  assert.match(E.normalizeQuestion({ ...base, type: 'truefalse', answer: true, kpIds: ['nope'] }, { validKpIds: valid }).errors.join(), /unknown kpIds/);
  assert.ok(E.normalizeQuestion({ stem: 's', kpIds: ['a.1'], type: 'truefalse', answer: true }, { validKpIds: valid }).errors.length);
  assert.ok(E.normalizeQuestion({ ...base, type: 'essay' }, { validKpIds: valid }).errors.length);
});
test('gradeObjective: multiple choice is all-or-nothing', () => {
  const q = { answer: ['A', 'C'] };
  assert.equal(E.gradeObjective(q, ['c', 'a']).correct, true);
  assert.equal(E.gradeObjective(q, ['A']).correct, false);
  assert.equal(E.gradeObjective(q, ['A', 'B', 'C']).score, 0);
});
test('updateMastery: EWMA and Leitner boxes', () => {
  let e = E.updateMastery(undefined, 1, '2026-11-11');
  assert.equal(e.m, 0.5); assert.equal(e.box, 1); assert.equal(e.nextReview, '2026-11-12');
  e = E.updateMastery(e, 1, '2026-11-12');
  assert.equal(e.m, 0.65); assert.equal(e.box, 2); assert.equal(e.nextReview, '2026-11-14');
  e = E.updateMastery(e, 0, '2026-11-14');
  assert.equal(e.box, 1); assert.ok(e.m < 0.5); assert.equal(e.nextReview, '2026-11-15');
  assert.equal(E.kpStatus(e), 'weak');
  assert.equal(E.kpStatus(undefined), 'new');
  let m = undefined; for (let i = 0; i < 4; i++) m = E.updateMastery(m, 1, '2026-11-11');
  assert.equal(E.kpStatus(m), 'mastered');
});
test('allocation: mixed splits 50/30/20 and redistributes empty pools', () => {
  const ctx = { syllabus, mastery: {}, plan: null, today: '2026-11-11' };
  let g = E.allocation({ mode: 'mixed', count: 10 }, ctx);
  assert.deepEqual(g.map(x => [x.kind, x.count]), [['new', 10]]); // 什么都没学过：全部是新知识点
  const mastery = {
    'a.1': { m: 0.9, attempts: 5, nextReview: '2026-11-10', lastSeen: '2026-11-09' },
    'a.2': { m: 0.3, attempts: 3, nextReview: '2026-11-20', lastSeen: '2026-11-10' },
  };
  g = E.allocation({ mode: 'mixed', count: 10 }, { ...ctx, mastery });
  assert.deepEqual(g.map(x => [x.kind, x.count]), [['new', 5], ['review', 3], ['weak', 2]]);
  assert.deepEqual(g[1].pointIds, ['a.1']);
  assert.deepEqual(g[2].pointIds, ['a.2']);
  assert.equal(g.reduce((s, x) => s + x.count, 0), 10);
  g = E.allocation({ mode: 'review', count: 6 }, { ...ctx, mastery });
  assert.deepEqual(g.map(x => [x.kind, x.count]), [['review', 6]]);
  g = E.allocation({ mode: 'mixed', count: 4, scope: 'pick', picks: ['b.2'] }, { ...ctx, mastery });
  assert.deepEqual(g.map(x => [x.kind, x.count, x.pointIds]), [['pick', 4, ['b.2']]]);
});
test('allocation: follows today\'s plan and catches up overdue points', () => {
  const plan = { schedule: [{ date: '2026-11-10', newPoints: ['a.1'] }, { date: '2026-11-11', newPoints: ['a.2'] }, { date: '2026-11-12', newPoints: ['a.3'] }] };
  const g = E.allocation({ mode: 'new', count: 5 }, { syllabus, mastery: {}, plan, today: '2026-11-11' });
  assert.deepEqual(g[0].pointIds.slice(0, 2), ['a.1', 'a.2']); // 先补落后的，再学今天的
  assert.equal(g[0].pointIds.length, 3);                        // 不足 3 个时顺延补齐
});
test('buildSchedule: spreads points over days', () => {
  const s = E.buildSchedule(syllabus, { mode: 'deadline', days: 3, dailyCount: 10, startDate: '2026-11-11' });
  assert.equal(s.length, 3);
  assert.equal(s[2].date, '2026-11-13');
  assert.deepEqual(s.flatMap(d => d.newPoints), ['a.1', 'a.2', 'a.3', 'b.1', 'b.2']);
  const d = E.buildSchedule(syllabus, { mode: 'daily', dailyCount: 14, startDate: '2026-11-11' });
  assert.equal(d.length, 3); // 每天 14 题 ≈ 2 个新知识点
});
test('normalizeSyllabus: generates unique ids', () => {
  const ch = E.normalizeSyllabus([{ title: '基础', points: ['变量', '变量', { id: 'x.y', title: 'Lists' }] }, { title: 'Functions', points: [{ title: 'Default args' }] }]);
  const ids = ch.flatMap(c => c.points.map(p => p.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ch[0].id, 'c1');
  assert.ok(ids.includes('x.y'));
  assert.ok(ids.includes('functions.default-args'));
  assert.throws(() => E.normalizeSyllabus([]));
});
test('sanitizeQuestion hides answers until revealed', () => {
  const q = { id: 'q01', stem: 's', answer: ['A'], explanation: { summary: 'x' }, reference: 'r', rubric: ['a'], hint: 'h' };
  const s = E.sanitizeQuestion(q, false);
  assert.equal(s.answer, undefined); assert.equal(s.explanation, undefined); assert.equal(s.reference, undefined);
  assert.deepEqual(E.sanitizeQuestion(q, true).answer, ['A']);
});
test('placementPoints samples evenly across the whole tree', () => {
  assert.deepEqual(E.placementPoints(syllabus, 3), ['a.1', 'a.3', 'b.2']);
  assert.deepEqual(E.placementPoints(syllabus, 10), ['a.1', 'a.2', 'a.3', 'b.1', 'b.2']);   // 知识点不够时全取
});

test('normalizeQuestion: a fenced code block in the stem is moved to code', () => {
  const tf = { ...base, type: 'truefalse', answer: true };
  let r = E.normalizeQuestion({ ...tf, stem: 'In the code below, `E` is printed.\n```python\nfor x in []:\n    break\nelse:\n    print("E")\n```' }, { validKpIds: valid });
  assert.equal(r.q.stem, 'In the code below, `E` is printed.');
  assert.equal(r.q.code, 'for x in []:\n    break\nelse:\n    print("E")');
  // fences around the code field are stripped
  r = E.normalizeQuestion({ ...tf, code: '```py\nprint(1)\n```' }, { validKpIds: valid });
  assert.equal(r.q.code, 'print(1)');
  // an explicit code field wins; two blocks stay in the stem (the page renders them)
  r = E.normalizeQuestion({ ...tf, stem: 'A\n```\nx\n```', code: 'y' }, { validKpIds: valid });
  assert.match(r.q.stem, /```/); assert.equal(r.q.code, 'y');
  r = E.normalizeQuestion({ ...tf, stem: 'A\n```\nx\n```\nB\n```\ny\n```' }, { validKpIds: valid });
  assert.match(r.q.stem, /```/); assert.equal(r.q.code, undefined);
});
