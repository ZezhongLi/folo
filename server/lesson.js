// 讲义（Learn）：校验 Agent 提交的讲义，并把它画的 SVG 图过滤成安全的子集。
// 讲义是结构化的小节列表，不是一整段 Markdown——这样才能保证结构固定、长度可控。

const str = v => (typeof v === 'string' ? v.trim() : '');

/** 固定的小节顺序。讲义可以省略小节，但不能乱序、不能重复。 */
export const SECTION_ORDER = ['oneliner', 'concept', 'walkthrough', 'foryou', 'pitfalls', 'cheatsheet', 'check'];
export const BLOCK_TYPES = ['text', 'code', 'callout', 'table', 'diagram', 'widget'];
const LIMITS = { text: 700, code: 900, codeLines: 14, svg: 24_000, svgNodes: 160, widget: 30_000, diagrams: 3, steps: 8, pitfalls: 5, rows: 8, checks: 3, blocks: 6 };

// ---------------------------------------------------------------------------
// SVG 过滤：只保留画图需要的标签和属性，其余一律拒绝（脚本、外链、内嵌 HTML、事件属性）。
// ---------------------------------------------------------------------------
const SVG_TAGS = new Set(['svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan', 'title', 'desc', 'defs', 'marker', 'clipPath', 'linearGradient', 'stop']);
const SVG_ATTRS = new Set([
  'viewBox', 'role', 'class', 'id', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'd', 'points', 'dx', 'dy',
  'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity',
  'transform', 'text-anchor', 'dominant-baseline', 'font-size', 'font-weight', 'font-family', 'marker-end', 'marker-start', 'clip-path',
  'markerWidth', 'markerHeight', 'refX', 'refY', 'orient', 'markerUnits', 'gradientUnits', 'offset', 'stop-color', 'stop-opacity', 'preserveAspectRatio',
]);
const escText = s => String(s).replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = s => escText(s).replace(/"/g, '&quot;');

/** 返回 { svg } 或 { error }。输出是重新拼出来的字符串，不会原样带回任何没检查过的内容。 */
export function sanitizeSvg(input) {
  let src = String(input ?? '').trim();
  if (!src) return { error: 'svg is empty' };
  if (src.length > LIMITS.svg) return { error: `svg is too large (${src.length} chars, max ${LIMITS.svg}) — simplify the drawing` };
  src = src.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '').replace(/<!--[\s\S]*?-->/g, '').trim();
  if (/<!\[CDATA\[/i.test(src)) return { error: 'CDATA is not allowed in svg' };
  const out = [], stack = [];
  const TAG = /<\s*(\/?)\s*([A-Za-z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)\s*>/g;
  let last = 0, nodes = 0, m, viewBox = null;
  const text = t => { if (!t.trim()) return; if (!stack.some(s => s === 'text' || s === 'tspan' || s === 'title' || s === 'desc')) return; out.push(escText(t.replace(/\s+/g, ' '))); };
  while ((m = TAG.exec(src))) {
    text(src.slice(last, m.index)); last = TAG.lastIndex;
    const [, close, name, rawAttrs, selfClose] = m;
    if (!SVG_TAGS.has(name)) return { error: `<${name}> is not allowed in svg (allowed: ${[...SVG_TAGS].join(', ')})` };
    if (close) {
      if (stack.pop() !== name) return { error: `svg is not well-formed: unexpected </${name}>` };
      out.push(`</${name}>`); continue;
    }
    if (!stack.length && name !== 'svg') return { error: 'svg must start with an <svg> element' };
    if (stack.length && name === 'svg') return { error: 'nested <svg> is not allowed' };
    if (++nodes > LIMITS.svgNodes) return { error: `svg has too many elements (max ${LIMITS.svgNodes}) — simplify the drawing` };
    const attrs = [];
    const ATTR = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = ATTR.exec(rawAttrs))) {
      const k = a[1], v = (a[2] ?? a[3] ?? '').trim();
      if (k === 'xmlns' || k.startsWith('xmlns:') || k === 'version' || k === 'aria-hidden') continue;
      if (name === 'svg' && (k === 'width' || k === 'height' || k === 'style')) continue;   // 尺寸由页面决定
      if (/^on/i.test(k) || k === 'href' || k === 'xlink:href' || k === 'style') return { error: `attribute "${k}" is not allowed in svg` };
      if (!SVG_ATTRS.has(k)) return { error: `attribute "${k}" is not allowed in svg` };
      if (/javascript:|data:|expression\(|@import|<|>/i.test(v)) return { error: `attribute "${k}" has a forbidden value` };
      if (/url\(/i.test(v) && !/^url\(#[\w-]+\)$/.test(v)) return { error: `attribute "${k}": url() may only reference an id inside the same svg, e.g. url(#arrow)` };
      if (v.length > 4000) return { error: `attribute "${k}" is too long` };
      if ((k === 'fill' || k === 'stroke' || k === 'stop-color') && !/^(none|currentColor|transparent|context-stroke|context-fill|url\(#[\w-]+\))$/.test(v)) return { error: `attribute ${k}="${v}": fixed colours break dark mode. Use the classes instead (c-accent, c-ok, c-warn, c-bad, c-gray on a <g> or shape; box; arr; t / ts / th on text), or fill="none".` };
      if (name === 'svg' && k === 'viewBox') viewBox = v;
      attrs.push(`${k}="${escAttr(v)}"`);
    }
    if (name === 'svg') {
      const vb = (viewBox || '').split(/[\s,]+/).map(Number);
      if (vb.length !== 4 || vb.some(n => !Number.isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) return { error: 'the <svg> element needs a viewBox like "0 0 680 240"' };
      if (vb[2] > 1200 || vb[3] > 900) return { error: 'viewBox is too large (max 1200 x 900); use width 680' };
    }
    out.push(`<${name}${attrs.length ? ' ' + attrs.join(' ') : ''}${selfClose ? '/>' : '>'}`);
    if (!selfClose) stack.push(name);
  }
  if (src.slice(last).trim()) return { error: 'svg has text after the closing </svg>' };
  if (stack.length) return { error: `svg is not well-formed: <${stack[stack.length - 1]}> is never closed` };
  if (!viewBox) return { error: 'svg must start with an <svg viewBox="0 0 680 H"> element' };
  const svg = out.join('');
  if (!/<(rect|circle|ellipse|line|polyline|polygon|path|text)\b/.test(svg)) return { error: 'svg draws nothing' };
  return { svg };
}

// ---------------------------------------------------------------------------
// 交互小组件：Claude 写的 HTML + JS，在浏览器里放进隔离框架（sandbox + 禁止联网的 CSP）运行。
// 这里只做提交时的检查，让明显越界的写法第一时间被退回；真正的防线是浏览器里的隔离框架。
// ---------------------------------------------------------------------------
const WIDGET_BANS = [
  [/<\s*(iframe|frame|object|embed|link|meta|base|form)\b/i, m => `<${m[1]}> is not allowed in a widget`],
  [/\b(?:src|href|action|poster|data)\s*=\s*["']?\s*(?:https?:)?\/\//i, () => 'external URLs are not allowed: a widget must be fully self-contained (inline script, style and SVG only)'],
  [/url\(\s*["']?\s*(?:https?:)?\/\//i, () => 'external url() is not allowed in widget styles'],
  [/@import\b/i, () => '@import is not allowed in widget styles'],
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/, m => `${m[1]} is not available: widgets have no network access`],
  [/\bimport\s*\(|\bimport\s+[\w{*]/, () => 'import is not available: put all the code inline'],
  [/\b(eval|Function)\s*\(|new\s+Function\b/, () => 'eval / new Function are blocked by the widget sandbox'],
  [/\b(localStorage|sessionStorage|indexedDB|document\.cookie)\b/, m => `${m[1]} is not available inside the widget sandbox`],
  [/\b(window\.open|alert|confirm|prompt)\s*\(/, m => `${m[1]}() is blocked by the widget sandbox; show messages inside the widget instead`],
  [/\bwindow\s*\.\s*(?:top|parent)\s*\.(?!postMessage)/, () => 'do not reach for window.parent / window.top: the widget is isolated from the page'],
  [/\blocation\s*(?:\.\s*(?:href|assign|replace)\b|=[^=])/, () => 'navigating away (location = …) is not allowed in a widget'],
];
/** 返回 { html } 或 { error }。 */
export function checkWidget(input) {
  const html = String(input ?? '').trim();
  if (!html) return { error: 'widget html is empty' };
  if (html.length > LIMITS.widget) return { error: `widget is too large (${html.length} chars, max ${LIMITS.widget}) — simplify it` };
  if (/<\s*(?:!doctype|html|head|body)\b/i.test(html)) return { error: 'send a fragment (markup + <style> + <script>), not a full HTML document: the page supplies <html>, <head> and <body>' };
  if (!/<script\b/i.test(html)) return { error: 'a widget needs a <script>; for a static picture use {type:"diagram", svg} instead' };
  if (/:\s*#[0-9a-f]{3,8}\b|\b(?:fill|stroke|color|stop-color|bgcolor)\s*=\s*["']#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(html)) return { error: 'fixed colours (#hex, rgb(), hsl()) break dark mode. Use the provided CSS variables (var(--accent), var(--text-2), var(--ok-soft) …) and classes instead.' };
  for (const [re, msg] of WIDGET_BANS) { const m = html.match(re); if (m) return { error: msg(m) }; }
  return { html };
}

// ---------------------------------------------------------------------------
// 讲义校验
// ---------------------------------------------------------------------------
function normalizeBlock(b, path, errors, count) {
  if (!b || typeof b !== 'object') { errors.push(`${path}: block must be an object`); return null; }
  const type = b.type;
  if (!BLOCK_TYPES.includes(type)) { errors.push(`${path}: type must be one of ${BLOCK_TYPES.join('|')}`); return null; }
  if (type === 'text') {
    const text = str(b.text);
    if (!text) { errors.push(`${path}: text is required`); return null; }
    if (text.length > LIMITS.text) errors.push(`${path}: text is too long (${text.length} chars, max ${LIMITS.text}) — split it or cut it`);
    return { type, text };
  }
  if (type === 'code') {
    const code = String(b.code ?? '').replace(/^```[\w+-]*[ \t]*\n/, '').replace(/\n?```\s*$/, '').replace(/\s+$/, '');
    if (!code.trim()) { errors.push(`${path}: code is required`); return null; }
    if (code.split('\n').length > LIMITS.codeLines) errors.push(`${path}: code is too long (max ${LIMITS.codeLines} lines)`);
    const out = { type, code };
    if (str(b.lang)) out.lang = str(b.lang).slice(0, 20);
    if (str(b.caption)) out.caption = str(b.caption).slice(0, 200);
    return out;
  }
  if (type === 'callout') {
    const text = str(b.text);
    if (!text) { errors.push(`${path}: text is required`); return null; }
    if (text.length > 320) errors.push(`${path}: callout is too long (max 320 chars)`);
    return { type, tone: ['key', 'tip', 'warn'].includes(b.tone) ? b.tone : 'key', text };
  }
  if (type === 'table') {
    const head = Array.isArray(b.head) ? b.head.map(c => str(String(c ?? ''))) : [];
    const rows = (Array.isArray(b.rows) ? b.rows : []).filter(Array.isArray).map(r => r.map(c => str(String(c ?? ''))));
    if (!rows.length) { errors.push(`${path}: table needs rows`); return null; }
    if (rows.length > LIMITS.rows || rows.some(r => r.length > 4)) errors.push(`${path}: table is too big (max ${LIMITS.rows} rows, 4 columns)`);
    return { type, head, rows };
  }
  if (type === 'widget') {
    count.widgets++;
    const caption = str(b.caption), fallback = str(b.fallback);
    if (!caption) errors.push(`${path}: a widget needs a one-sentence caption telling the learner what to do`);
    if (!fallback) errors.push(`${path}: a widget needs "fallback": the takeaway in one or two sentences, shown if the widget fails`);
    if (fallback.length > 400) errors.push(`${path}: fallback is too long (max 400 chars)`);
    const r = checkWidget(b.html);
    if (r.error) { errors.push(`${path}: ${r.error}`); return null; }
    return { type, html: r.html, caption: caption.slice(0, 240), fallback };
  }
  // diagram
  count.diagrams++;
  const caption = str(b.caption);
  if (!caption) errors.push(`${path}: a diagram needs a one-sentence caption`);
  if (b.compare && typeof b.compare === 'object') {
    const side = (s, p) => {
      const title = str(s?.title), code = String(s?.code ?? '').replace(/\s+$/, ''), points = (Array.isArray(s?.points) ? s.points : []).map(x => str(String(x))).filter(Boolean);
      if (!title) errors.push(`${p}: title is required`);
      if (!code.trim() && !points.length) errors.push(`${p}: needs code or points`);
      if (code.split('\n').length > 10) errors.push(`${p}: code is too long (max 10 lines)`);
      return { title, ...(code.trim() ? { code } : {}), ...(points.length ? { points: points.slice(0, 5) } : {}), ...(str(s?.lang) ? { lang: str(s.lang).slice(0, 20) } : {}) };
    };
    return { type, kind: 'compare', left: side(b.compare.left, `${path}.compare.left`), right: side(b.compare.right, `${path}.compare.right`), caption };
  }
  if (typeof b.svg === 'string') {
    const r = sanitizeSvg(b.svg);
    if (r.error) { errors.push(`${path}: ${r.error}`); return null; }
    return { type, kind: 'svg', svg: r.svg, caption };
  }
  errors.push(`${path}: a diagram needs either "svg" (a drawing) or "compare" ({left, right})`);
  return null;
}

const blocks = (list, path, errors, count) => {
  if (!Array.isArray(list) || !list.length) { errors.push(`${path}: blocks is required`); return []; }
  if (list.length > LIMITS.blocks) errors.push(`${path}: too many blocks (max ${LIMITS.blocks})`);
  return list.map((b, i) => normalizeBlock(b, `${path}.blocks[${i}]`, errors, count)).filter(Boolean);
};

/** 校验并规整一份讲义。返回 { lesson, errors }；errors 非空时不应保存。 */
export function normalizeLesson(raw, { validKpIds } = {}) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return { errors: ['lesson must be an object'] };
  const kpId = str(raw.kpId);
  if (!kpId) errors.push('kpId is required');
  else if (validKpIds && !validKpIds.has(kpId)) errors.push(`unknown kpId ${kpId}`);
  const title = str(raw.title);
  if (!title) errors.push('title is required');
  const lesson = { kpId, title: title.slice(0, 120), minutes: Math.max(1, Math.min(15, Math.round(Number(raw.minutes)) || 4)), sections: [] };
  const count = { diagrams: 0, frames: 0, widgets: 0 };
  const list = Array.isArray(raw.sections) ? raw.sections : [];
  if (!list.length) errors.push('sections is required');
  let pos = -1;
  list.forEach((s, i) => {
    const path = `sections[${i}]`;
    const kind = s?.kind;
    const at = SECTION_ORDER.indexOf(kind);
    if (at < 0) { errors.push(`${path}: kind must be one of ${SECTION_ORDER.join('|')}`); return; }
    if (at <= pos) { errors.push(`${path}: sections must follow this order, each at most once: ${SECTION_ORDER.join(' → ')}`); return; }
    pos = at;
    if (kind === 'oneliner') {
      const text = str(s.text);
      if (!text) errors.push(`${path}: text is required`);
      if (text.length > 220) errors.push(`${path}: the one-line takeaway is too long (max 220 chars)`);
      lesson.sections.push({ kind, text, ...(str(s.why) ? { why: str(s.why).slice(0, 220) } : {}) });
    } else if (kind === 'concept' || kind === 'foryou') {
      lesson.sections.push({ kind, blocks: blocks(s.blocks, path, errors, count) });
    } else if (kind === 'walkthrough') {
      const code = String(s.code ?? '').replace(/\s+$/, '');
      const n = code.split('\n').length;
      if (!code.trim()) errors.push(`${path}: code is required`);
      if (n > LIMITS.codeLines) errors.push(`${path}: code is too long (max ${LIMITS.codeLines} lines)`);
      let frameBox = null;
      const steps = (Array.isArray(s.steps) ? s.steps : []).map((st, j) => {
        const text = str(st?.text);
        const lines = [...new Set((Array.isArray(st?.lines) ? st.lines : [st?.lines]).map(Number).filter(x => Number.isInteger(x) && x >= 1 && x <= n))].sort((a, b) => a - b);
        if (!text) errors.push(`${path}.steps[${j}]: text is required`);
        if (text.length > 300) errors.push(`${path}.steps[${j}]: text is too long (max 300 chars)`);
        // 步进图：这一步对应的画面。没有 svg 的步骤沿用上一步的画面。
        if (typeof st?.svg === 'string' && st.svg.trim()) {
          const r = sanitizeSvg(st.svg);
          if (r.error) { errors.push(`${path}.steps[${j}].svg: ${r.error}`); return { lines, text }; }
          const vb = r.svg.match(/viewBox="([^"]+)"/)[1].trim().split(/[\s,]+/).join(' ');
          if (frameBox && vb !== frameBox) errors.push(`${path}.steps[${j}].svg: every step's drawing must use the same viewBox (${frameBox}) so the picture does not jump`);
          frameBox ||= vb; count.frames++;
          return { lines, text, svg: r.svg };
        }
        return { lines, text };
      });
      if (count.frames && !steps[0]?.svg) errors.push(`${path}: when steps have drawings, the first step needs one (later steps without svg keep showing the previous drawing)`);
      if (steps.length < 2 || steps.length > LIMITS.steps) errors.push(`${path}: needs 2–${LIMITS.steps} steps`);
      lesson.sections.push({ kind, code, ...(str(s.lang) ? { lang: str(s.lang).slice(0, 20) } : {}), steps, ...(s.verified === true ? { verified: true } : {}), ...(str(s.output) ? { output: String(s.output).slice(0, 400) } : {}), ...(s.predict === true && str(s.output) ? { predict: true } : {}) });
    } else if (kind === 'pitfalls') {
      const items = (Array.isArray(s.items) ? s.items : []).map((it, j) => {
        const think = str(it?.think), actually = str(it?.actually);
        if (!think || !actually) errors.push(`${path}.items[${j}]: needs both "think" and "actually"`);
        if (think.length > 240 || actually.length > 320) errors.push(`${path}.items[${j}]: too long`);
        return { think, actually, ...(it?.yours === true ? { yours: true } : {}) };
      });
      if (!items.length || items.length > LIMITS.pitfalls) errors.push(`${path}: needs 1–${LIMITS.pitfalls} items`);
      lesson.sections.push({ kind, items: [...items.filter(x => x.yours), ...items.filter(x => !x.yours)] });
    } else if (kind === 'cheatsheet') {
      const rows = (Array.isArray(s.rows) ? s.rows : []).filter(Array.isArray).map(r => r.slice(0, 2).map(c => str(String(c ?? ''))));
      if (!rows.length || rows.length > LIMITS.rows) errors.push(`${path}: needs 1–${LIMITS.rows} rows of [when, what]`);
      if (rows.some(r => r.length < 2 || !r[0] || !r[1])) errors.push(`${path}: every row needs two cells`);
      lesson.sections.push({ kind, rows });
    } else if (kind === 'check') {
      const items = (Array.isArray(s.items) ? s.items : []).map((it, j) => {
        const q = str(it?.q), options = (Array.isArray(it?.options) ? it.options : []).map(o => str(String(o))), why = str(it?.why);
        const answer = Number(it?.answer);
        if (!q || options.length < 2 || options.length > 4 || options.some(o => !o)) errors.push(`${path}.items[${j}]: needs q and 2–4 options`);
        if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) errors.push(`${path}.items[${j}]: answer must be the 0-based index of the correct option`);
        if (!why) errors.push(`${path}.items[${j}]: why is required`);
        return { q, options, answer, why: why.slice(0, 300) };
      });
      if (!items.length || items.length > LIMITS.checks) errors.push(`${path}: needs 1–${LIMITS.checks} items`);
      lesson.sections.push({ kind, items });
    }
  });
  const kinds = lesson.sections.map(s => s.kind);
  if (list.length && !kinds.includes('oneliner')) errors.push('a lesson must start with the "oneliner" section');
  if (list.length && !kinds.includes('concept')) errors.push('a lesson needs a "concept" section');
  if (count.widgets > 1) errors.push('at most one interactive widget per lesson');
  if (list.length && !errors.length && count.diagrams < 1 && !count.frames && !count.widgets) errors.push('a lesson needs at least one diagram (a drawing or a compare block in the concept section, or step drawings in the walkthrough)');
  if (count.diagrams > LIMITS.diagrams) errors.push(`too many diagrams (max ${LIMITS.diagrams})`);
  if (Array.isArray(raw.sources)) {   // 出处：形状在这里整理，引文是否真在资料里由调用方核对
    const list = raw.sources.map(cleanCite).filter(Boolean).slice(0, 6);
    if (list.length) lesson.sources = list;
  }
  return { lesson, errors };
}

/**
 * 出处（题目的 source、讲义的 sources）：只留认识的字段，文字截短。
 * verified 只有服务核对过引文时才是 true；导入的数据原样保留它（显示用）。
 */
export function cleanCite(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const s = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : '');
  const int = v => (Number.isInteger(v) && v > 0 && v < 1e7 ? v : 0);
  const sid = s(c.sid, 40), quote = s(c.quote, 400);
  if (!/^[\w.-]+$/.test(sid) || !quote) return null;
  const out = { sid, title: s(c.title, 120) || sid };
  if (s(c.file, 300)) out.file = s(c.file, 300);
  if (int(c.page)) { out.page = int(c.page); if (s(c.label, 12)) out.label = s(c.label, 12); }
  else if (Array.isArray(c.lines) && c.lines.length === 2 && c.lines.every(int) && c.lines[0] <= c.lines[1]) out.lines = [c.lines[0], c.lines[1]];
  out.quote = quote;
  if (s(c.gloss, 500)) out.gloss = s(c.gloss, 500);
  out.verified = c.verified === true;
  return out;
}

/** 讲义正文的大致字数（中文按字、英文按词），用来提醒写得太长。 */
export function lessonLength(lesson) {
  const parts = [];
  const walk = v => { if (typeof v === 'string') parts.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['svg', 'html', 'fallback', 'code', 'kind', 'type', 'lang', 'tone', 'kpId'].includes(k)) walk(x); };
  walk(lesson.sections);
  const t = parts.join(' ');
  return (t.match(/[一-鿿]/g) || []).length + (t.replace(/[一-鿿]/g, ' ').match(/[A-Za-z0-9_'’.-]+/g) || []).length;
}
