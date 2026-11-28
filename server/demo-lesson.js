// 演示模式用的固定讲义：不管点开哪个知识点，都用这一份样例把讲义页的各种小节和图示走一遍。
const SVG = `<svg viewBox="0 0 680 220" role="img">
<title>两个名字指向同一个列表</title><desc>a 和 b 都指向同一个列表对象，通过 b 修改，a 也看得到。</desc>
<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M2 1L8 5L2 9" fill="none" stroke="context-stroke" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>
<text class="th" x="40" y="34">b = a</text><text class="ts" x="40" y="54">两个名字，一个列表</text>
<g class="c-accent"><rect x="60" y="80" width="70" height="40" rx="8"/><text class="th" x="95" y="100" text-anchor="middle" dominant-baseline="central">a</text></g>
<g class="c-accent"><rect x="60" y="150" width="70" height="40" rx="8"/><text class="th" x="95" y="170" text-anchor="middle" dominant-baseline="central">b</text></g>
<g class="c-gray"><rect x="220" y="114" width="110" height="42" rx="8"/><text class="t" x="275" y="135" text-anchor="middle" dominant-baseline="central">[1, 2, 3]</text></g>
<line class="arr" x1="132" y1="102" x2="214" y2="126" marker-end="url(#arrow)"/>
<line class="arr" x1="132" y1="168" x2="214" y2="144" marker-end="url(#arrow)"/>
<line class="leader" x1="350" y1="24" x2="350" y2="200"/>
<text class="th" x="380" y="34">b = a.copy()</text><text class="ts" x="380" y="54">两个名字，两个列表</text>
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
const frame = body => `<svg viewBox="0 0 680 190" role="img"><title>名字和列表</title><desc>执行到这一步时，各个名字指向哪个列表。</desc>${MARK}<text class="ts" x="92" y="24" text-anchor="middle">名字</text><text class="ts" x="335" y="24" text-anchor="middle">列表对象</text>${body}</svg>`;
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
  <button id="reset">重置</button>
</div>
<table style="margin-top:12px">
  <tr><th style="width:60px">名字</th><th>看到的内容</th><th style="width:110px">是同一个对象？</th></tr>
  <tr><td><code>a</code></td><td><code id="va"></code></td><td rowspan="2" id="same"></td></tr>
  <tr><td><code>b</code></td><td><code id="vb"></code></td></tr>
</table>
<div class="status" id="status"></div>
<script>
  var shared = true, a, b, n;
  var $ = function (id) { return document.getElementById(id); };
  function reset() { a = [1, 2, 3]; b = shared ? a : a.slice(); n = 4; say(shared ? 'b 和 a 是同一个列表的两个名字。' : 'b 是 a 的一份独立拷贝。'); }
  function say(t) { $('status').textContent = t; draw(); }
  function draw() {
    $('va').textContent = '[' + a.join(', ') + ']'; $('vb').textContent = '[' + b.join(', ') + ']';
    $('same').innerHTML = a === b ? '<span class="chip bg-warn warn">a is b → True</span>' : '<span class="chip bg-ok ok">a is b → False</span>';
    $('share').setAttribute('aria-pressed', String(shared)); $('copy').setAttribute('aria-pressed', String(!shared));
  }
  $('share').onclick = function () { shared = true; reset(); };
  $('copy').onclick = function () { shared = false; reset(); };
  $('reset').onclick = reset;
  $('add').onclick = function () { b.push(n); say('执行 b.append(' + n + ')：' + (a === b ? 'a 也多了一个 ' + n + '，因为只有一个列表。' : '只有 b 变了，a 还是原样。')); n++; };
  reset();
</script>`;

export function demoLesson(kpId, title) {
  return {
    kpId, title, minutes: 4,
    sections: [
      { kind: 'oneliner', text: '在 Python 里，变量是贴在对象上的**名字**；`b = a` 不会复制，只是多贴一个名字。', why: '改了一个、另一个也跟着变，是初学者最常见的困惑。' },
      { kind: 'concept', blocks: [
        { type: 'callout', tone: 'tip', text: '演示模式：不管点开哪个知识点，都会显示这份样例讲义。连接真实的 Claude 后，每个知识点会有为你写的内容。' },
        { type: 'text', text: '赋值语句把右边的对象绑定到左边的名字上。对象只有一个时，通过任何一个名字修改它，所有名字看到的都是修改后的结果。' },
        { type: 'diagram', svg: SVG, caption: '左：b = a 之后只有一个列表；右：copy() 之后才有两个。' },
        { type: 'widget', html: WIDGET, caption: '先选一种赋值方式，再点 b.append(…)，看 a 会不会跟着变。', fallback: 'b = a 之后改 b，a 也会变；b = a.copy() 之后改 b，a 不变。' },
      ] },
      { kind: 'walkthrough', lang: 'python', verified: true, predict: true, output: '[1, 2, 3, 4]\n[1, 2, 3]',
        code: 'a = [1, 2, 3]\nb = a\nb.append(4)\nprint(a)\nc = a.copy()\nc.pop()\nprint(c)',
        steps: [
          { lines: [1], text: '创建一个列表，名字 `a` 指向它。', svg: FRAMES[0] },
          { lines: [2], text: '`b = a` 没有新列表，`b` 指向同一个对象。', svg: FRAMES[1] },
          { lines: [3, 4], text: '通过 `b` 追加，`a` 打印出来也多了一个 4。', svg: FRAMES[2] },
          { lines: [5, 6, 7], text: '`copy()` 才创建新列表，改 `c` 不影响 `a`。', svg: FRAMES[3] },
        ] },
      { kind: 'foryou', blocks: [
        { type: 'diagram', caption: '想要"各改各的"，就得显式复制。', compare: {
          left: { title: '共享同一个对象', code: 'b = a\nb.append(4)   # a 也变了', lang: 'python' },
          right: { title: '各自一份', code: 'b = a.copy()\nb.append(4)   # a 不变', lang: 'python' },
        } },
      ] },
      { kind: 'pitfalls', items: [
        { think: '`b = a` 之后 `b` 是 `a` 的一份拷贝。', actually: '它们是同一个对象的两个名字，`a is b` 为 True。', yours: true },
        { think: '`[[0] * 3] * 2` 得到两行独立的列表。', actually: '两行是同一个内层列表，改一行另一行也变。' },
      ] },
      { kind: 'cheatsheet', rows: [
        ['想共享', '`b = a`'],
        ['想要独立的一层拷贝', '`a.copy()`、`a[:]`、`list(a)`'],
        ['嵌套结构也要独立', '`copy.deepcopy(a)`'],
        ['判断是不是同一个对象', '`a is b`'],
      ] },
      { kind: 'check', items: [
        { q: '`a = [1]; b = a; b += [2]` 之后，`a` 是什么？', options: ['[1]', '[1, 2]'], answer: 1, why: '列表的 `+=` 是原地修改，`a` 和 `b` 是同一个对象。' },
      ] },
    ],
  };
}
