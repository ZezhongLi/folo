// 演示模式的英文讲义：和 demo-lesson.js 是同一份样例，文字是英文。
const SVG = `<svg viewBox="0 0 680 220" role="img">
<title>Two names for one list</title><desc>a and b point to the same list, so a change through b is visible through a.</desc>
<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M2 1L8 5L2 9" fill="none" stroke="context-stroke" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>
<text class="th" x="40" y="34">b = a</text><text class="ts" x="40" y="54">two names, one list</text>
<g class="c-accent"><rect x="60" y="80" width="70" height="40" rx="8"/><text class="th" x="95" y="100" text-anchor="middle" dominant-baseline="central">a</text></g>
<g class="c-accent"><rect x="60" y="150" width="70" height="40" rx="8"/><text class="th" x="95" y="170" text-anchor="middle" dominant-baseline="central">b</text></g>
<g class="c-gray"><rect x="220" y="114" width="110" height="42" rx="8"/><text class="t" x="275" y="135" text-anchor="middle" dominant-baseline="central">[1, 2, 3]</text></g>
<line class="arr" x1="132" y1="102" x2="214" y2="126" marker-end="url(#arrow)"/>
<line class="arr" x1="132" y1="168" x2="214" y2="144" marker-end="url(#arrow)"/>
<line class="leader" x1="350" y1="24" x2="350" y2="200"/>
<text class="th" x="380" y="34">b = a.copy()</text><text class="ts" x="380" y="54">two names, two lists</text>
<g class="c-ok"><rect x="400" y="80" width="70" height="40" rx="8"/><text class="th" x="435" y="100" text-anchor="middle" dominant-baseline="central">a</text></g>
<g class="c-ok"><rect x="400" y="150" width="70" height="40" rx="8"/><text class="th" x="435" y="170" text-anchor="middle" dominant-baseline="central">b</text></g>
<g class="c-gray"><rect x="530" y="80" width="110" height="40" rx="8"/><text class="t" x="585" y="100" text-anchor="middle" dominant-baseline="central">[1, 2, 3]</text></g>
<g class="c-gray"><rect x="530" y="150" width="110" height="40" rx="8"/><text class="t" x="585" y="170" text-anchor="middle" dominant-baseline="central">[1, 2, 3]</text></g>
<line class="arr" x1="472" y1="100" x2="524" y2="100" marker-end="url(#arrow)"/>
<line class="arr" x1="472" y1="170" x2="524" y2="170" marker-end="url(#arrow)"/>
</svg>`;

// 步进图：四个画面用同一个画布和同样的位置，只画每一步变化的部分。
const MARK = '<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M2 1L8 5L2 9" fill="none" stroke="context-stroke" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>';
const name = (n, y, cls) => `<g class="${cls}"><rect x="60" y="${y}" width="64" height="36" rx="8"/><text class="th" x="92" y="${y + 18}" text-anchor="middle" dominant-baseline="central">${n}</text></g>`;
const list = (txt, y, cls) => `<g class="${cls}"><rect x="260" y="${y}" width="150" height="36" rx="8"/><text class="t" x="335" y="${y + 18}" text-anchor="middle" dominant-baseline="central">${txt}</text></g>`;
const arrow = (y1, y2) => `<line class="arr" x1="126" y1="${y1}" x2="254" y2="${y2}" marker-end="url(#arrow)"/>`;
const frame = body => `<svg viewBox="0 0 680 190" role="img"><title>Names and lists</title><desc>Which list each name points to at this step.</desc>${MARK}<text class="ts" x="92" y="24" text-anchor="middle">Names</text><text class="ts" x="335" y="24" text-anchor="middle">List objects</text>${body}</svg>`;
const FRAMES = [
  frame(name('a', 40, 'c-accent') + list('[1, 2, 3]', 40, 'c-accent') + arrow(58, 58)),
  frame(name('a', 40, 'c-gray') + name('b', 90, 'c-accent') + list('[1, 2, 3]', 40, 'c-gray') + arrow(58, 58) + arrow(108, 66)),
  frame(name('a', 40, 'c-gray') + name('b', 90, 'c-gray') + list('[1, 2, 3, 4]', 40, 'c-warn') + arrow(58, 58) + arrow(108, 66)),
  frame(name('a', 40, 'c-gray') + name('b', 90, 'c-gray') + name('c', 140, 'c-accent') + list('[1, 2, 3, 4]', 40, 'c-gray') + list('[1, 2, 3]', 140, 'c-ok') + arrow(58, 58) + arrow(108, 66) + arrow(158, 158)),
];

