// 在 Node 里加载真正的 web/i18n.js 和 web/app.js（用假的 DOM），把每个画面渲染成 HTML，
// 再像浏览器里的 localize() 一样翻译，最后找出还留着的中文。没有依赖，不启动浏览器。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'web');
export const CJK = /[㐀-鿿　-〿＀-￯]/;   // 汉字，以及中文标点和全角符号（、。：（）等）
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'use', 'stop']);

/** 什么都能调用、什么属性都有的假 DOM 元素。 */
function dummy() {
  const f = function () {};
  return new Proxy(f, {
    get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : k === 'matches' ? false : k === 'then' ? undefined : dummy()),
    set: () => true, apply: () => dummy(), construct: () => dummy(),
  });
}

/** 加载页面脚本。返回 { run(code) }：在页面的作用域里执行一段代码。 */
export function loadPage(lang) {
  const store = { 'folo-lang': lang };
  const doc = {
    addEventListener() {}, createElement: () => dummy(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    documentElement: dummy(), body: dummy(), activeElement: null, title: '',
  };
  const ctx = {
    document: doc, navigator: { language: lang === 'en' ? 'en-US' : 'zh-CN' }, innerWidth: 1400, innerHeight: 900,
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
    matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
    setInterval: () => 0, setTimeout: () => 0, clearTimeout() {}, clearInterval() {}, requestAnimationFrame() {},
    fetch: () => new Promise(() => {}), EventSource: function () {}, NodeFilter: {}, console,
    ResizeObserver: function () { return dummy(); }, URL, Blob: function () {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['i18n.js', 'app.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  // 不碰 DOM：把要画到页面上的 HTML 记下来；提示条也记下来
  vm.runInContext('var __html = "", __toasts = []; swapApp = h => { __html = h; }; toast = t => { __toasts.push(trString(t)); };', ctx);
  return { run: code => vm.runInContext(code, ctx) };
}

const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/**
 * 把 HTML 拆成文本节点和属性，按 localize() 的规则翻译，返回还带中文的片段。
 * content：不算界面文字的区域（和 i18n.js 里的 CONTENT 对应的类名），这些地方的文字不翻译，但照样检查。
 */
export function leftovers(html, tr, allow = () => false) {
  const out = [];
  const stack = [];   // 每层：{ tag, content }
  const CONTENT_CLASS = /(^|\s)(stem|otext|code|bub)(\s|$)/;
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)/g;
  let m, skip = 0;
  while ((m = re.exec(html))) {
    if (m[4] != null) {
      if (skip) continue;
      const raw = decode(m[4]);
      if (!CJK.test(raw)) continue;
      const inContent = stack.some(s => s.content);
      const t = inContent ? raw : tr(raw);
      if (CJK.test(t) && !allow(t.trim())) out.push((inContent ? '[content] ' : '') + t.trim());
      continue;
    }
    if (!m[2]) continue;
    const tag = m[2].toLowerCase(), attrs = m[3] || '';
    if (m[1]) {
      if (tag === 'script' || tag === 'style') skip = Math.max(0, skip - 1);
      for (let i = stack.length - 1; i >= 0; i--) if (stack[i].tag === tag) { stack.length = i; break; }
      continue;
    }
    const cls = (attrs.match(/\bclass="([^"]*)"/) || [])[1] || '';
    for (const a of attrs.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      let v = decode(a[2]);
      if (!CJK.test(v)) continue;
      if (a[1] === 'title' || a[1] === 'placeholder' || a[1] === 'aria-label' || a[1] === 'data-tip' || a[1] === 'data-v') v = tr(v);
      if (CJK.test(v) && !allow(v.trim())) out.push(`[${a[1]}] ${v.trim()}`);
    }
    if (VOID.has(tag) || /\/\s*$/.test(attrs)) continue;
    if (tag === 'script' || tag === 'style') skip++;
    stack.push({ tag, content: CONTENT_CLASS.test(cls) || /\bdata-raw\b/.test(attrs) });
  }
  return out;
}
