// 页面里的小型 Markdown 渲染器（web/app.js 的 fmt / md）：Claude 写的题干、讲解、讲义、聊天都经过它。
// 这里固定的是"Claude 常写、以前会原样露出符号"的写法，以及不该被误伤的写法。
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './fixtures/page-harness.mjs';

const page = loadPage('zh');
const fmt = s => page.run(`fmt(${JSON.stringify(s)})`);
const md = s => page.run(`D = { topic: { title: 'x' } }; md(${JSON.stringify(s)})`);

test('行内：斜体、粗体、删除线，可以互相嵌套，也可以包含行内代码', () => {
  assert.equal(fmt('a list of *who may put this target in their `deps`*. The check'), 'a list of <em>who may put this target in their <code>deps</code></em>. The check');
  assert.equal(fmt('**粗体**和*斜体*'), '<strong>粗体</strong>和<em>斜体</em>');
  assert.equal(fmt('**a *b* c**'), '<strong>a <em>b</em> c</strong>');
  assert.equal(fmt('*a **b** c*'), '<em>a <strong>b</strong> c</em>');
  assert.equal(fmt('***又粗又斜***'), '<strong><em>又粗又斜</em></strong>');
  assert.equal(fmt('**用 `x` 调用**'), '<strong>用 <code>x</code> 调用</strong>');
  assert.equal(fmt('~~旧说法~~'), '<del>旧说法</del>');
});

test('行内：不该变成强调的星号和下划线保持原样', () => {
  assert.equal(fmt('`a*b*c` 和 `**kwargs`'), '<code>a*b*c</code> 和 <code>**kwargs</code>');
  assert.equal(fmt('2 * 3 * 4'), '2 * 3 * 4');
  assert.equal(fmt('a*b*c'), 'a*b*c');
  assert.equal(fmt('snake_case_name 和 __init__ 和 _private_'), 'snake_case_name 和 __init__ 和 _private_');
  assert.equal(fmt('字面的 \\*星号\\* 和 \\_'), '字面的 *星号* 和 _');
});

test('行内：只有 http(s) 链接变成链接，内容照样转义', () => {
  assert.equal(fmt('见 [文档](https://example.com/a_b?x=1&y=2)'), '见 <a href="https://example.com/a_b?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">文档</a>');
  assert.equal(fmt('[x](javascript:alert(1))'), '[x](javascript:alert(1))');
  assert.equal(fmt('[x](https://e.com/"onmouseover="a)'), '<a href="https://e.com/&quot;onmouseover=&quot;a" target="_blank" rel="noopener noreferrer">x</a>');
  assert.equal(fmt('*<img src=x onerror=1>*'), '<em>&lt;img src=x onerror=1&gt;</em>');
  assert.equal(fmt('第一行<br>第二行'), '第一行<br>第二行');
  assert.equal(fmt('\u00001\u0000 `c`'), '1 <code>c</code>');
});

test('块：一句话后面紧跟的列表也是列表', () => {
  assert.equal(md('有三种：\n- 甲\n- 乙'), '<p>有三种：</p><ul><li>甲</li><li>乙</li></ul>');
  assert.equal(md('步骤：\n1. 甲\n2. 乙\n\n结束'), '<p>步骤：</p><ol><li>甲</li><li>乙</li></ol><p>结束</p>');
  assert.equal(md('那是\n2023. 之后的事'), '<p>那是<br>2023. 之后的事</p>');
});

test('块：编号列表被空行或代码块隔开后不从 1 重新开始', () => {
  assert.equal(md('1. 甲\n\n2. 乙\n\n3. 丙'), '<ol><li>甲</li><li>乙</li><li>丙</li></ol>');
  const out = md('1. 先写\n```js\nx\n```\n2. 再跑');
  assert.match(out, /^<ol><li>先写<\/li><\/ol><pre class="code">.*<\/pre><ol start="2"><li>再跑<\/li><\/ol>$/s);
});

test('块：嵌套列表和续行', () => {
  assert.equal(md('1. 甲\n   - 子一\n   - 子二\n2. 乙'), '<ol><li>甲<ul><li>子一</li><li>子二</li></ul></li><li>乙</li></ol>');
  assert.equal(md('- 甲\n  接着说\n- 乙'), '<ul><li>甲<br>接着说</li><li>乙</li></ul>');
  assert.equal(md('- 甲\n- 乙\n1. 一'), '<ul><li>甲</li><li>乙</li></ul><ol><li>一</li></ol>');
});

test('块：标题、分隔线、引用、表格', () => {
  assert.equal(md('## 小结\n正文'), '<h4>小结</h4><p>正文</p>');
  assert.equal(md('###### 六级'), '<h4>六级</h4>');
  assert.equal(md('上\n\n---\n\n下'), '<p>上</p><hr><p>下</p>');
  assert.equal(md('* * *'), '<hr>');
  assert.equal(md('> 引用一\n> 引用二\n后面'), '<blockquote>引用一<br>引用二</blockquote><p>后面</p>');
  assert.equal(md('对比：\n| 名 | 值 |\n|---|---|\n| `a` | *1* |'), '<p>对比：</p><table><tr><th>名</th><th>值</th></tr><tr><td><code>a</code></td><td><em>1</em></td></tr></table>');
  assert.equal(md('只有一行 | 不是表格 |'), '<p>只有一行 | 不是表格 |</p>');
});