// 交互小组件样例：切换"共享 / 拷贝"，往 b 里追加，看 a 变不变。
const WIDGET = `<div class="row">
  <button id="share" aria-pressed="true">b = a</button>
  <button id="copy" aria-pressed="false">b = a.copy()</button>
  <span class="grow"></span>
  <button id="add" class="primary">b.append(…)</button>
  <button id="reset">Reset</button>
</div>
<table style="margin-top:12px">
  <tr><th style="width:60px">Name</th><th>What it sees</th><th style="width:130px">Same object?</th></tr>
  <tr><td><code>a</code></td><td><code id="va"></code></td><td rowspan="2" id="same"></td></tr>
  <tr><td><code>b</code></td><td><code id="vb"></code></td></tr>
</table>
<div class="status" id="status"></div>
<script>
  var shared = true, a, b, n;
  var $ = function (id) { return document.getElementById(id); };
  function reset() { a = [1, 2, 3]; b = shared ? a : a.slice(); n = 4; say(shared ? 'b and a are two names for the same list.' : 'b is an independent copy of a.'); }
  function say(t) { $('status').textContent = t; draw(); }
  function draw() {
    $('va').textContent = '[' + a.join(', ') + ']'; $('vb').textContent = '[' + b.join(', ') + ']';
    $('same').innerHTML = a === b ? '<span class="chip bg-warn warn">a is b → True</span>' : '<span class="chip bg-ok ok">a is b → False</span>';
    $('share').setAttribute('aria-pressed', String(shared)); $('copy').setAttribute('aria-pressed', String(!shared));
  }
  $('share').onclick = function () { shared = true; reset(); };
  $('copy').onclick = function () { shared = false; reset(); };
  $('reset').onclick = reset;
  $('add').onclick = function () { b.push(n); say('Ran b.append(' + n + '): ' + (a === b ? 'a also gained ' + n + ', because there is only one list.' : 'only b changed; a is untouched.')); n++; };
  reset();
</script>`;

export function demoLessonEn(kpId, title) {
  return {
    kpId, title, minutes: 4,
    sections: [
      { kind: 'oneliner', text: 'In Python a variable is a **name** attached to an object. `b = a` copies nothing; it attaches a second name.', why: '"I changed one and the other changed too" is the most common surprise for people new to Python.' },
      { kind: 'concept', blocks: [
        { type: 'callout', tone: 'tip', text: 'Demo mode: every point shows this same sample lesson. With the real Claude connected, each point gets a lesson written for you.' },
                { type: 'text', text: 'An assignment binds the object on the right to the name on the left. When there is only one object, a change made through any of its names is seen through all of them.' },
        { type: 'diagram', svg: SVG, caption: 'Left: after b = a there is still one list. Right: only copy() makes a second one.' },
        { type: 'widget', html: WIDGET, caption: 'Pick how b is assigned, then press b.append(…) and watch whether a changes.', fallback: 'After b = a, changing b changes a. After b = a.copy(), it does not.' },
      ] },
      { kind: 'walkthrough', lang: 'python', verified: true, predict: true, output: '[1, 2, 3, 4]\n[1, 2, 3]',
        code: 'a = [1, 2, 3]\nb = a\nb.append(4)\nprint(a)\nc = a.copy()\nc.pop()\nprint(c)',
        steps: [
          { lines: [1], text: 'A list is created and the name `a` points to it.', svg: FRAMES[0] },
          { lines: [2], text: '`b = a` makes no new list; `b` points to the same object.', svg: FRAMES[1] },
          { lines: [3, 4], text: 'Appending through `b` shows up when `a` is printed.', svg: FRAMES[2] },
          { lines: [5, 6, 7], text: '`copy()` is what creates a new list; changing `c` leaves `a` alone.', svg: FRAMES[3] },
        ] },
      { kind: 'foryou', blocks: [
        { type: 'diagram', caption: 'If each name should change on its own, copy explicitly.', compare: {
          left: { title: 'Shared object', code: 'b = a\nb.append(4)   # a changed too', lang: 'python' },
          right: { title: 'Separate copies', code: 'b = a.copy()\nb.append(4)   # a is unchanged', lang: 'python' },
        } },
      ] },
      { kind: 'pitfalls', items: [
        { think: 'After `b = a`, `b` is a copy of `a`.', actually: 'They are two names for one object; `a is b` is True.', yours: true },
        { think: '`[[0] * 3] * 2` gives two independent rows.', actually: 'Both rows are the same inner list, so changing one changes the other.' },
      ] },
      { kind: 'cheatsheet', rows: [
        ['Share one object', '`b = a`'],
        ['Independent copy, one level deep', '`a.copy()`, `a[:]`, `list(a)`'],
        ['Independent copy of nested data', '`copy.deepcopy(a)`'],
        ['Check for the same object', '`a is b`'],
      ] },
      { kind: 'check', items: [
        { q: 'After `a = [1]; b = a; b += [2]`, what is `a`?', options: ['[1]', '[1, 2]'], answer: 1, why: '`+=` on a list changes it in place, and `a` and `b` are the same object.' },
      ] },
    ],
  };
}
