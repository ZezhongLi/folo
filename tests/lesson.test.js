// 讲义：结构校验、SVG 过滤、演示讲义。
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLesson, sanitizeSvg, checkWidget, lessonLength, SECTION_ORDER } from '../server/lesson.js';
import { demoLesson } from '../server/demo-lesson.js';

const valid = new Set(['a.1']);
const svg = '<svg viewBox="0 0 680 100"><rect class="box" x="40" y="20" width="100" height="40"/><text class="t" x="90" y="40">hi</text></svg>';
const base = () => ({ kpId: 'a.1', title: 'T', sections: [
  { kind: 'oneliner', text: 'One line.' },
  { kind: 'concept', blocks: [{ type: 'text', text: 'Body.' }, { type: 'diagram', svg, caption: 'A box.' }] },
] });

test('sanitizeSvg: keeps a plain drawing, strips sizing and namespaces', () => {
  const r = sanitizeSvg('<?xml version="1.0"?><!-- c --><svg xmlns="http://www.w3.org/2000/svg" width="900" height="50" viewBox="0 0 680 100"><g class="c-accent"><rect x="1" y="2" width="3" height="4" rx="8"/><text class="th" x="1" y="2">a &lt; b & c</text></g><line class="arr" x1="0" y1="0" x2="5" y2="5" marker-end="url(#arrow)"/></svg>');
  assert.equal(r.error, undefined);
  assert.match(r.svg, /^<svg viewBox="0 0 680 100">/);
  assert.ok(!/xmlns|width="900"|<!--/.test(r.svg));
  assert.match(r.svg, /a &lt; b &amp; c/);
  assert.match(r.svg, /marker-end="url\(#arrow\)"/);
});

test('sanitizeSvg: rejects scripts, handlers, links, styles, fixed colours and broken markup', () => {
  const bad = [
    '<svg viewBox="0 0 10 10"><script>alert(1)</script></svg>',
    '<svg viewBox="0 0 10 10"><foreignObject><div>x</div></foreignObject></svg>',
    '<svg viewBox="0 0 10 10"><rect onclick="x()" width="1" height="1"/></svg>',
    '<svg viewBox="0 0 10 10" onload="x()"><rect width="1" height="1"/></svg>',
    '<svg viewBox="0 0 10 10"><a href="javascript:x"><rect width="1" height="1"/></a></svg>',
    '<svg viewBox="0 0 10 10"><image href="http://x/y.png"/></svg>',
    '<svg viewBox="0 0 10 10"><rect style="fill:red" width="1" height="1"/></svg>',
    '<svg viewBox="0 0 10 10"><style>rect{fill:red}</style><rect width="1" height="1"/></svg>',
    '<svg viewBox="0 0 10 10"><rect fill="#ff0000" width="1" height="1"/></svg>',
    '<svg viewBox="0 0 10 10"><rect fill="url(http://x/#a)" width="1" height="1"/></svg>',
    '<svg viewBox="0 0 10 10"><g><rect width="1" height="1"/></svg>',
    '<svg><rect width="1" height="1"/></svg>',
    '<rect width="1" height="1"/>',
    '<svg viewBox="0 0 10 10"></svg>',
    '',
  ];
  for (const s of bad) assert.ok(sanitizeSvg(s).error, s);
  assert.equal(sanitizeSvg('<svg viewBox="0 0 10 10"><path d="M0 0L1 1" fill="none" stroke="currentColor"/></svg>').error, undefined);
});

test('normalizeLesson: accepts a minimal lesson and the demo lesson', () => {
  const r = normalizeLesson(base(), { validKpIds: valid });
  assert.deepEqual(r.errors, []);
  assert.equal(r.lesson.minutes, 4);
  assert.equal(r.lesson.sections[1].blocks[1].kind, 'svg');
  const d = normalizeLesson(demoLesson('a.1', 'Demo'), { validKpIds: valid });
  assert.deepEqual(d.errors, []);
  assert.deepEqual(d.lesson.sections.map(s => s.kind), SECTION_ORDER);
  assert.ok(lessonLength(d.lesson) > 100 && lessonLength(d.lesson) < 700);
});

test('normalizeLesson: enforces structure, order, a diagram and length limits', () => {
  const errs = f => { const l = base(); f(l); return normalizeLesson(l, { validKpIds: valid }).errors.join(' | '); };
  assert.match(errs(l => { l.kpId = 'zz'; }), /unknown kpId/);
  assert.match(errs(l => { l.sections.reverse(); }), /order/);
  assert.match(errs(l => { l.sections.push({ kind: 'concept', blocks: [{ type: 'text', text: 'x' }] }); }), /order/);
  assert.match(errs(l => { l.sections[1].blocks.pop(); }), /at least one diagram/);
  assert.match(errs(l => { l.sections[1].blocks[1].caption = ''; }), /caption/);
  assert.match(errs(l => { l.sections[1].blocks[1].svg = '<svg viewBox="0 0 1 1"><script/></svg>'; }), /not allowed/);
  assert.match(errs(l => { l.sections[1].blocks[0].text = 'x'.repeat(900); }), /too long/);
  assert.match(errs(l => { l.sections.shift(); }), /oneliner/);
  assert.match(errs(l => { l.sections.push({ kind: 'walkthrough', code: 'a\nb', steps: [{ lines: [1], text: 'only one' }] }); }), /2–8 steps/);
  assert.match(errs(l => { l.sections.push({ kind: 'check', items: [{ q: 'q', options: ['a', 'b'], answer: 5, why: 'w' }] }); }), /0-based index/);
  assert.match(errs(l => { l.sections.push({ kind: 'nope' }); }), /kind must be one of/);
});

test('normalizeLesson: compare diagrams count as the diagram; your own pitfalls come first; code fences are stripped', () => {
  const l = base();
  l.sections[1].blocks[1] = { type: 'diagram', caption: 'Side by side.', compare: { left: { title: 'A', code: 'x = 1' }, right: { title: 'B', points: ['p'] } } };
  l.sections[1].blocks.push({ type: 'code', code: '```py\nprint(1)\n```' });
  l.sections.push({ kind: 'pitfalls', items: [{ think: 't1', actually: 'a1' }, { think: 't2', actually: 'a2', yours: true }] });
  const r = normalizeLesson(l, { validKpIds: valid });
  assert.deepEqual(r.errors, []);
  assert.equal(r.lesson.sections[1].blocks[1].kind, 'compare');
  assert.equal(r.lesson.sections[1].blocks[2].code, 'print(1)');
  assert.equal(r.lesson.sections[2].items[0].think, 't2');
});

test('walkthrough step drawings: sanitised, same viewBox, first step required, count as the diagram', () => {
  const f = (vb = '0 0 680 100', extra = '') => `<svg viewBox="${vb}"><rect class="box" x="40" y="20" width="100" height="40"${extra}/></svg>`;
  const mk = steps => { const l = base(); l.sections[1].blocks.pop(); l.sections.push({ kind: 'walkthrough', code: 'a = 1\nb = a', output: '1', predict: true, steps }); return normalizeLesson(l, { validKpIds: valid }); };
  let r = mk([{ lines: [1], text: 'one', svg: f() }, { lines: [2], text: 'two' }, { lines: [2], text: 'three', svg: f() }]);
  assert.deepEqual(r.errors, []);   // no concept diagram needed when the walkthrough has frames
  const w = r.lesson.sections[2];
  assert.match(w.steps[0].svg, /^<svg viewBox="0 0 680 100">/);
  assert.equal(w.steps[1].svg, undefined);
  assert.equal(w.predict, true);
  assert.match(mk([{ lines: [1], text: 'one', svg: f() }, { lines: [2], text: 'two', svg: f('0 0 680 200') }]).errors.join(' '), /same viewBox/);
  assert.match(mk([{ lines: [1], text: 'one' }, { lines: [2], text: 'two', svg: f() }]).errors.join(' '), /first step needs one/);
  assert.match(mk([{ lines: [1], text: 'one', svg: f(undefined, ' onclick="x"') }, { lines: [2], text: 'two' }]).errors.join(' '), /not allowed/);
  assert.match(mk([{ lines: [1], text: 'one' }, { lines: [2], text: 'two' }]).errors.join(' '), /at least one diagram/);
  const d = normalizeLesson(demoLesson('a.1', 'Demo'), { validKpIds: valid });
  assert.equal(d.lesson.sections.find(x => x.kind === 'walkthrough').steps.filter(x => x.svg).length, 4);
});

test('widgets: self-contained fragments pass; network, escapes, external files and fixed colours are rejected', () => {
  const ok = '<div class="row"><button id="b">go</button></div><div class="status" id="s"></div><style>#add{color:var(--accent)}</style><script>var parent = { x: 1 }; document.getElementById("b").onclick = function () { document.querySelector("#s").textContent = parent.x; };</script>';
  assert.equal(checkWidget(ok).html, ok);
  const bad = [
    '<div>no script</div>',
    '<html><body><script>1</script></body></html>',
    '<script src="https://cdn.example.com/x.js"></script>',
    '<img src="//example.com/a.png"><script>1</script>',
    '<link rel="stylesheet" href="a.css"><script>1</script>',
    '<iframe></iframe><script>1</script>',
    '<form><input></form><script>1</script>',
    '<script>fetch("/api/state")</script>',
    '<script>new XMLHttpRequest()</script>',
    '<script>new WebSocket("ws://x")</script>',
    '<script>eval("1")</script>',
    '<script>new Function("return 1")()</script>',
    '<script>localStorage.setItem("a", 1)</script>',
    '<script>window.parent.document.title = "x"</script>',
    '<script>location.href = "https://example.com"</script>',
    '<script>alert(1)</script>',
    '<style>.a{color:#ff0000}</style><script>1</script>',
    '<div style="background: rgb(1,2,3)"></div><script>1</script>',
    '<style>@import "x.css";</style><script>1</script>',
    '<script>' + 'x'.repeat(31000) + '</script>',
  ];
  for (const h of bad) assert.ok(checkWidget(h).error, h.slice(0, 60));
});

test('widgets in a lesson: need caption and fallback, count as the diagram, one per lesson', () => {
  const w = { type: 'widget', html: '<div id="a"></div><script>document.getElementById("a").textContent = 1;</script>', caption: 'Click it.', fallback: 'It shows 1.' };
  const mk = f => { const l = base(); l.sections[1].blocks.pop(); f(l.sections[1].blocks); return normalizeLesson(l, { validKpIds: valid }); };
  const r = mk(b => b.push({ ...w }));
  assert.deepEqual(r.errors, []);
  assert.equal(r.lesson.sections[1].blocks[1].type, 'widget');
  assert.match(mk(b => b.push({ ...w, caption: '' })).errors.join(' '), /caption/);
  assert.match(mk(b => b.push({ ...w, fallback: '' })).errors.join(' '), /fallback/);
  assert.match(mk(b => b.push({ ...w, html: '<script>fetch("x")</script>' })).errors.join(' '), /no network access/);
  assert.match(mk(b => b.push({ ...w }, { ...w })).errors.join(' '), /at most one/);
  const d = normalizeLesson(demoLesson('a.1', 'Demo'), { validKpIds: valid });
  assert.deepEqual(d.errors, []);
  assert.ok(lessonLength(d.lesson) < 700);   // widget code does not count towards the reading length
});
