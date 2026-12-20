/* 随学浏览器端。
   数据全部来自本地服务（/api/state），操作通过 /api/action 发回去；
   服务端有变化时通过 SSE（/api/events）通知，这里重新拉取状态并渲染。 */
'use strict';

// ---------- icons ----------
const ICONS = {
  download:'<path d="M12 4v11m0 0-4-4m4 4 4-4M5 19.5h14"/>',
  upload:'<path d="M12 15V4m0 0-4 4m4-4 4 4M5 19.5h14"/>',
  user:'<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.6-3.6 3.6-5.6 7.5-5.6s6.9 2 7.5 5.6"/>',
  today:'<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  learn:'<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v14H6.5A1.5 1.5 0 0 0 5 18.5z"/><path d="M5 18.5A1.5 1.5 0 0 0 6.5 20H19"/><path d="M9 7.5h6M9 11h4"/>',
  practice:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  wrong:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/><path d="m10 8 4 4m0-4-4 4"/>',
  kps:'<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="12" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8.5 6H11a4 4 0 0 1 4 4v0M8.5 18H11a4 4 0 0 0 4-4v0"/>',
  plan:'<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  spark:'<path d="M12 3.5 13.9 9 19.5 11l-5.6 2L12 18.5 10.1 13 4.5 11l5.6-2z"/><path d="M19 3v3M17.5 4.5h3"/>',
  send:'<path d="M12 19V5M6 11l6-6 6 6"/>',
  flag:'<path d="M5 21V4M5 4h12l-2.5 4.5L17 13H5"/>',
  check:'<path d="M5 12.5 9.5 17 19 7"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  lock:'<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:'<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  panel:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M15 4v16"/>',
  chev:'<path d="m6 9 6 6 6-6"/>',
  right:'<path d="m9 6 6 6-6 6"/>',
  left:'<path d="m15 6-6 6 6 6"/>',
  arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  bolt:'<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  refresh:'<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5"/>',
  note:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  keyboard:'<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  terminal:'<path d="m5 8 4 4-4 4M12 16h7"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/>',
  stats:'<path d="M3 20h18M6.5 20v-7M12 20V5M17.5 20v-10"/>',
  sources:'<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/><path d="M8 13h8M8 16.5h5"/>',
  folder:'<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  quote:'<path d="M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6"/>',
  up:'<path d="m6 15 6-6 6 6"/>',
  trash:'<path d="M4 7h16M9.5 7V4h5v3M6.5 7l1 13h9l1-13"/>',
  archive:'<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
  video:'<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m10 9.5 4.5 2.5-4.5 2.5z"/>',
  stop:'<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
  // 视频播放器
  vplay:'<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2z" fill="currentColor" stroke="none"/>',
  vpause:'<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
  vback:'<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5"/><text x="12.4" y="15.3" font-size="7.2" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text>',
  vfwd:'<path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5M20 4v4.5h-4.5"/><text x="11.6" y="15.3" font-size="7.2" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text>',
  vvol:'<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  vmute:'<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  vfs:'<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  vfsx:'<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
};
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${ICONS[n] || ''}</svg>`;
// 标志「你的路径」：淡色横线是默认路线，白线离开它、向上走到圆点（学的人）。源文件在 docs/logo/。
const LOGO = '<svg class="lg" viewBox="0 0 64 64" aria-hidden="true"><path d="M12 44h40" opacity=".38"/><path d="M12 44h8c13 0 11-22 24-22h5"/><circle cx="49.5" cy="22" r="5"/></svg>';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 拼进 HTML 的每个值只有四种来路：esc() 过的文字、别的渲染函数的输出、写死的常量、num() 过的数字。
// 状态里"应该是数字"的字段（题数、分数、天数、版本号…）可能来自导入的文件，不能假定它真是数字：不是有限数字就当 0。
const num = v => (Number.isFinite(+v) ? +v : 0);
/** 按枚举值查界面上的名字；查不到（不认识的值）就把原值转义后显示。 */
const lab = (map, k) => (Object.prototype.hasOwnProperty.call(map, k) ? map[k] : esc(k));
// 放进 href 的地址：只接受 http(s) 和站内相对地址，其他协议（javascript: 等）一律换成 #。

// ---------- tiny python highlighter & markdown ----------
function hlPy(code) {
  const re = /(#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\b(def|return|if|else|elif|for|in|while|import|from|as|class|None|True|False|is|not|and|or|global|nonlocal|lambda|try|except|finally|raise|pass|with|yield|break|continue|assert|del)\b|\b(print|len|range|type|list|dict|set|tuple|bool|int|str|float|frozenset|isinstance|sorted|sum|min|max|enumerate|zip|map|filter|open|super)\b|\b(\d+(?:\.\d+)?)\b/g;
  let out = '', last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    const c = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'k' : m[4] ? 'b' : 'n';
    out += `<span class="t-${c}">${esc(m[0])}</span>`;
    last = re.lastIndex;
  }
  return out + esc(code.slice(last));
}
function codeLang() { return /python/i.test(D?.topic?.title || '') ? 'python' : ''; }
function codeBlock(code, lang) {
  code = String(code ?? ''); lang = String(lang || codeLang()).toLowerCase();
  const py = lang === 'python' || lang === 'py';
  return `<pre class="code">${lang ? `<span class="lang">${esc(lang.toUpperCase())}</span>` : ''}${py ? hlPy(code) : esc(code)}</pre>`;
}
// 行内 Markdown：行内代码、**粗体**、*斜体*、~~删除线~~、[文字](http 链接)、\* 这样的转义。
// 不认下划线强调（_x_、__x__）：讲代码时 snake_case、__init__ 太常见，误伤比漏掉更糟。
function fmt(s) {
  // 已经定稿的片段先摘出来换成占位符：代码里的 * 不参与强调，强调里也可以包含代码
  const keep = [];
  const stash = h => '\u0000' + (keep.push(h) - 1) + '\u0000';
  let h = esc(s).replace(/\u0000/g, '')
    .replace(/`([^`\n]+)`/g, (_, c) => stash('<code>' + c + '</code>'))
    .replace(/\\([*_`~|])/g, (_, c) => stash(c))
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => stash('<a href="' + u + '" target="_blank" rel="noopener noreferrer">') + t + stash('</a>'))
    .replace(/\*\*\*(?!\s)([^\n]+?)(?<!\s)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(?!\s)([^\n]+?)(?<!\s)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^A-Za-z0-9*\\])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![A-Za-z0-9*])/g, '$1<em>$2</em>')
    .replace(/~~(?!\s)([^~\n]+?)(?<!\s)~~/g, '<del>$1</del>')
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>');
  while (/\u0000\d+\u0000/.test(h)) h = h.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i] ?? '');
  return h;
}
function md(t) {
  const parts = String(t ?? '').split(/```([\w+-]*)[ \t]*\n([\s\S]*?)```/g);
  let out = '';
  for (let i = 0; i < parts.length; i += 3) {
    out += mdText(parts[i]);
    if (i + 2 < parts.length) out += codeBlock(parts[i + 2].replace(/\n$/, ''), parts[i + 1]);
  }
  return out;
}
const MD_LI = /^(\s*)(\d+[.)]|[-*•])\s+(.*)$/, MD_HR = /^\s*([-*_])(\s*\1){2,}\s*$/, MD_H = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/, MD_ROW = /^\s*\|.*\|\s*$/;
const mdIndent = l => l.match(/^\s*/)[0].replace(/\t/g, '    ').length;
// 块级 Markdown，按行解析：标题、分隔线、列表（可嵌套、可被空行隔开、紧跟在一句话后面也算）、引用、表格、段落。
function mdText(t) {
  const L = String(t ?? '').replace(/\r/g, '').split('\n');
  const blank = l => !l.trim();
  const li = l => !MD_HR.test(l) && MD_LI.exec(l);
  const table = i => MD_ROW.test(L[i]) && (MD_ROW.test(L[i + 1] ?? '') || MD_ROW.test(L[i - 1] ?? ''));
  // 段落写到一半遇到这些行就结束：编号列表只有从 1 开始才算（"2023. 那年…" 不是列表）
  const breaks = i => { const m = li(L[i]); return MD_HR.test(L[i]) || MD_H.test(L[i]) || /^>/.test(L[i]) || table(i) || (m && (!/\d/.test(m[2]) || parseInt(m[2], 10) === 1)); };
  let i = 0;
  function list(base) {
    const first = li(L[i]), ord = /\d/.test(first[2]), start = ord ? parseInt(first[2], 10) : 1;
    let items = '';
    while (i < L.length) {
      const m = li(L[i]);
      if (!m || mdIndent(L[i]) < base || /\d/.test(m[2]) !== ord) break;
      let body = fmt(m[3]), kids = '';
      i++;
      for (;;) {
        let j = i; while (j < L.length && blank(L[j])) j++;
        if (j >= L.length) { i = j; break; }
        const n = li(L[j]), ind = mdIndent(L[j]);
        if (n && ind >= base + 2) { i = j; kids += list(ind); continue; }          // 缩进更深的列表：子列表
        if (n) { if (ind >= base && /\d/.test(n[2]) === ord) i = j; break; }        // 同级的下一项（中间可以隔空行）
        if (ind >= base + 2 || (j === i && !breaks(j))) { body += '<br>' + fmt(L[j].trim()); i = j + 1; continue; }   // 这一项的续行
        break;
      }
      items += '<li>' + body + kids + '</li>';
    }
    return (ord ? '<ol' + (start > 1 ? ' start="' + num(start) + '"' : '') + '>' : '<ul>') + items + (ord ? '</ol>' : '</ul>');
  }
  let out = '';
  while (i < L.length) {
    const l = L[i];
    if (blank(l)) { i++; continue; }
    if (MD_HR.test(l)) { out += '<hr>'; i++; continue; }
    const h = MD_H.exec(l);
    if (h) { out += '<h4>' + fmt(h[1]) + '</h4>'; i++; continue; }
    if (li(l)) { out += list(mdIndent(l)); continue; }
    if (/^>/.test(l)) {
      const q = []; while (i < L.length && /^>/.test(L[i])) q.push(fmt(L[i++].replace(/^>\s?/, '')));
      out += '<blockquote>' + q.join('<br>') + '</blockquote>'; continue;
    }
    if (table(i)) {
      const rows = []; while (i < L.length && MD_ROW.test(L[i])) rows.push(L[i++]);
      const cells = rows.filter(r => !/^\s*\|[\s:|-]+\|\s*$/.test(r)).map(r => r.trim().slice(1, -1).split(/(?<!\\)\|/));
      out += '<table>' + cells.map((r, k) => '<tr>' + r.map(c => (k ? '<td>' : '<th>') + fmt(c.trim()) + (k ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table>'; continue;
    }
    const p = [fmt(l.trim())]; i++;
    while (i < L.length && !blank(L[i]) && !breaks(i)) p.push(fmt(L[i++].trim()));
    out += '<p>' + p.join('<br>') + '</p>';
  }
  return out;
}

// ---------- state ----------
let D = null;          // 服务端状态快照
let KP = Object.create(null);           // 知识点 id → {id,title,chapter}
const U = {            // 只存在于浏览器里的界面状态
  view: 'today',
  theme: (() => { try { return localStorage.getItem('ll-theme') || 'auto'; } catch { return 'auto'; } })(),
  lang: (() => { try { const v = localStorage.getItem('folo-lang'); if (v) return v; } catch { /* 隐私模式 */ } return null; })(),
  panel: true, drawer: false, pop: null, modal: null,
  pw: (() => { try { return +localStorage.getItem('folo-panel-w') || 0; } catch { return 0; } })(),   // 侧边栏宽度（0 = 默认）
  setId: null, showSetup: false, reviewing: false,
  idx: {}, resp: {}, spent: {}, qt0: Date.now(),
  drafts: {}, nt: { title: '', goal: '', lang: '', explain: '', placement: false }, ts: { lang: 'zh', explain: 'zh' },
  cfg: { count: 10, mode: 'mixed', scope: 'plan', difficulty: 'auto', types: ['single', 'multiple', 'truefalse', 'short'], feedback: 'each', picks: [],
    ...(() => { try { const p = JSON.parse(localStorage.getItem('folo-prefs') || '{}'); return p.feedback === 'whole' ? { feedback: 'whole' } : {}; } catch { return {}; } })() },   // 反馈方式会记住
  kpOpen: null, kpEdit: false, statRange: 30, showArch: false, se: {}, planSel: null, wrongFilter: 'all', flagOpen: null,
  connected: true, unread: false, anim: false, busy: false,
};
const LIMITS = [5, 10, 20, 30];
function savePrefs() { try { localStorage.setItem('folo-prefs', JSON.stringify({ feedback: U.cfg.feedback })); } catch { /* 隐私模式 */ } }
/** 每组练习自己的计时器：不会自动开始，要在做题页顶部点「开始计时」选一个时长；可以随时重置。 */
const timerOn = s => !!(s.meta.limitSec && s.meta.timerStartedAt);
const timerElapsed = s => Math.max(0, (Date.now() - Date.parse(s.meta.timerStartedAt)) / 1000);
/** 交卷后：计时了多久（从开始计时到交卷，不超过设定的时长）。没计时的题组不显示用时。 */
const timerUsed = s => Math.min(s.meta.limitSec, Math.max(0, (Date.parse(s.meta.finishedAt) - Date.parse(s.meta.timerStartedAt)) / 1000));
function timerPop() {
  return `<div class="popover timerpop" style="right:0">
    <div class="lbl" style="margin-bottom:8px">倒计时多久？</div>
    <div class="seg">${LIMITS.map(v => `<button data-a="timerstart" data-v="${v}">${v} 分钟</button>`).join('')}</div>
    <div class="row" style="margin-top:8px;gap:8px"><input id="timerInput" type="number" min="1" max="600" placeholder="自定义" style="flex:1;min-width:0"><button class="btn sm primary" data-a="timerstart" data-v="custom">开始</button></div>
    <div class="faint" style="font-size:12px;margin-top:10px;line-height:1.5">从现在开始倒计时，时间到自动交卷。可以随时重置。</div>
  </div>`;
}
/** 倒计时的紧张程度：最后 20%（至少 1 分钟）提醒，最后 15 秒告急。 */
function timeState(s, elapsed) {
  const left = s.meta.limitSec - elapsed;
  return left <= 15 ? 'tm-crit' : left <= Math.max(60, s.meta.limitSec * 0.2) ? 'tm-warn' : '';
}
function paceText(s, elapsed) {
  const left = s.meta.limitSec - elapsed, todo = s.meta.total - Object.keys(s.answers).length;
  return todo > 0 && left > 0 ? `平均每题还有 ${mm(left / todo)}` : '';
}
/** 题目的选项和答案：导入的数据里形状不一定对，不是数组就当空的 / 包成数组，画面不能因此崩掉。 */
const optsOf = q => (Array.isArray(q.options) ? q.options : []);
const arr = v => (Array.isArray(v) ? v : v == null ? [] : [v]);
const typeLabel = { single: '单选', multiple: '多选', truefalse: '判断', short: '简答' };
const pct = x => Math.round((x || 0) * 100) + '%';
const mm = s => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const narrow = () => window.innerWidth <= 980;
const greet = () => { const h = new Date().getHours(); return h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好'; };
const stars = d => (d = Math.max(0, Math.min(5, Math.round(num(d)))), '<span class="stars">' + '★'.repeat(d) + '<span class="off">' + '★'.repeat(5 - d) + '</span></span>');
const shortPath = p => { p = p.replace(/^\/Users\/[^/]+/, '~'); const parts = p.split('/'); return parts.length > 4 ? '…/' + parts.slice(-2).join('/') : p; };
const kpTitle = id => KP[id]?.title || id;
const SEP = () => (U.lang === 'en' ? ', ' : '、');   // 列举时的分隔符跟着界面语言走
const M = id => D?.mastery?.[id] || { m: 0, attempts: 0 };
function kpStat(id) {
  const e = M(id);
  if (!e.attempts) return D.stats.newToday.includes(id) ? [selfPaced() ? '下一站' : '今日新学', 'accent', 'var(--accent)'] : ['未开始', '', 'var(--border-2)'];
  return e.m >= .8 ? ['已掌握', 'ok', 'var(--ok)'] : e.m >= .6 ? ['学习中', 'accent', 'var(--accent)'] : ['薄弱', 'warn', 'var(--warn)'];
}
function ring(p, size, stroke, color, inner) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--surface-2)" stroke-width="${stroke}" fill="none"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" fill="none" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, Math.max(0, p || 0)))}" transform="rotate(-90 ${size / 2} ${size / 2})" style="transition:stroke-dashoffset .7s"/></svg><div class="ring-in">${inner}</div></div>`;
}
const mbar = (m, color) => `<div class="bar"><i style="width:${Math.round(Math.min(1, m || 0) * 100)}%;background:${color}"></i></div>`;
function toast(text, icon = 'check') {
  const el = document.createElement('div');
  el.className = 'toast'; el.innerHTML = ic(icon) + `<span>${fmt(trString(text))}</span>`;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 3000);
}

// ---------- set helpers ----------
const cset = () => (U.showSetup ? null : D?.set || null);
const finished = s => s?.meta.status === 'finished';
function cidx() {
  const s = cset(); if (!s) return 0;
  let i = U.idx[s.meta.id];
  if (i == null) { i = s.questions.findIndex(q => !s.answers[q.id]); if (i < 0) i = 0; U.idx[s.meta.id] = i; }
  return Math.max(0, Math.min(i, s.meta.total - 1));
}
const cq = () => cset()?.questions[cidx()];
const ansOf = qid => cset()?.answers[qid];
const shown = a => !!a && !a.hidden && !a.grading;       // 对错和讲解已经揭晓
const rkey = q => `${cset().meta.id}/${q.id}`;
const allAnswered = s => s.meta.status !== 'generating' && s.questions.length >= s.meta.total && s.questions.every(q => s.answers[q.id]);
const inQuestion = () => U.view === 'practice' && cset() && cq() && !(finished(cset()) && !U.reviewing) && cset().meta.status !== 'failed';
const ctxKey = () => (inQuestion() ? `q:${cset().meta.id}/${cq().id}` : 'assistant');
const threadOf = key => (key === 'assistant' ? D.assistant || [] : cset().threads[cq().id] || []);
const pendingFor = (key, types) => (D.pending || []).some(e => e.ref === key && (!types || types.includes(e.type)));
const offline = () => D.agent.status === 'offline';

// ---------- server I/O ----------
async function refresh() {
  try {
    const r = await fetch('/api/state?set=' + encodeURIComponent(U.setId || '') + '&lesson=' + encodeURIComponent(U.view === 'learn' ? U.lessonId || '' : ''));
    applyState(await r.json());
  } catch { /* SSE 的 onerror 会显示断开提示 */ }
}
async function act(action, args = {}, before) {
  let j;
  try {
    const r = await fetch('/api/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, args, set: U.setId || '', lesson: U.view === 'learn' ? U.lessonId || '' : '' }) });
    j = await r.json();
  } catch { toast('无法连接本地服务', 'x'); return null; }
  if (!j.ok) { toast(j.error || '操作失败', 'x'); if (j.state) applyState(j.state); return null; }
  before && before(j.result);
  applyState(j.state);
  return j.result ?? true;
}
async function importData(text) {
  let j;
  try { j = await (await fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: text })).json(); }
  catch { toast('无法连接服务', 'x'); return; }
  if (!j.ok) { toast(j.error || '导入失败', 'x'); return; }
  if (j.state) applyState(j.state);
  const n = j.result.imported.length, k = j.result.skipped.length;
  toast(k ? `已导入 ${n} 个主题，跳过了 ${k} 个文件` : `已导入 ${n} 个主题`);
}
function applyState(s) {
  const prev = D;
  const prevKey = prev ? ctxKey() : null, prevLen = prev ? threadOf(prevKey).length : 0;
  D = s;
  if (!U.lang) U.lang = s.workspace?.uiLanguage === 'en' || (!s.topic && !/^zh/i.test(navigator.language || 'zh')) ? 'en' : 'zh';
  // 屏幕上用的语言和服务记下的不一样（比如新账号、浏览器是英文）：告诉服务一次，AI 老师提到页面和按钮时才会用屏幕上的名字
  if (!U.langSynced && s.workspace && U.lang !== (s.workspace.uiLanguage === 'en' ? 'en' : 'zh')) { U.langSynced = true; act('setUiLanguage', { language: U.lang }); }
  KP = Object.create(null);   // 没有原型：知识点 id 叫 __proto__ 也只是一个普通的键
  for (const c of s.syllabus?.chapters || []) for (const p of c.points) KP[p.id] = { ...p, chapter: c.title };
  if (!s.topic) U.view = 'welcome'; else if (U.view === 'welcome') U.view = 'today';
  if (s.set && !U.showSetup) U.setId = s.set.meta.id; else if (!s.set) U.setId = null;
  if (U.planSel == null && s.plan && s.stats?.planDay) U.planSel = s.stats.planDay;
  if (prev?.topic && s.topic && prev.topic.id === s.topic.id) {
    const pa = prev.assistant?.length || 0, na = s.assistant?.length || 0;
    const seeing = ctxKey() === 'assistant' && (narrow() ? U.drawer : U.panel);
    if (na > pa && s.assistant[na - 1].role === 'agent' && !seeing) { U.unread = true; toast('AI 老师在学习助手里给你发了消息', 'spark'); }
    if (prev.syllabus?.status !== 'draft' && s.syllabus?.status === 'draft' && U.view !== 'kps' && s.topic.placement !== 'pending') toast('知识点树草稿已生成，去「知识点」页确认', 'kps');
    if (prev.plan?.status !== 'draft' && s.plan?.status === 'draft' && U.view !== 'plan') toast('学习计划草稿已生成，去「计划」页确认', 'plan');
    const ps = prev.set, ns = s.set;
    if (ps && ns && ps.meta.id === ns.meta.id && ps.meta.status === 'generating' && ns.meta.status === 'ready') toast(`${num(ns.meta.total)} 道题已全部生成`);
  }
  render();
  if (prevKey === ctxKey() && threadOf(ctxKey()).length > prevLen) scrollPanel();
}
function connect() {
  let t = null;
  const live = () => { if (!U.connected) { U.connected = true; } clearTimeout(t); t = setTimeout(refresh, 20); };
  const lost = () => { if (U.connected) { U.connected = false; render(); } };
  const es = new EventSource('/api/events');
  es.onmessage = live;
  es.onerror = lost;
}
function scrollPanel() { requestAnimationFrame(() => { const b = document.getElementById('pbody'); if (b) b.scrollTop = b.scrollHeight; }); }

// ---------- practice actions ----------
function freeze(q) {
  const k = rkey(q);
  U.spent[k] = (U.spent[k] || 0) + (Date.now() - U.qt0) / 1000;
  U.qt0 = Date.now();
}
function go(i) {
  const s = cset(); if (!s) return;
  if (i < 0 || i >= s.meta.total) return;
  if (i >= s.questions.length) { toast('这道题还在生成中…', 'clock'); return; }
  const q = cq(); if (q && !ansOf(q.id)) freeze(q); else U.qt0 = Date.now();
  U.idx[s.meta.id] = i; U.flagOpen = null;
  render(true);
}
function pick(k) {
  const q = cq(); if (!q || q.type === 'short' || ansOf(q.id) || finished(cset())) return;
  const key = rkey(q), cur = U.resp[key] || [];
  U.resp[key] = q.type === 'multiple' ? (cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k]) : [k];
  render();
}
async function submit() {
  const s = cset(), q = cq(); if (!s || !q || U.busy) return;
  if (ansOf(q.id) || finished(s)) return next();
  const key = rkey(q);
  let response;
  if (q.type === 'short') {
    response = (U.drafts['short:' + key] || '').trim();
    if (response.length < 2) { shakeCard(); toast('先写下你的回答再提交', 'note'); return; }
  } else {
    response = U.resp[key] || [];
    if (!response.length) { shakeCard(); return; }
  }
  freeze(q);
  U.busy = true; U.anim = true;
  const ok = await act('answer', { setId: s.meta.id, qid: q.id, response, timeSpentSec: Math.round(U.spent[key] || 0) });
  U.busy = false;
  if (!ok) return;
  const ns = cset();
  if (ns && ns.meta.feedback === 'whole') {
    const nx = ns.questions.findIndex((qq, i) => i > cidx() && !ns.answers[qq.id]);
    if (nx >= 0) setTimeout(() => go(nx), 160);
  } else if (narrow() && ns && shown(ns.answers[q.id]) && !ns.answers[q.id].correct) { /* 窄屏下答错时，讲解在抽屉里，结果条上有入口 */ }
}
function next() {
  const s = cset(); if (!s) return;
  const i = cidx();
  if (i < s.meta.total - 1) {
    if (i + 1 >= s.questions.length) { toast('下一题还在生成中，稍等几秒…', 'clock'); return; }
    go(i + 1);
  } else if (U.reviewing) A.backsum();
  else if (allAnswered(s)) finish(false);
}
function finish(ask = true) {
  const s = cset(); if (!s || finished(s)) return;
  const left = s.meta.total - Object.keys(s.answers).length;
  const run = () => { U.reviewing = false; U.anim = true; act('finishSet', { setId: s.meta.id }); };
  if (left > 0 && ask) U.modal = { type: 'confirm', title: s.meta.feedback === 'whole' ? '现在交卷？' : '结束这组练习？', text: `还有 ${left} 道题没有作答，结束后它们不会计入成绩。`, ok: s.meta.feedback === 'whole' ? '交卷' : '结束本组', run };
  else return run();
  render();
}
function shakeCard() { const c = document.querySelector('.qcard'); if (c) { c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); } }
function send(text, key) {
  key = key || ctxKey();
  text = (text || '').trim(); if (!text) return;
  U.drafts['chat:' + key] = '';
  const args = key === 'assistant' ? { scope: 'assistant', text } : { scope: 'question', setId: cset().meta.id, qid: cq().id, text };
  act('chat', args).then(scrollPanel);
}
function openPanel(focus) {
  if (narrow()) U.drawer = true; else U.panel = true;
  render();
  if (focus) setTimeout(() => document.getElementById('chatInput')?.focus(), 60);
}
function startSet(cfg) {
  return act('createSet', cfg, r => { U.showSetup = false; U.reviewing = false; U.setId = r.setId; U.view = 'practice'; U.qt0 = Date.now(); U.anim = true; });
}

// ---------- render: top & nav ----------
/** 现在连着的是哪个 AI 工具（AI 老师 Code、Codex…）；它没报名字时就叫 AI 老师。 */
const agentName = () => D.agent.name || 'AI 老师';
function renderTop() {
  const st = D.agent.status;
  const bgRun = D.agent.kind === 'background';
  const label = st === 'offline' ? 'AI 老师离线' : st === 'standby' ? 'AI 老师待命' : st === 'busy' ? (D.agent.task || '处理中') : 'AI 老师在线';
  const t = D.stats;
  return `<header class="top">
    <div class="brand"><div class="logo">${LOGO}</div><span class="bt">随学</span></div>
    ${D.topic ? `<div class="popwrap"><button class="topic-btn" data-a="pop" data-v="topic"><span class="tname">${esc(D.topic.title)}</span>${ic('chev')}</button>${U.pop === 'topic' ? topicPop() : ''}</div>` : ''}
    <div class="spacer"></div>
    ${t && t.pace === 'self' ? `<button class="today-mini" data-a="nav" data-v="today" title="已学的知识点">已学 <b style="color:var(--text)">${num(t.learned)}</b>/${num(t.kpTotal)}<div class="minibar"><i style="width:${t.kpTotal ? num(Math.min(100, t.learned / t.kpTotal * 100)) : 0}%"></i></div></button>` : t ? `<button class="today-mini" data-a="nav" data-v="today" title="今日进度">今日 <b style="color:var(--text)">${num(t.todayDone)}</b>/${num(t.todayTarget)}<div class="minibar"><i style="width:${num(Math.min(100, t.todayDone / t.todayTarget * 100))}%"></i></div></button>` : ''}
    <div class="popwrap"><button class="agent-pill" data-a="pop" data-v="agent" title="${esc(label)}"><span class="sdot ${esc(st)}"></span><span class="txt">${esc(label)}</span>${bgRun ? '<span class="chip accent bgtag">后台</span>' : ''}${D.agent.queued && st === 'offline' ? `<span class="chip warn">${num(D.agent.queued)} 排队</span>` : ''}</button>${U.pop === 'agent' ? agentPop() : ''}</div>
    <button class="iconbtn ${U.unread ? 'unread' : ''} ${(narrow() ? U.drawer : U.panel) ? 'on' : ''}" data-a="panel" title="AI 侧边栏">${ic('panel')}</button>
    <div class="popwrap"><button class="avatar ${U.pop === 'me' ? 'on' : ''}" data-a="pop" data-v="me" title="设置">${ic('user')}</button>${U.pop === 'me' ? mePop() : ''}</div>
  </header>`;
}
// 右上角的设置菜单：学习文件夹、语言、外观、快捷键、导出和导入。
function mePop() {
  const seg = (act, cur, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${cur === v ? 'on' : ''}" data-a="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;
  return `<div class="popover mepop" style="right:0">
    <div class="mhead"><div class="faint">学习文件夹</div><div class="mono" title="${esc(D.workspace.path)}">${esc(shortPath(D.workspace.path))}</div></div>
    <div class="divider"></div>
    <div class="mrow"><span>界面语言</span>${seg('setlang', U.lang === 'en' ? 'en' : 'zh', [['zh', '<span data-content>中文</span>'], ['en', 'English']])}</div>
    <div class="mrow"><span>外观</span>${seg('settheme', U.theme, [['auto', '自动'], ['light', '浅色'], ['dark', '深色']])}</div>
    <button class="opt-line" data-a="help">${ic('keyboard')}<span>快捷键</span><span class="kbd" style="margin-left:auto">?</span></button>
    <div class="divider"></div>
    <a class="opt-line" href="/api/export" download>${ic('download')}<span>导出学习数据</span></a>
    <button class="opt-line" data-a="importdata">${ic('upload')}<span>导入学习数据</span></button>
  </div>`;
}
function agentPop() {
  const st = D.agent.status;
  const desc = {
    online: 'AI 老师正在等待你的操作。生成题目、提问都会立刻被处理。',
    busy: 'AI 老师正在处理：' + esc(D.agent.task || '上一个请求'),
    offline: 'AI 老师现在没有在监听。客观题作答、看讲解、错题重练都可以照常使用；出题、提问、简答判分会先排队，AI 老师上线后自动处理。',
    standby: '现在没有终端会话。你在页面上出题、提问时，随学会在后台启动 AI 老师来处理，第一次响应要多等几秒。',
  }[st];
  const bg = D.agent.background || {}, bgRun = D.agent.kind === 'background';
  const wait = s => ((s = num(s)) >= 90 ? `${Math.round(s / 60)} 分钟后自动重试` : `${s} 秒后自动重试`);
  return `<div class="popover" style="right:0">
    <div class="row" style="margin-bottom:6px"><span class="sdot ${esc(st)}"></span><b>${st === 'offline' ? '离线' : st === 'standby' ? '待命' : st === 'busy' ? '处理中' : '在线'}</b><span class="faint" style="margin-left:auto;font-size:12px">${D.agent.demo ? '演示模式 · 模拟 Agent' : bgRun ? `${esc(agentName())}${bg.actual ? ` · ${esc(bg.actual.label)}` : ''} · 后台运行` : st === 'online' || st === 'busy' ? `${esc(agentName())} · 终端会话` : ''}</span></div>
    <div class="muted" style="font-size:12.5px;line-height:1.6">${bgRun && st === 'online' ? 'AI 老师正在后台运行，等待你的操作。空闲几分钟后会自动退出，有新的请求时再启动。' : desc}</div>
    ${bg.error ? `<div class="bgerr">${ic('flag')}<div class="grow"><div>${esc(bg.error.message)}</div><div class="faint">${bg.retryInSec ? wait(bg.retryInSec) : ''}</div></div><button class="btn sm" data-a="bgretry">现在重试</button></div>` : ''}
    ${st === 'offline' ? `<div class="notecard" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${ic('terminal')}<span>在终端里打开你的 AI 工具，输入</span><code>/learn</code><span>，或者说「开始学习」</span></div>` : ''}
    ${D.agent.queued ? `<div class="faint" style="font-size:12px;margin-top:8px">${num(D.agent.queued)} 个请求在排队</div>` : ''}
    ${D.agent.demo ? '' : `<div class="divider" style="margin:12px 0 10px"></div>
    <div class="bgrow"><div class="grow"><b>后台运行</b><div class="faint">没有终端会话时，自动在后台启动 AI 工具来处理请求。用的是它自己的订阅登录，不用 API Key。</div></div><button class="switch ${bg.enabled ? 'on' : ''}" data-a="bgtoggle" role="switch" aria-checked="${!!bg.enabled}" title="后台运行"><i></i></button></div>
    ${bg.enabled && bg.agents ? `<div class="bgset"><span>AI 工具</span><div class="seg">${bg.agents.map(x => `<button class="${x.id === bg.agent ? 'on' : ''}" data-a="bgagent" data-v="${esc(x.id)}" ${x.installed ? '' : 'disabled title="这台电脑上没有安装"'}>${esc(x.label)}</button>`).join('')}</div></div>
    ${bgModelRow(bg)}` : ''}`}
    <div class="divider" style="margin:12px 0 8px"></div>
    <div class="faint" style="font-size:11.5px">学习文件夹</div><div class="mono" style="font-size:11.5px;word-break:break-all">${esc(D.workspace.path)}</div>
  </div>`;
}
/** 后台用的模型：选单里是「默认」、这个 AI 工具的模型，最后是「自定义…」（本机模型等列表里没有的）。
    存着的名字不分大小写地对上列表就选中那一项，对不上就显示成自定义。下面一行是实际用的模型。 */
function bgModelRow(bg) {
  const list = bg.models || [], cur = bg.model || '';
  const hit = cur && list.find(m => m.id.toLowerCase() === cur.toLowerCase());
  const custom = U.bgCustom || (cur && !hit);
  const val = custom ? '__custom' : hit ? hit.id : '';
  const opts = [['', bg.defaultModel ? `默认 · ${bg.defaultModel}` : '默认'], ...list.map(m => [m.id, m.label]), ['__custom', '自定义…']];
  const a = bg.actual;
  return `<div class="bgset"><label for="bgPick">模型</label><span class="selwrap"><select id="bgPick">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${ic('chev')}</span></div>
    ${custom ? `<div class="bgset"><span></span><input id="bgModel" value="${esc(U.bgModel ?? cur)}" placeholder="模型名，例如 ollama/qwen3" maxlength="100" spellcheck="false" autocomplete="off"></div>` : ''}
    ${a ? `<div class="bgnow faint">${bg.running ? '正在使用' : '上次使用'} ${esc(a.label)}${a.label.toLowerCase() !== a.id.toLowerCase() ? ` <span class="mono">${esc(a.id)}</span>` : ''}</div>` : ''}`;
}
function topicPop() {
  return `<div class="popover" style="left:0;width:270px;padding:8px">
    ${D.workspace.topics.filter(t => !t.archived).map(t => `<button class="opt-line" data-a="seltopic" data-v="${esc(t.id)}"><div style="flex:1;min-width:0"><b>${esc(t.title)}</b></div>${t.id === D.workspace.current ? ic('check') : ''}</button>`).join('')}
    <div class="divider" style="margin:6px 0"></div>
    <button class="opt-line" data-a="topicsettings">${ic('note')}<span>主题设置</span><span class="faint" style="margin-left:auto;font-size:12px" data-content>${esc(langLabel(D.topic.language))} / ${esc(langLabel(D.topic.explainLanguage || D.topic.language))}</span></button>
    <button class="opt-line" data-a="newtopic">${ic('plus')}<span>新建学习主题</span></button>
    ${archivedList(true)}
  </div>`;
}
/** 已归档的主题：平时收着，点开后每个都可以恢复。 */
function archivedList(inPop) {
  const arch = D.workspace.topics.filter(t => t.archived);
  if (!arch.length) return '';
  const rows = arch.map(t => `<div class="opt-line arch"><div style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" data-content>${esc(t.title)}</div><button class="btn sm" data-a="unarchive" data-v="${esc(t.id)}">恢复</button></div>`).join('');
  if (!inPop) return `<div class="card archcard"><div class="h2">${ic('archive')} 已归档的主题</div>${rows}</div>`;
  return `<div class="divider" style="margin:6px 0"></div><button class="opt-line" data-a="showarch">${ic('archive')}<span>已归档</span><span class="faint" style="margin-left:auto;font-size:12px">${arch.length}</span>${ic(U.showArch ? 'up' : 'chev')}</button>${U.showArch ? rows : ''}`;
}
function renderNav() {
  const s = D.set, live = s && !finished(s) && s.meta.status !== 'failed' && s.meta.id === D.activeSetId;
  const items = [
    ['today', '今日', ''],
    ['learn', '学习', learnTodo().length ? `<span class="badge">${learnTodo().length}</span>` : ''],
    ['practice', '练习', D.activeSetId ? `<span class="badge live">${live ? Object.keys(s.answers).length + '/' + num(s.meta.total) : '进行中'}</span>` : ''],
    ['wrong', '错题本', D.stats.wrongCount ? `<span class="badge">${num(D.stats.wrongCount)}</span>` : ''],
    ['kps', '知识点', D.syllabus?.status === 'draft' ? '<span class="badge live">待确认</span>' : ''],
    ['plan', selfPaced() ? '路径' : '计划', D.plan?.status === 'draft' ? '<span class="badge live">待确认</span>' : !D.plan ? '' : selfPaced() ? `<span class="badge">${num(D.stats.learned)}/${num(D.stats.kpTotal)}</span>` : `<span class="badge">${num(D.stats.planDay)}/${num(D.stats.planDays)}</span>`],
    ...(D.features?.sources ? [['sources', '资料', (n => (n ? `<span class="badge live">${num(n)}</span>` : ''))((D.sources || []).filter(x => x.status === 'proposed').length)]] : []),
    ['stats', '统计', ''],
  ];
  return `<nav class="nav">${items.map(([v, l, b]) => `<button class="navi ${U.view === v ? 'on' : ''}" data-a="nav" data-v="${v}" title="${l}">${ic(v)}<span class="lbl">${l}</span>${b}</button>`).join('')}
    <div class="navfoot"><div>学习文件夹</div><div class="path" title="${esc(D.workspace.path)}">${esc(shortPath(D.workspace.path))}</div><div style="margin-top:4px">按 <span class="kbd">?</span> 查看快捷键</div></div></nav>`;
}

// ---------- render: welcome / today ----------
function topicForm(inModal) {
  return `<div class="form">
    <label for="ntTitle">想学什么？</label><input id="ntTitle" placeholder="例如：Python、线性代数、雅思词汇" value="${esc(U.nt.title)}" maxlength="60" autocomplete="off">
    <label for="ntGoal">目标或背景 <span class="faint" style="font-weight:400">（可选）</span></label><textarea id="ntGoal" placeholder="例如：零基础，想在一个月内能用 Python 做数据分析">${esc(U.nt.goal)}</textarea>
    ${langFields('nt', U.nt.lang || U.lang, U.nt.explain || U.lang)}
    <label>学习节奏</label>
    <div class="modes startmodes">
      <button class="mode ${(U.nt.pace || 'self') === 'self' ? 'on' : ''}" data-a="ntpace" data-v="self"><div class="t">自定进度</div><div class="d">不设日期，按知识点顺序想学就学</div></button>
      <button class="mode ${U.nt.pace === 'scheduled' ? 'on' : ''}" data-a="ntpace" data-v="scheduled"><div class="t">按日程</div><div class="d">AI 老师把知识点排进日历，每天有任务</div></button>
    </div>
    <label>怎么开始</label>
    <div class="modes startmodes ${D?.features?.sources ? 'three' : ''}">
      <button class="mode ${U.nt.placement || U.nt.fromSources ? '' : 'on'}" data-a="ntmode" data-v="ask"><div class="t">回答几个问题</div><div class="d">告诉 AI 老师你的基础和目标，马上开始</div></button>
      <button class="mode ${U.nt.placement ? 'on' : ''}" data-a="ntmode" data-v="quiz"><div class="t">先做摸底测试</div><div class="d">约 10 道题，按你的实际水平推荐知识点和计划</div></button>
      ${D?.features?.sources ? `<button class="mode ${U.nt.fromSources ? 'on' : ''}" data-a="ntmode" data-v="sources"><div class="t">从我的资料开始</div><div class="d">教材 PDF、笔记或代码库：讲义和题目都依据它，并标出原文出处</div></button>` : ''}
    </div>
    <div class="${inModal ? 'acts' : ''}" style="${inModal ? '' : 'margin-top:20px'}">${inModal ? '<button class="btn" data-a="closemodal">取消</button>' : ''}<button class="btn primary ${inModal ? '' : 'lg'}" data-a="createtopic">${ic('spark')} 开始规划</button></div>
  </div>`;
}
const langLabel = c => (LANGS.find(l => l[0] === c) || [c, c || '中文'])[1];
function langFields(prefix, q, e) {
  const sel = (id, val, hint) => `<select id="${id}" title="${hint}">${(LANGS.some(l => l[0] === val) ? LANGS : [...LANGS, [val, val]]).map(([c, l]) => `<option value="${esc(c)}" ${c === val ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="langrow"><div><label for="${prefix}Lang">题目语言</label>${sel(prefix + 'Lang', q, '题目的题干和选项用什么语言')}</div><div><label for="${prefix}Explain">讲解语言</label>${sel(prefix + 'Explain', e, '讲解、提示和对话用什么语言')}</div></div>`;
}
/** 当前主题的题目语言和讲解语言，点一下就能改。放在出题的地方，避免和"界面语言"混淆。 */
function langChips() {
  const q = D.topic.language || 'zh', e = D.topic.explainLanguage || q;
  return `<button class="langchips" data-a="topicsettings" title="修改题目语言和讲解语言"><span>题目：</span><b data-content>${esc(langLabel(q))}</b><span> · 讲解：</span><b data-content>${esc(langLabel(e))}</b>${ic('chev')}</button>`;
}
function renderWelcome() {
  return `<div class="welcome fade-in">
    <div class="logo" style="width:44px;height:44px;border-radius:13px;margin-bottom:18px">${LOGO}</div>
    <h1 class="h1" style="font-size:26px">欢迎使用随学</h1>
    <p class="muted" style="margin:8px 0 6px;font-size:14.5px">告诉我你想学什么。AI 老师会先问你几个问题，然后生成知识点树和学习计划，由你确认后开始出题。</p>
    ${offline() ? `<div class="banner draft" style="margin-top:14px">${ic('terminal')}<div class="grow">AI 老师现在不在线。你可以先新建主题，然后在终端里打开你的 AI 工具，输入 <code>/learn</code>。</div></div>` : ''}
    <div class="card" style="margin-top:16px;padding:8px 24px 24px">${topicForm(false)}</div>
    ${archivedList(false)}
  </div>`;
}
function onboarding() {
  const syl = D.syllabus, plan = D.plan;
  const s1 = !!syl, s2 = syl?.status === 'confirmed', s3 = plan?.status === 'confirmed';
  if (s1 && s2 && s3) return '';
  const cur = !s1 ? 1 : !s2 ? 2 : 3;
  if (D.topic.fromSources === 'pending') return sourcesStartCard();
  if (D.topic.placement === 'pending') return placementCard();
  const step = (n, done, t, d, btn) => `<div class="step ${done ? 'done' : cur === n ? 'cur' : ''}"><div class="no">${done ? ic('check') : n}</div><div style="flex:1;min-width:0"><div class="t">${t}</div><div class="d">${d}</div></div>${!done && cur === n ? btn : ''}</div>`;
  return `<section class="card" style="margin-top:20px">
    <div class="h2">${ic('spark')} 开始之前：和 AI 老师一起制定计划</div>
    <div class="steps">
      ${step(1, s1, '回答 AI 老师的几个问题', '基础、目标、想多少天学完或每天做多少题。在右侧的学习助手里回答。', `<button class="btn primary sm" data-a="openchat">去回答</button>`)}
      ${step(2, s2, '确认知识点树', syl ? `AI 老师生成了 ${Object.keys(KP).length} 个知识点，看看有没有要增删的。` : 'AI 老师会根据你的回答生成知识点树。', `<button class="btn primary sm" data-a="nav" data-v="kps">去确认</button>`)}
      ${step(3, s3, '确认学习计划', plan ? (plan.steps ? `路径草稿：共 ${num(plan.steps.length)} 站，没有日期。` : `计划草稿：${num(plan.days)} 天，每天 ${num(plan.dailyCount)} 题。`) : '确认知识点树之后，AI 老师会排出每天的安排。', plan ? `<button class="btn primary sm" data-a="nav" data-v="plan">去确认</button>` : `<span class="faint" style="font-size:12.5px">${pendingFor('assistant') && !offline() ? 'AI 老师正在准备…' : '等待 AI 老师'}</span>`)}
    </div>
  </section>`;
}
/** 选了"先做摸底测试"的主题：测试做完之前显示这张卡片。 */
function placementCard() {
  const syl = D.syllabus, replied = (D.assistant || []).some(m => m.role === 'user');
  const active = D.activeSetId && D.sets.find(x => x.id === D.activeSetId);
  const row = (n, cls, t, d, btn) => `<div class="step ${cls}"><div class="no">${cls === 'done' ? ic('check') : n}</div><div style="flex:1;min-width:0"><div class="t">${t}</div><div class="d">${d}</div></div>${btn || ''}</div>`;
  const quizBtn = !syl ? `<span class="faint" style="font-size:12.5px">${offline() ? '等待 AI 老师' : 'AI 老师正在准备…'}</span>`
    : active ? `<button class="btn primary sm" data-a="resume">继续测试</button>`
    : `<button class="btn primary sm" data-a="startplacement">开始摸底测试</button>`;
  return `<section class="card" style="margin-top:20px">
    <div class="h2">${ic('target')} 先做摸底测试，再定学什么</div>
    <div class="steps">
      ${row(1, replied ? 'done' : '', '告诉 AI 老师你的目标和节奏', '学习目标、想多少天学完或每天做多少题。在右侧的学习助手里回答，可以和测试同时进行。', replied ? '' : `<button class="btn sm" data-a="openchat">去回答</button>`)}
      ${row(2, 'cur', '做摸底测试', '约 10 道客观题，由易到难。不会的直接选"我不会"，比猜更准。做完统一看结果。', quizBtn)}
      ${row(3, '', '确认 AI 老师推荐的知识点树和计划', 'AI 老师会根据测试结果去掉你已经会的、补上缺的，再排出计划。')}
    </div>
    <div style="margin-top:6px"><button class="btn sm ghost" data-a="skipplacement">跳过测试，直接规划</button></div>
  </section>`;
}
// ---------- 学习节奏：按日程 / 自定进度 ----------
// 两种方式共用同一条路径，区别只是有没有日期。任何时候界面上只出现其中一种方式的东西。
const selfPaced = () => D.stats?.pace === 'self';
const md2 = d => (d = String(d ?? ''), `${+d.slice(5, 7)}/${+d.slice(8)}`);
/** 节奏标签：今日页和计划页都有，是切换节奏的唯一入口。 */
function paceChip() {
  const self = selfPaced(), p = D.plan;
  return `<button class="langchips pacechip" data-a="pacedlg" title="切换学习节奏">${ic(self ? 'kps' : 'plan')}<b>${self ? '自定进度' : '按日程'}</b>${!self && p?.startDate ? `<span data-content> · ${md2(p.startDate)}–${md2(p.endDate)}</span>` : ''}</button>`;
}
/** 自定进度的路径上，某一站的状态。 */
function stepState(st, nextStep) {
  const todo = st.newPoints.filter(id => !M(id).attempts).length;
  if (!todo) return 'done';
  if (st.step === nextStep) return 'next';
  return todo < st.newPoints.length ? 'doing' : 'later';
}
const nextStepNo = () => (D.plan?.steps || []).find(st => st.newPoints.some(id => !M(id).attempts))?.step ?? null;

/** 计划里某一天还没学过的新知识点。 */
const dayTodo = p => (p?.newPoints || []).filter(id => !M(id).attempts);
/** 计划里某一天的状态：当天做过题 done；过去没做但知识点后来都学了 madeup；还没到但已经学完 early。 */
function dayState(p) {
  if (D.stats.days?.[p.date]?.done) return 'done';
  if (p.date === D.today) return 'today';
  const covered = p.newPoints.length > 0 && !dayTodo(p).length;
  return p.date < D.today ? (covered ? 'madeup' : 'missed') : (covered ? 'early' : 'future');
}
/** 点「练这一天」时出哪些知识点：有没学过的就只练没学过的，否则把这一天的知识点再练一遍。 */
const dayPicks = p => dayTodo(p).length ? dayTodo(p) : (p?.newPoints || []);
const dayCount = p => Math.max(5, Math.min(10, dayPicks(p).length * 5));   // 每个知识点约 5 题，最多 10 题
/** 之前的计划日里落下、到今天还没学的知识点。 */
const overduePoints = () => D.plan?.status === 'confirmed' ? [...new Set((D.plan.schedule || []).filter(p => p.date < D.today).flatMap(dayTodo))] : [];
function todayCount() { const t = D.stats; if (t.pace === 'self') return Math.max(5, Math.min(15, (D.plan?.perSession || 2) * 5)); const left = t.todayTarget - t.todayDone; return Math.max(5, Math.min(10, left > 0 ? left : 10)); }
function renderToday() {
  const t = D.stats, hasSyl = !!D.syllabus;
  const weak = t.weak.slice(0, 5);
  const notes = Object.entries(D.notes || {}).flatMap(([id, arr]) => arr.map(n => ({ ...n, id }))).sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 3);
  const d = new Date(), wd = '日一二三四五六'[d.getDay()];
  const self = selfPaced();
  const planLine = self ? (D.syllabus ? ` · 已学 ${num(t.learned)} / ${num(t.kpTotal)} 个知识点` : '') : D.plan ? ` · 计划第 ${num(t.planDay)} 天 / 共 ${num(t.planDays)} 天` : '';
  const active = D.activeSetId;
  return `<div class="page fade-in">
    <div class="eyebrow">${d.getMonth() + 1} 月 ${d.getDate()} 日 星期${wd}${planLine}</div>
    <h1 class="h1">${greet()}，${!self && t.todayDone >= t.todayTarget ? '今天的目标已完成 🎉' : t.totalAnswered ? `继续今天的 ${esc(D.topic.title)} 吧` : `开始学习 ${esc(D.topic.title)}`}</h1>
    ${onboarding()}
    ${hasSyl && D.topic.placement !== 'pending' ? `<section class="card hero" style="margin-top:20px">
      ${self ? ring(t.kpTotal ? t.learned / t.kpTotal : 0, 132, 11, 'var(--accent)', `<div><div style="font-size:30px;font-weight:700;letter-spacing:-.03em">${num(t.learned)}<span class="faint" style="font-size:16px;font-weight:500">/${num(t.kpTotal)}</span></div><div class="faint" style="font-size:12px">已学知识点</div></div>`)
        : ring(t.todayDone / t.todayTarget, 132, 11, 'var(--accent)', `<div><div style="font-size:30px;font-weight:700;letter-spacing:-.03em">${num(t.todayDone)}<span class="faint" style="font-size:16px;font-weight:500">/${num(t.todayTarget)}</span></div><div class="faint" style="font-size:12px">今日题目</div></div>`)}
      <div class="tasks">
        <div class="h2" style="margin-bottom:4px">${self ? '下一站' : '今日任务'}</div>
        <div class="task"><span class="tic" style="background:var(--accent-soft);color:var(--accent-text)">${ic('spark')}</span><div style="flex:1;min-width:0">${t.newToday.length ? `${self ? '接下来' : '新知识点'}：<b>${t.newToday.slice(0, 4).map(kpTitle).map(esc).join(SEP())}</b>${t.newToday.length > 4 ? ` 等 ${num(t.newToday.length)} 个` : ''}` : self ? '知识点都学过了，以巩固为主' : '今天没有新的知识点，以巩固为主'}</div></div>
        <div class="task"><span class="tic" style="background:var(--warn-soft);color:var(--warn)">${ic('refresh')}</span><div style="flex:1;min-width:0">${t.due.length ? `${self ? '可以复习' : '到期复习'}：${t.due.slice(0, 3).map(kpTitle).map(esc).join(SEP())}${t.due.length > 3 ? ' 等' : ''} <b>${num(t.due.length)} 个知识点</b>` : self ? '现在没有需要复习的知识点' : '今天没有到期要复习的知识点'}</div></div>
        <div class="task"><span class="tic" style="background:var(--bad-soft);color:var(--bad)">${ic('wrong')}</span><div style="flex:1;min-width:0">${t.wrongCount ? `错题本中有 <b>${num(t.wrongCount)} 道题待重练</b>` : '错题本是空的'}</div>${t.wrongCount && !active ? `<button class="btn sm ghost" data-a="redo">重练 ${ic('arrow')}</button>` : ''}</div>
        <div class="row" style="margin-top:10px;flex-wrap:wrap">
          ${active ? `<button class="btn primary lg" data-a="resume">${ic('arrow')} 继续进行中的练习</button>`
            : learnTodo().length ? `<button class="btn primary lg" data-a="learnfirst">${ic('learn')} 先学再练 · ${learnTodo().length} 个新知识点</button><button class="btn lg" data-a="starttoday">${ic('bolt')} 直接练 · ${todayCount()} 题</button>`
            : `<button class="btn primary lg" data-a="starttoday">${ic('bolt')} ${self ? '学下一站' : '开始今日练习'} · ${todayCount()} 题</button>`}
          <span class="faint" style="font-size:12.5px">${offline() ? 'AI 老师离线：请求会排队，上线后开始出题' : active ? '' : '题目分批生成，第一批出来就能开始作答'}</span>
        </div>
        ${!active && overduePoints().length ? `<div class="row" style="gap:8px;font-size:12.5px;color:var(--warn)">${ic('refresh')}<span>今日练习会先补上之前落下的 ${overduePoints().length} 个知识点</span><button class="btn sm ghost" data-a="nav" data-v="plan">看计划</button></div>` : ''}
        <div class="row" style="flex-wrap:wrap;gap:8px">${langChips()}${D.plan || D.topic.pace ? paceChip() : ''}${self && D.plan ? `<span class="persess"><span>一次学</span><span class="seg">${[1, 2, 3].map(n => `<button class="${(D.plan.perSession || 2) === n ? 'on' : ''}" data-a="persession" data-v="${n}">${n}</button>`).join('')}</span><span>个新知识点</span></span>` : ''}</div>
      </div>
    </section>
    ${statTiles()}
    <div class="grid2">
      <section class="card">
        <div class="h2">${ic('target')} 薄弱知识点</div>
        <div style="margin-top:8px">${weak.length ? weak.map(id => `<div class="kprow"><div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(kpTitle(id))}</div>${mbar(M(id).m, 'var(--warn)')}<div class="faint mono" style="font-size:12px;text-align:right">${pct(M(id).m)}</div><button class="btn sm ghost" data-a="practicekp" data-v="${esc(id)}">练</button></div>`).join('') : '<div class="faint" style="padding:14px 0;font-size:13px">还没有薄弱点。做几组题之后，掌握度低于 60% 的知识点会出现在这里。</div>'}</div>
      </section>
      <section class="card">
        <div class="h2">${ic('note')} AI 老师的笔记</div>
        ${notes.length ? notes.map(n => `<div class="notecard"><div class="who">${esc(n.at)} · ${esc(kpTitle(n.id))} · ${esc(n.kind)}</div>${fmt(n.text)}</div>`).join('') : '<div class="faint" style="padding:14px 0 4px;font-size:13px">在题目侧边栏追问时，AI 老师发现的误区会记在这里，并用来安排之后的题目。</div>'}
        <div class="h2" style="margin-top:18px">最近练习${D.sets.length ? `<span style="flex:1"></span><button class="btn sm ghost" data-a="nav" data-v="stats">全部 ${ic('right')}</button>` : ''}</div>
        ${D.sets.length ? D.sets.slice(0, 4).map(h => `<button class="histrow" data-a="openset" data-v="${esc(h.id)}"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.title)} <span class="faint">${esc(h.id.slice(5, 10))}</span></span>${h.status === 'finished' ? `<span class="chip ${h.score >= .8 ? 'ok' : h.score >= .6 ? 'accent' : 'warn'}">${Math.round((h.score || 0) * 100)} 分</span>` : h.status === 'failed' ? '<span class="chip bad">失败</span>' : '<span class="chip accent">进行中</span>'}</button>`).join('') : '<div class="faint" style="padding:10px 0;font-size:13px">还没有练习记录。</div>'}
      </section>
    </div>` : ''}
  </div>`;
}

function statTiles() {
  const t = D.stats;
  return `<div class="stats">
      <div class="card stat"><div class="v">${num(t.streak)} 天</div><div class="l">连续学习</div></div>
      <div class="card stat"><div class="v">${num(t.totalAnswered)}</div><div class="l">累计做题</div></div>
      <div class="card stat"><div class="v">${t.totalAnswered ? pct(t.accuracy) : '—'}</div><div class="l">总体正确率</div></div>
      <div class="card stat"><div class="v">${num(t.mastered)}<span class="faint" style="font-size:14px">/${num(t.kpTotal)}</span></div><div class="l">已掌握知识点</div></div>
    </div>`;
}

// ---------- render: stats（图表 + 练习记录）----------
const dayShift = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const mdShort = md2;
const heatLevel = e => (!e.attempts ? 0 : 1 + Math.min(4, Math.floor((e.m || 0) * 5)));   // 0 = 没学过；1–5 = 掌握度每 20% 一档
function chartFrame(yLabels, body, days) {
  const xl = [days[0], days[Math.floor((days.length - 1) / 2)], days[days.length - 1]].map(d => mdShort(d.date));
  return `<div class="chart"><div class="yax">${yLabels.map(l => `<span>${l}</span>`).join('')}</div><div class="plot"><i class="gl" style="top:0"></i><i class="gl" style="top:50%"></i><i class="gl base" style="top:100%"></i>${body}</div><div></div><div class="xax"><span>${xl[0]}</span><span>${xl[1]}</span><span>${xl[2]}</span></div></div>`;
}
function renderStats() {
  const t = D.stats, n = U.statRange;
  const days = Array.from({ length: n }, (_, i) => { const date = dayShift(D.today, i - n + 1), r = t.days?.[date] || {}, done = num(r.done), correct = num(r.correct); return { date, done, correct, acc: done ? correct / done : null }; });
  const tip = d => d.done ? `${d.date} · ${d.done} 题 · 答对 ${d.correct}（${pct(d.acc)}）` : `${d.date} · 没有练习`;
  const peak = Math.max(...days.map(d => d.done)), top = peak <= 10 ? 10 : Math.ceil(peak / 20) * 20;
  const sum = days.reduce((a, d) => a + d.done, 0), ok = days.reduce((a, d) => a + d.correct, 0), active = days.filter(d => d.done).length;
  const bars = `<div class="cols">${days.map(d => `<div class="col" data-tip="${esc(tip(d))}">${d.done ? `<i style="height:${num(Math.max(2, d.done / top * 100))}%"></i>` : ''}</div>`).join('')}</div>`;
  const pts = days.map((d, i) => (d.acc == null ? null : [i + .5, 100 - d.acc * 100])).filter(Boolean);
  const line = `${pts.length > 1 ? `<svg class="trend" viewBox="0 0 ${n} 100" preserveAspectRatio="none"><polyline points="${pts.map(p => p.join(',')).join(' ')}"/></svg>` : ''}<div class="cols">${days.map(d => `<div class="col" data-tip="${esc(tip(d))}">${d.acc == null ? '' : `<b class="dot" style="bottom:${num(d.acc * 100)}%"></b>`}</div>`).join('')}</div>`;
  const chapters = D.syllabus?.chapters || [];
  const kpTip = p => { const e = M(p.id); return e.attempts ? `${p.title} · 掌握度 ${pct(e.m)} · 作答 ${e.attempts} 次` : `${p.title} · 未开始`; };
  return `<div class="page fade-in">
    <div class="eyebrow">统计</div><h1 class="h1">${esc(D.topic.title)} 学习统计</h1>
    ${statTiles()}
    ${t.totalAnswered ? `<section class="card">
      <div class="h2">${ic('stats')} 每天做题量<span style="flex:1"></span><span class="seg">${[[14, '14 天'], [30, '30 天'], [90, '90 天']].map(([v, l]) => `<button class="${n === v ? 'on' : ''}" data-a="statrange" data-v="${v}">${l}</button>`).join('')}</span></div>
      <div class="chartsub">最近 ${n} 天做了 ${sum} 题，其中 ${active} 天有练习</div>
      ${chartFrame([top, top / 2, 0], bars, days)}
      <div class="h2" style="margin-top:22px">每天正确率</div>
      <div class="chartsub">${sum ? `最近 ${n} 天的正确率 ${pct(ok / sum)}` : `最近 ${n} 天没有练习`}</div>
      ${chartFrame(['100%', '50%', '0%'], line, days)}
    </section>` : `<div class="card empty"><div class="big">还没有数据</div>做完第一组练习后，这里会出现每天的做题量和正确率。</div>`}
    ${chapters.length ? `<section class="card" style="margin-top:16px">
      <div class="h2">${ic('kps')} 掌握度一览<span style="flex:1"></span><span class="hlegend"><i class="hcell s0"></i><span>未开始</span><span style="margin-left:10px">低</span>${[1, 2, 3, 4, 5].map(l => `<i class="hcell s${l}"></i>`).join('')}<span>高</span></span></div>
      <div class="chartsub">一格是一个知识点，颜色越深掌握得越好。点一格可以打开这个知识点。</div>
      <div class="heat">${chapters.map(c => `<div class="hrow"><div class="hl" data-content title="${esc(c.title)}">${esc(c.title)}</div><div class="hc">${c.points.map(p => `<button class="hcell s${heatLevel(M(p.id))}" data-a="kpjump" data-v="${esc(p.id)}" data-tip="${esc(kpTip(p))}"></button>`).join('')}</div></div>`).join('')}</div>
    </section>` : ''}
    <section class="card" style="margin-top:16px">
      <div class="h2">${ic('practice')} 练习记录 <span class="faint" style="font-weight:400;font-size:13px">${D.sets.length ? `最近 ${num(D.sets.length)} 组` : ''}</span></div>
      ${D.sets.length ? D.sets.map(h => `<div class="histline"><button class="hmain" data-a="openset" data-v="${esc(h.id)}"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.title)}</span><span class="faint mono hide-xs">${esc(h.id.slice(0, 10))}</span><span class="faint hide-xs" style="width:64px;text-align:right">${num(h.answered)}/${num(h.total)} 题</span>${h.status === 'finished' ? `<span class="chip ${h.score >= .8 ? 'ok' : h.score >= .6 ? 'accent' : 'warn'}">${Math.round((h.score || 0) * 100)} 分</span>` : h.status === 'failed' ? '<span class="chip bad">失败</span>' : '<span class="chip accent">进行中</span>'}</button><button class="iconbtn sm" data-a="delset" data-v="${esc(h.id)}" title="删除这组练习">${ic('trash')}</button></div>`).join('') : '<div class="faint" style="padding:10px 0;font-size:13px">还没有练习记录。</div>'}
    </section>
  </div>`;
}

// ---------- render: setup ----------
const seg = (name, opts, val) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(v) === String(val) ? 'on' : ''}" data-a="cfg" data-k="${name}" data-v="${v}">${l}</button>`).join('')}</div>`;
function allocPreview(n, mode) {
  const t = D.stats;
  if (mode === 'wrong') return [['错题原题', num(t.wrongCount)]];
  if (U.cfg.scope === 'pick' && U.cfg.picks.length) return [['自选知识点', n]];
  if (mode === 'new') return [['新知识点', n]];
  if (mode === 'review') return [['到期复习', n]];
  const has = { new: t.newToday.length && U.cfg.scope !== 'learned', review: t.due.length, weak: t.weak.length };
  const a = Math.round(n * .5), b = Math.round(n * .3);
  const want = { new: a, review: b, weak: n - a - b };
  let spill = 0; for (const k in want) if (!has[k]) { spill += want[k]; want[k] = 0; }
  const first = Object.keys(want).find(k => has[k]); if (first) want[first] += spill; else return [['全部知识点', n]];
  return [['新知识点', want.new], ['到期复习', want.review], ['薄弱点', want.weak]].filter(x => x[1] > 0);
}
function renderSetup() {
  if (!D.syllabus) return `<div class="page fade-in"><div class="eyebrow">练习</div><h1 class="h1">生成一组新题</h1><div class="card empty" style="margin-top:20px"><div class="big">还没有知识点树</div>先在右侧的学习助手里回答 AI 老师的问题，生成知识点树之后就能出题了。<div style="margin-top:14px"><button class="btn primary" data-a="openchat">打开学习助手</button></div></div></div>`;
  const c = U.cfg, t = D.stats;
  const n = c.mode === 'wrong' ? num(t.wrongCount) : num(c.count);
  const modes = [
    ['mixed', '混合', '按计划自动配比：新知识 + 复习 + 薄弱点', '推荐'],
    ['new', '新题', t.newToday.length ? `新知识点：${t.newToday.slice(0, 2).map(kpTitle).join(SEP())}${t.newToday.length > 2 ? ' 等' : ''}` : '只练还没学过的知识点'],
    ['review', '到期复习', t.due.length ? `${num(t.due.length)} 个知识点今天到期` : '今天没有到期的，会复习最久没练的'],
    ['wrong', '错题重练', t.wrongCount ? `${num(t.wrongCount)} 道错题 · 原题，无需等待` : '错题本是空的'],
  ];
  const custom = ![5, 10, 20].includes(+c.count);
  const active = D.activeSetId;
  return `<div class="page fade-in">
    <div class="eyebrow">练习</div>
    <h1 class="h1">生成一组新题</h1>
    <p class="muted" style="margin-top:6px">选好条件后点生成。题目会分批出现，第一批出来就能开始作答。</p>
    ${active ? `<div class="banner draft" style="margin-top:16px"><div class="grow">还有一组练习没有完成，完成或结束它之后才能生成新的一组。</div><button class="btn sm primary" data-a="resume">回到进行中的练习</button></div>` : ''}
    <div class="card setup" style="margin-top:20px;padding:24px">
      <div class="field"><div class="lbl">模式</div>
        <div class="modes">${modes.map(([v, tt, d, tag]) => `<button class="mode ${c.mode === v ? 'on' : ''}" data-a="cfg" data-k="mode" data-v="${v}" ${v === 'wrong' && !t.wrongCount ? 'disabled' : ''}><div class="t">${tt}${tag ? `<span class="chip accent" style="font-size:11px;padding:0 7px">${tag}</span>` : ''}</div><div class="d">${esc(d)}</div></button>`).join('')}</div>
      </div>
      ${c.mode === 'wrong' ? '' : `
      <div class="field"><div class="lbl">题数</div>
        <div class="seg">${[5, 10, 20].map(v => `<button class="${+c.count === v ? 'on' : ''}" data-a="cfg" data-k="count" data-v="${v}">${v} 题</button>`).join('')}<input id="countInput" type="number" min="1" max="50" placeholder="自定义" value="${custom ? esc(c.count) : ''}"></div>
      </div>
      <div class="field"><div class="lbl">知识点范围</div>
        ${seg('scope', [['plan', '按计划'], ['learned', '只考已学过的'], ['pick', '自选…']], c.scope)}
        ${c.scope === 'pick' ? `<div class="kppick">${Object.values(KP).map(k => `<button class="tog ${c.picks.includes(k.id) ? 'on' : ''}" data-a="pickkp" data-v="${esc(k.id)}">${esc(k.title)}${M(k.id).attempts ? `<span class="faint" style="font-size:11px">${pct(M(k.id).m)}</span>` : ''}</button>`).join('')}</div>` : ''}
      </div>
      <div class="grid2" style="gap:20px">
        <div class="field"><div class="lbl">难度</div>${seg('difficulty', [['auto', '自适应'], ['easy', '简单'], ['medium', '中等'], ['hard', '困难']], c.difficulty)}</div>
        <div class="field"><div class="lbl">题型</div><div class="toggles">${Object.entries(typeLabel).map(([v, l]) => `<button class="tog ${c.types.includes(v) ? 'on' : ''}" data-a="type" data-v="${v}">${c.types.includes(v) ? ic('check') : ''}${l}</button>`).join('')}</div></div>
      </div>`}
      ${c.mode === 'wrong' ? '' : `<div class="field"><div class="lbl">语言 <span class="faint">新生成的题目按这个设置</span></div>${langChips()}</div>`}
      <div class="grid2" style="gap:20px">
        <div class="field"><div class="lbl">反馈方式</div>${seg('feedback', [['each', '逐题反馈'], ['whole', '整套交卷']], c.feedback)}</div>
      </div>
    </div>
    <div class="gobar">
      <div class="sum"><b id="goSum">${c.mode === 'wrong' ? `重练 ${n} 道错题` : `将生成 ${n} 道题`}</b>
        <div class="alloc">${allocPreview(n, c.mode).map(([l, v]) => `<span class="chip">${l} ${num(v)}</span>`).join('')}<span class="chip">${c.feedback === 'each' ? '逐题反馈' : '整套交卷'}</span></div>
      </div>
      <button class="btn primary lg" data-a="generate" ${active || !n || (c.scope === 'pick' && c.mode !== 'wrong' && !c.picks.length) ? 'disabled' : ''}>${c.mode === 'wrong' ? '开始重练' : '生成题目'} <span class="kbd">↵</span></button>
    </div>
    ${offline() && c.mode !== 'wrong' ? `<p class="faint" style="text-align:center;font-size:12.5px;margin-top:12px">AI 老师现在离线：点生成后请求会排队，在你的 AI 工具里输入 <code>/learn</code> 后开始出题。错题重练不需要 AI 老师在线。</p>` : ''}
  </div>`;
}

// ---------- render: question ----------
function setClock(s) {
  const base = Date.parse(s.meta.firstReadyAt || s.meta.createdAt);
  const end = finished(s) ? Date.parse(s.meta.finishedAt) : Date.now();
  return Math.max(0, (end - base) / 1000);
}
function renderQuestion() {
  const s = cset(), q = cq(), i = cidx(), fin = finished(s);
  const done = Object.keys(s.answers).length, gen = s.meta.status === 'generating';
  const tl = timerOn(s) && !fin, elapsed = tl ? timerElapsed(s) : setClock(s);
  const head = `<div class="qtop"><div class="qtop-in">
    <div class="qtitle">
      <span class="name">${esc(s.meta.title)}</span>
      <span class="faint">${done}/${num(s.meta.total)} 已答</span>
      <span class="spacer"></span>
      ${tl ? `<span class="faint hide-xs" id="pace" style="font-size:12px">${paceText(s, elapsed)}</span>` : ''}
      ${fin ? (timerOn(s) ? `<span class="chip" id="settimer">${ic('clock')}<span>${mm(timerUsed(s))}</span></span>` : '') :
        tl ? `<span class="chip countdown ${timeState(s, elapsed)}" id="settimer">${ic('clock')}<span>${'剩余 ' + mm(s.meta.limitSec - elapsed)}</span></span><button class="btn sm ghost" data-a="timerreset" title="停止并清零，可以重新开始">重置</button>` :
        s.meta.config?.mode === 'placement' ? '' : `<div class="popwrap"><button class="btn sm ghost" data-a="pop" data-v="timer">${ic('clock')}开始计时</button>${U.pop === 'timer' ? timerPop() : ''}</div>`}
      ${fin ? `<button class="btn sm" data-a="backsum">返回总结</button>` :
        s.meta.feedback === 'whole' ? `<button class="btn sm ${allAnswered(s) ? 'primary' : ''}" data-a="finish">交卷</button>` :
        `<button class="btn sm ghost" data-a="finish" title="提前结束本组">结束本组</button>`}
    </div>
    ${tl ? `<div class="timebar ${timeState(s, elapsed)}" id="timebar"><i style="width:${num(Math.max(0, 100 - elapsed / s.meta.limitSec * 100))}%"></i></div>` : ''}
    ${gen ? `<div class="genbar">${ic('spark')}<span style="min-width:0">${offline() ? '<b>等待 AI 老师上线后开始出题</b> · 在你的 AI 工具里输入 /learn' : `<b>AI 老师正在出题 ${num(s.questions.length)}/${num(s.meta.total)}</b> · ${esc((s.meta.allocation || []).map(g => g.label + ' ' + g.count).join(' · '))}`}</span><span class="spacer"></span><div class="bar"><i style="width:${num(s.questions.length / s.meta.total * 100)}%"></i></div></div>` : ''}
    <div class="dots">${Array.from({ length: s.meta.total }, (_, n) => {
      const qq = s.questions[n];
      if (!qq) return `<button class="qd skel" disabled>${n + 1}</button>`;
      const a = s.answers[qq.id];
      const cls = !a ? '' : a.grading ? 'grading' : a.hidden ? 'done' : a.correct ? 'ok' : 'bad';
      return `<button class="qd ${cls} ${n === i ? 'cur' : ''}" data-a="go" data-v="${n}">${n + 1}</button>`;
    }).join('')}</div>
  </div></div>`;
  if (!q) return head + `<div class="page" style="padding-top:8px"><div class="card qskel" style="margin-top:20px"><div class="l skel" style="width:30%"></div><div class="l skel" style="width:80%;height:20px"></div><div class="o skel"></div><div class="o skel"></div><div class="o skel"></div><div class="o skel"></div><p class="faint" style="text-align:center;margin-top:16px">${offline() ? '请求已排队。在你的 AI 工具里输入 /learn，AI 老师上线后会开始出题。' : 'AI 老师正在出第一批题，稍等片刻…'}</p></div></div>`;
  const a = s.answers[q.id];
  const show = shown(a);
  const key = rkey(q);
  let body = '';
  if (q.type === 'short') {
    body = `<div class="short"><textarea id="shortInput" placeholder="在这里写下你的回答…（⌘/Ctrl + Enter 提交）" ${a || fin ? 'disabled' : ''}>${esc(a ? a.response : (U.drafts['short:' + key] || ''))}</textarea></div>`;
  } else {
    const multi = q.type === 'multiple';
    const mine = arr(a ? a.response : (U.resp[key] || [])), answer = arr(q.answer);
    const opts = optsOf(q).map(o => {
      const k = o.key, sel = mine.includes(k), isAns = show && answer.includes(k);
      let cls = sel ? 'sel' : '', mark = '';
      if (show) { cls = isAns && sel ? 'ok' : sel ? 'bad' : isAns ? (multi ? 'ok miss' : 'ok') : 'dim'; mark = isAns ? ic('check') : sel ? ic('x') : ''; }
      else if (a || fin) cls = sel ? 'sel' : 'dim';
      const why = show ? q.explanation?.options?.[k] : null;
      const reason = show && sel && !isAns && why ? `<div class="oreason">${fmt(why)}</div>` : show && multi && isAns && !sel ? `<div class="oreason okc">漏选${why ? '：' + fmt(why) : ''}</div>` : '';
      const mono = !!q.code || /^[\x20-\x7e]+$/.test(o.text) && /[\[\](){}=<>'"_.]|^\d/.test(o.text);
      return `<button class="opt ${multi ? 'multi' : ''} ${cls}" data-a="pick" data-v="${esc(k)}" ${a || fin ? 'disabled' : ''}><span class="key">${esc(k)}</span><span class="otext ${mono ? 'mono' : ''}">${mono ? esc(o.text) : fmt(o.text)}</span><span class="omark">${mark}</span></button>${reason}`;
    }).join('');
    body = q.type === 'truefalse' ? `<div class="tf">${opts}</div>` : `<div class="opts">${opts}</div>`;
  }
  let result = '';
  if (a) {
    const link = `<button class="linkish" data-a="openpanel">看讲解</button>`;
    if (a.grading) result = `<div class="result warn pop-in">${ic('spark')} ${offline() ? '已提交 · AI 老师上线后判分' : 'AI 老师正在按要点判分…'}</div>`;
    else if (a.hidden) result = `<div class="result neutral">${ic('check')} 已作答 · 交卷后统一查看对错</div>`;
    else if (q.type === 'short') result = `<div class="result ${a.correct ? 'ok' : 'warn'} pop-in">${ic(a.correct ? 'check' : 'note')} 得分 ${Math.round(a.score * 100)} / 100 <span class="sub">· ${(a.rubricHits || []).filter(Boolean).length}/${num((a.rubricHits || []).length)} 个要点</span>${link}</div>`;
    else result = `<div class="result ${a.correct ? 'ok' : 'bad'} pop-in">${ic(a.correct ? 'check' : 'x')} ${a.correct ? '回答正确' : '正确答案是 ' + esc(arr(q.answer).join(SEP()))} <span class="sub">· 用时 ${num(a.timeSpentSec)} 秒</span>${link}</div>`;
  } else if (fin) result = `<div class="result neutral">这道题没有作答</div>`;
  const last = i === s.meta.total - 1;
  const nextBtn = fin ? (last ? `<button class="btn primary" data-a="backsum">返回总结 <span class="kbd">↵</span></button>` : `<button class="btn primary" data-a="next">下一题 <span class="kbd">↵</span></button>`)
    : a ? (last ? (allAnswered(s) ? `<button class="btn primary" data-a="finish">${s.meta.feedback === 'whole' ? '交卷' : '查看本组总结'} <span class="kbd">↵</span></button>` : (Object.values(s.answers).some(x => x.grading) ? '' : `<button class="btn" data-a="finish">结束本组</button>`)) : `<button class="btn primary" data-a="next">下一题 <span class="kbd">↵</span></button>`)
    : `${s.meta.config?.mode === 'placement' && q.type !== 'short' ? `<button class="btn" data-a="idk" ${U.busy ? 'disabled' : ''}>我不会</button>` : ''}<button class="btn primary" data-a="submit" ${U.busy ? 'disabled' : ''}>提交 <span class="kbd">${q.type === 'short' ? '⌘↵' : '↵'}</span></button>`;
  return head + `<div class="page" style="padding-top:8px">
    ${s.meta.note && !fin ? `<div class="qnote">${esc(s.meta.note)}（${num(s.meta.total)} 题）</div>` : ''}
    <article class="card qcard fade-in">
      <div class="qmeta"><span class="num">${String(i + 1).padStart(2, '0')}</span><span class="chip">${lab(typeLabel, q.type)}</span>${arr(q.kpIds).map(id => `<span class="chip accent">${esc(kpTitle(id))}</span>`).join('')}${stars(q.difficulty)}<span style="flex:1"></span>${!a && !fin ? `<span class="faint mono" style="font-size:12px" id="qtimer">${mm((U.spent[key] || 0) + (Date.now() - U.qt0) / 1000)}</span>` : ''}${a?.flag ? `<span class="chip warn">${a.flag.status === 'pending' ? '复核中' : '已复核'}</span>` : ''}</div>
      <div class="stem">${md(q.stem)}</div>
      ${q.code ? codeBlock(q.code) : ''}
      ${q.type === 'multiple' && !a && !fin ? '<div class="faint" style="font-size:12.5px;margin-top:6px">多选题：选出所有正确项，全对才得分</div>' : ''}
      ${body}
      <div class="qact">${result || '<span style="flex:1"></span>'}${nextBtn}</div>
    </article>
    <div class="khint">
      <span><span class="kbd">A</span>–<span class="kbd">E</span> 选择</span><span><span class="kbd">↵</span> 提交 / 下一题</span><span><span class="kbd">←</span><span class="kbd">→</span> 切换题目</span><span><span class="kbd">/</span> 提问</span>
    </div>
  </div>`;
}

// ---------- render: summary ----------
function renderSummary() {
  const s = cset();
  const answered = s.questions.filter(q => s.answers[q.id]);
  const correct = answered.filter(q => s.answers[q.id].correct).length;
  const kpIds = [...new Set(answered.flatMap(q => q.kpIds))];
  const wrongs = s.questions.map((q, i) => [q, i]).filter(([q]) => s.answers[q.id] && !s.answers[q.id].grading && !s.answers[q.id].correct);
  const skipped = s.meta.total - answered.length;
  const grading = answered.some(q => s.answers[q.id].grading);
  const score = s.meta.score || 0;
  const color = score >= .8 ? 'var(--ok)' : score >= .6 ? 'var(--accent)' : 'var(--warn)';
  const placement = s.meta.config?.mode === 'placement';
  const thinking = placement && pendingFor('assistant', ['set.finished']);
  return `<div class="page fade-in">
    <div class="eyebrow">${esc(s.meta.title)} · ${esc(s.meta.id)} · 已完成</div>
    ${placement ? `<h1 class="h1">摸底测试完成</h1><div class="banner draft" style="margin-top:16px">${ic('spark')}<div class="grow">${thinking ? (offline() ? 'AI 老师上线后会根据结果调整知识点树和计划。' : 'AI 老师正在根据结果调整知识点树和计划…') : 'AI 老师已根据结果给出推荐，请到知识点和计划页确认。'}</div><button class="btn sm" data-a="nav" data-v="kps">知识点</button><button class="btn sm" data-a="nav" data-v="plan">计划</button></div>` : ''}
    <h1 class="h1" ${placement ? 'hidden' : ''}>${!answered.length ? '这组没有作答' : score >= .8 ? '很棒，这组掌握得不错！' : score >= .6 ? '不错，还有几个点要巩固' : '这组有点难，把错的弄懂就是收获'}</h1>
    <section class="card sumhero" style="margin-top:20px">
      ${ring(score, 140, 12, color, `<div><div style="font-size:32px;font-weight:700">${Math.round(score * 100)}</div><div class="faint" style="font-size:12px">得分</div></div>`)}
      <div class="sumgrid">
        <div><div class="v">${correct}<span class="faint" style="font-size:15px">/${num(s.meta.total)}</span></div><div class="faint">答对${skipped ? ` · ${skipped} 题未答` : ''}</div></div>
        ${timerOn(s) ? `<div><div class="v">${mm(timerUsed(s))}<span class="faint" style="font-size:15px"> / ${mm(s.meta.limitSec)}</span></div><div class="faint">${s.meta.timedOut ? '时间到，自动交卷' : '用时'}</div></div>` : ''}
        <div><div class="v">${wrongs.length}</div><div class="faint">道错题</div></div>
      </div>
    </section>
    ${grading ? `<div class="banner draft" style="margin-top:16px">${ic('spark')}<div class="grow">还有简答题在等 AI 老师判分，判完后分数会自动更新。</div></div>` : ''}
    ${kpIds.length ? `<section class="card" style="margin-top:16px">
      <div class="h2">掌握度变化</div>
      <div style="margin-top:10px">${kpIds.map(id => {
        const b = s.meta.before?.[id] ?? 0, now = M(id).m, d = now - b, r = Math.round(d * 100);
        const qs = answered.filter(q => q.kpIds.includes(id)), ok = qs.filter(q => s.answers[q.id].correct).length;
        return `<div class="kprow" style="grid-template-columns:minmax(80px,150px) 44px 1fr 52px"><div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(kpTitle(id))}</div><div class="faint" style="font-size:12.5px">${ok}/${num(qs.length)}</div>
          <div class="dualbar"><i style="width:${num(Math.min(b, now) * 100)}%;background:var(--border-2)"></i><i style="left:${num(Math.min(b, now) * 100)}%;width:${num(Math.abs(d) * 100)}%;background:${d >= 0 ? 'var(--ok)' : 'var(--bad)'}"></i></div>
          <div class="delta ${r === 0 ? '' : r > 0 ? 'up' : 'down'}" style="text-align:right">${r === 0 ? '<span class="faint">±0</span>' : (r > 0 ? '+' : '') + num(r) + '%'}</div></div>`;
      }).join('')}</div>
    </section>` : ''}
    ${wrongs.length ? `<section class="card" style="margin-top:16px">
      <div class="h2">${placement ? '答错或不会的题' : '错题'} <span class="faint" style="font-weight:400;font-size:13px">${placement ? '点击查看讲解' : '已加入错题本 · 点击查看讲解'}</span></div>
      <div style="margin-top:6px">${wrongs.map(([q, i]) => `<button class="wrongitem" data-a="review" data-v="${i}"><span class="chip bad">${i + 1}</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(q.stem.replace(/[*`]/g, ''))}</span><span class="chip accent hide-xs">${esc(kpTitle(q.kpIds[0]))}</span>${ic('right')}</button>`).join('')}</div>
    </section>` : ''}
    <div class="row" style="margin-top:20px;flex-wrap:wrap">
      ${kpIds.length && !placement ? `<button class="btn primary lg" data-a="weakset">${ic('target')} 针对这组的薄弱点再来 10 题</button>` : ''}
      ${answered.length ? `<button class="btn lg" data-a="review" data-v="0">逐题回顾</button>` : ''}
      ${placement ? '' : `<button class="btn lg" data-a="newset">${ic('plus')} 新建练习</button>`}
      <button class="btn lg ghost" data-a="nav" data-v="today">回到今日</button>
      <span style="flex:1"></span><button class="btn lg ghost" data-a="delset" data-v="${esc(s.meta.id)}" title="删除这组练习">${ic('trash')} 删除</button>
    </div>
  </div>`;
}
function renderFailed() {
  const s = cset();
  return `<div class="page fade-in"><div class="eyebrow">${esc(s.meta.title)}</div><h1 class="h1">这组题没有生成成功</h1><div class="banner err" style="margin-top:20px"><div class="grow">${esc(s.meta.error || '出题过程中断了。')}</div></div><div class="row"><button class="btn primary" data-a="discard">重新生成</button><button class="btn ghost" data-a="nav" data-v="today">回到今日</button><button class="btn ghost" data-a="delset" data-v="${esc(s.meta.id)}">${ic('trash')} 删除</button></div></div>`;
}

// ---------- render: wrong book / kps / plan ----------
function renderWrong() {
  const wb = D.wrongbook || [];
  const kps = [...new Set(wb.map(w => w.question.kpIds[0]))];
  const list = wb.filter(w => U.wrongFilter === 'all' || w.question.kpIds.includes(U.wrongFilter));
  return `<div class="page fade-in">
    <div class="row" style="align-items:flex-end;flex-wrap:wrap"><div style="flex:1;min-width:220px"><div class="eyebrow">错题本</div><h1 class="h1">${num(wb.length)} 道错题</h1><p class="muted" style="margin-top:6px">重练时连续答对 2 次自动移出。重练用的是原题，不需要 AI 老师在线。</p></div>
      <button class="btn primary" data-a="redo" ${!wb.length || D.activeSetId ? 'disabled' : ''}>${ic('refresh')} 全部重练</button></div>
    ${wb.length ? `<div class="toggles" style="margin:18px 0 14px"><button class="tog ${U.wrongFilter === 'all' ? 'on' : ''}" data-a="wfilter" data-v="all">全部</button>${kps.map(id => `<button class="tog ${U.wrongFilter === id ? 'on' : ''}" data-a="wfilter" data-v="${esc(id)}">${esc(kpTitle(id))}</button>`).join('')}</div>` : ''}
    ${list.map(w => { const q = w.question; return `<div class="card wcard">
      <div style="min-width:0"><div class="qmeta" style="margin-bottom:6px"><span class="chip">${lab(typeLabel, q.type)}</span>${q.kpIds.map(id => `<span class="chip accent">${esc(kpTitle(id))}</span>`).join('')}${w.addedAt === D.today ? '<span class="chip bad">今天新增</span>' : ''}<span class="faint" style="font-size:12px">错 ${num(w.times)} 次 · 最近 ${esc((w.last || '').slice(5))}</span></div>
        <div class="stem" style="font-size:14.5px">${md(q.stem)}</div>${q.code ? codeBlock(q.code) : ''}
        <div class="muted" style="font-size:12.5px;margin-top:6px">${q.type === 'short' ? '参考答案：<span data-raw>' + fmt(q.reference || '') + '</span>' : `正确答案：<b style="color:var(--ok)">${arr(q.answer).map(k => esc(k) + '. ' + (q.code ? esc : fmt)(optsOf(q).find(o => o.key === k)?.text || '')).join(U.lang === 'en' ? '; ' : '；')}</b>`}${q.explanation?.tip ? ' · ' + fmt(q.explanation.tip) : ''}</div></div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px"><div class="faint" style="font-size:12px;white-space:nowrap">连对 ${num(w.streak)}/2</div><div style="width:70px">${mbar(w.streak / 2, 'var(--ok)')}</div></div>
    </div>`; }).join('') || '<div class="card empty" style="margin-top:20px"><div class="big">错题本是空的</div>答错的题会自动出现在这里。</div>'}
  </div>`;
}
function renderKps() {
  const syl = D.syllabus;
  if (!syl) return `<div class="page fade-in"><div class="eyebrow">知识点</div><h1 class="h1">知识点树</h1><div class="card empty" style="margin-top:20px"><div class="big">还没有知识点树</div>在右侧的学习助手里回答 AI 老师的问题，AI 老师会为你生成。<div style="margin-top:14px"><button class="btn primary" data-a="openchat">打开学习助手</button></div></div></div>`;
  const all = Object.keys(KP);
  const cnt = { m: 0, l: 0, n: 0 };
  all.forEach(id => { const e = M(id); if (!e.attempts) cnt.n++; else if (e.m >= .8) cnt.m++; else cnt.l++; });
  return `<div class="page fade-in">
    <div class="eyebrow">知识点</div><h1 class="h1">${esc(D.topic.title)} 知识点树</h1>
    ${syl.status === 'draft' && D.topic.placement === 'pending' ? `<div class="banner draft" style="margin-top:16px">${ic('target')}<div class="grow"><b>这是摸底测试用的完整草稿。</b>做完测试后，AI 老师会按你的水平调整它。</div>${D.activeSetId ? `<button class="btn sm primary" data-a="resume">继续测试</button>` : `<button class="btn sm primary" data-a="startplacement">开始摸底测试</button>`}</div>` : ''}
    ${syl.status === 'draft' && D.topic.placement !== 'pending' ? `<div class="banner draft" style="margin-top:16px">${ic('spark')}<div class="grow"><b>这是 AI 老师生成的草稿</b>，共 ${num(syl.chapters.length)} 章 ${all.length} 个知识点。没问题就确认；想增删改，告诉 AI 老师。</div><button class="btn sm" data-a="askchange" data-v="我想调整知识点树：">告诉 AI 老师要改什么</button><button class="btn sm primary" data-a="confirmsyl">确认知识点树</button></div>` : ''}
    <div class="row" style="margin:12px 0 18px;flex-wrap:wrap"><span class="chip ok">已掌握 ${cnt.m}</span><span class="chip warn">学习中 ${cnt.l}</span><span class="chip">未开始 ${cnt.n}</span><span style="flex:1"></span>${syl.status === 'confirmed' && !U.kpEdit ? `<button class="btn sm ghost" data-a="askchange" data-v="我想调整知识点树：">${ic('spark')} 让 AI 老师调整</button>` : ''}<button class="btn sm ${U.kpEdit ? 'primary' : 'ghost'}" data-a="kpedit">${U.kpEdit ? `${ic('check')} 完成` : `${ic('practice')} 编辑`}</button></div>
    ${U.kpEdit ? `<div class="banner info" style="margin:-6px 0 14px">${ic('practice')}<div class="grow">可以改名、添加、删除和调整顺序。改动马上生效，${selfPaced() ? '路径' : '计划'}会跟着更新。</div></div>` : ''}
    ${syl.chapters.map((c, ci) => {
      const avg = c.points.reduce((s, p) => s + M(p.id).m, 0) / (c.points.length || 1);
      if (U.kpEdit) return `<section class="card chapter">
      <div class="chhead"><b style="flex:1;min-width:0">${esc(c.title)}</b><span class="eacts">${eb('sylrename', 'c|' + c.id, 'practice', '改名')}${eb('sylmove', 'c|' + c.id + '|-1', 'up', '上移', ci === 0)}${eb('sylmove', 'c|' + c.id + '|1', 'chev', '下移', ci === syl.chapters.length - 1)}${eb('syldel', 'c|' + c.id, 'trash', '删除这一章', syl.chapters.length <= 1)}</span></div>
      ${c.points.map((k, pi) => `<div class="kpline edit"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(k.title)}${M(k.id).attempts ? ` <span class="faint" style="font-size:11.5px">· 掌握度 ${pct(M(k.id).m)}</span>` : ''}</span><span class="eacts">${eb('sylrename', 'p|' + k.id, 'practice', '改名')}${eb('sylmove', 'p|' + k.id + '|-1', 'up', '上移', pi === 0)}${eb('sylmove', 'p|' + k.id + '|1', 'chev', '下移', pi === c.points.length - 1)}${eb('syldel', 'p|' + k.id, 'trash', '删除这个知识点', all.length <= 1)}</span></div>`).join('')}
      <button class="addline" data-a="syladd" data-v="${esc(c.id)}">${ic('plus')} 添加知识点</button>
    </section>`;
      return `<section class="card chapter">
      <div class="chhead"><b style="flex:1;min-width:0">${esc(c.title)}</b><span class="faint hide-xs" style="font-size:12px">${num(c.points.length)} 个知识点</span><div style="width:100px">${mbar(avg, 'var(--accent)')}</div><span class="faint mono" style="font-size:12px;width:36px;text-align:right">${pct(avg)}</span></div>
      ${c.points.map(k => { const e = M(k.id), [st, cls, col] = kpStat(k.id), open = U.kpOpen === k.id, notes = D.notes?.[k.id] || []; return `
        <button class="kpline" data-a="kpopen" data-v="${esc(k.id)}" ${!e.attempts && st === '未开始' ? 'style="opacity:.62"' : ''}>
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(k.title)}${notes.length ? ` <span class="faint" style="font-size:11.5px">· ${num(notes.length)} 条笔记</span>` : ''}</span>
          <span class="hide-xs">${mbar(e.m, col)}</span>
          <span class="chip ${cls}" style="justify-self:start">${st}</span>
          <span class="faint hide-s" style="font-size:12px">${!e.attempts ? '—' : e.nextReview <= D.today ? '<b style="color:var(--warn)">今天复习</b>' : '复习 ' + esc(String(e.nextReview ?? '').slice(5))}</span>
        </button>
        ${open ? `<div class="kpdetail fade-in">
          ${k.summary ? `<div class="muted" style="margin-bottom:8px">${fmt(k.summary)}</div>` : ''}
          <div class="row" style="flex-wrap:wrap;gap:6px 16px;margin-bottom:8px"><span>掌握度 <b>${pct(e.m)}</b></span><span>作答 <b>${num(e.attempts)}</b> 次</span><span>答对 <b>${num(e.correct)}</b> 次</span><span>复习盒 <b>${num(e.box)}</b>/5</span></div>
          ${notes.length ? notes.map(n => `<div style="padding:4px 0"><span class="chip ${n.kind === '误区' ? 'bad' : 'ok'}" style="margin-right:6px">${esc(n.kind)}</span>${fmt(n.text)} <span class="faint" style="font-size:11.5px">${esc((n.at || '').slice(5))}</span></div>`).join('') : '<div class="faint">还没有笔记。在题目侧边栏追问时，AI 老师发现的误区会自动记到这里。</div>'}
          <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px"><button class="btn sm primary" data-a="practicekp" data-v="${esc(k.id)}">针对「${esc(k.title)}」出题</button><button class="btn sm" data-a="openlesson" data-v="${esc(k.id)}">${ic('learn')} 看讲义</button></div>
        </div>` : ''}`; }).join('')}
    </section>`; }).join('')}
    ${U.kpEdit ? `<button class="addline big" data-a="syladdch">${ic('plus')} 添加一章</button>` : ''}
  </div>`;
}
const eb = (a, v, icon, title, off) => `<button class="iconbtn sm" data-a="${a}" data-v="${esc(v)}" title="${title}" ${off ? 'disabled' : ''}>${ic(icon)}</button>`;
function renderPlan() {
  const plan = D.plan;
  // 按日程的计划必须有日期和每天的安排；缺了这些（数据不完整）就当还没有计划，而不是画到一半崩掉
  const dated = plan && typeof plan.startDate === 'string' && typeof plan.endDate === 'string' && Array.isArray(plan.schedule) && plan.schedule.length > 0;
  if (!plan || (plan.mode !== 'self' && !dated)) {
    const ready = D.syllabus?.status === 'confirmed';
    if (D.topic.placement === 'pending') return `<div class="page fade-in"><div class="eyebrow">学习计划</div><h1 class="h1">还没有学习计划</h1><div class="card empty" style="margin-top:20px"><div class="big">先做摸底测试</div>做完之后，AI 老师会根据你的水平推荐知识点树和计划。<div style="margin-top:14px"><button class="btn primary" data-a="nav" data-v="today">回到今日</button></div></div></div>`;
    return `<div class="page fade-in"><div class="eyebrow">学习计划</div><h1 class="h1">还没有学习计划</h1><div class="card empty" style="margin-top:20px"><div class="big">${ready ? '告诉 AI 老师你的节奏' : '先确认知识点树'}</div>${ready ? '想多少天学完，或者每天做多少题？AI 老师会排出每天的安排，由你确认。' : '知识点树确认之后，AI 老师会为你排计划。'}<div style="margin-top:14px">${ready ? `<button class="btn primary" data-a="askchange" data-v="帮我制定学习计划：我想">和 AI 老师制定计划</button>` : `<button class="btn primary" data-a="nav" data-v="kps">去看知识点树</button>`}</div></div></div>`;
  }
  if (plan.mode === 'self') return renderPath();
  const sch = plan.schedule, days = D.stats.days || {};
  const sel = sch[(U.planSel || D.stats.planDay || 1) - 1] || sch[0];
  const [y, m, d0] = plan.startDate.split('-').map(Number);
  const lead = (new Date(y, m - 1, d0).getDay() + 6) % 7;
  const doneDays = sch.filter(p => days[p.date]?.done).length;
  const behind = sch.filter(p => p.date < D.today).flatMap(p => p.newPoints).filter(id => !M(id).attempts).length;
  const rec = days[sel.date];
  return `<div class="page fade-in">
    <div class="eyebrow">学习计划 · ${plan.status === 'confirmed' ? '已确认' : '草稿'}</div><h1 class="h1">${plan.mode === 'daily' ? `每天 ${num(plan.dailyCount)} 题，约 ${num(plan.days)} 天学完` : `${num(plan.days)} 天学完 ${esc(D.topic.title)}`}</h1>
    ${plan.status === 'draft' ? `<div class="banner draft" style="margin-top:16px">${ic('spark')}<div class="grow"><b>这是 AI 老师排的计划草稿。</b>确认后「今日」页会按它安排每天的任务。</div><button class="btn sm" data-a="askchange" data-v="我想调整计划：">告诉 AI 老师要改什么</button><button class="btn sm primary" data-a="confirmplan">确认计划</button></div>` : ''}
    <div class="row" style="margin:12px 0 20px;flex-wrap:wrap"><span class="chip">每天 ${num(plan.dailyCount)} 题</span><span class="chip">${esc(plan.startDate.slice(5).replace('-', '/'))} – ${esc(plan.endDate.slice(5).replace('-', '/'))}</span>${plan.status === 'confirmed' ? (behind ? `<span class="chip warn">落后 ${behind} 个知识点</span>` : '<span class="chip ok">进度正常</span>') : ''}${paceChip()}<span style="flex:1"></span>${plan.status === 'confirmed' ? `<button class="btn sm" data-a="askchange" data-v="${behind ? '我落后进度了，帮我调整计划' : '我想调整计划：'}">${ic('spark')} 和 AI 老师调整计划</button>` : ''}</div>
    <section class="card">
      <div class="row" style="margin-bottom:14px"><div style="flex:1">${mbar(doneDays / sch.length, 'var(--ok)')}</div><span class="faint" style="font-size:12.5px">已学习 ${doneDays} / ${num(sch.length)} 天</span></div>
      <div class="cal">${['一', '二', '三', '四', '五', '六', '日'].map(w => `<div class="wd">${w}</div>`).join('')}
        ${Array.from({ length: lead }, () => '<div class="day blank"></div>').join('')}
        ${sch.map(p => `<button class="day ${days[p.date]?.done ? 'done' : ''} ${['madeup', 'early'].includes(dayState(p)) ? 'covered' : ''} ${p.date === D.today ? 'today' : ''} ${p.day === sel.day ? 'sel' : ''}" data-a="plansel" data-v="${esc(p.day)}" title="${esc(p.newPoints.map(kpTitle).join(SEP()) || '复习')}"><span class="n">${+p.date.slice(5, 7)}/${+p.date.slice(8)}</span><span class="k">${esc(p.newPoints.length ? kpTitle(p.newPoints[0]) : '复习')}</span></button>`).join('')}
      </div>
    </section>
    <section class="card" style="margin-top:16px">
      <div class="row" style="flex-wrap:wrap"><b style="font-size:15px">第 ${num(sel.day)} 天 · ${+sel.date.slice(5, 7)} 月 ${+sel.date.slice(8)} 日</b>${rec?.done ? `<span class="chip ok">已做 ${num(rec.done)} 题 · 正确率 ${pct(rec.correct / rec.done)}</span>` : { today: '<span class="chip accent">今天</span>', missed: '<span class="chip warn">没有学习</span>', madeup: '<span class="chip ok">已补上</span>', early: '<span class="chip ok">已提前学完</span>', future: '<span class="chip">未开始</span>' }[dayState(sel)]}</div>
      <div class="row" style="margin-top:10px;flex-wrap:wrap">${sel.newPoints.length ? sel.newPoints.map(id => `<span class="chip ${M(id).attempts ? 'ok' : 'accent'}">${esc(kpTitle(id))}</span>`).join('') : '<span class="chip">复习日</span>'}<span class="faint" style="font-size:12.5px">+ 到期复习 · 共 ${num(sel.count)} 题</span></div>
      ${sel.note ? `<div class="muted" style="margin-top:8px;font-size:13px">${fmt(sel.note)}</div>` : ''}
      ${sel.date === D.today && plan.status === 'confirmed' ? `<button class="btn primary" style="margin-top:14px" data-a="${D.activeSetId ? 'resume' : 'starttoday'}">${ic('bolt')} ${D.activeSetId ? '继续进行中的练习' : '开始今日练习'}</button>` : ''}
      ${sel.date !== D.today && plan.status === 'confirmed' && sel.newPoints.length ? (() => {
        const todo = dayTodo(sel).length, past = sel.date < D.today;
        const label = !todo ? '再练这一天' : past ? '补上这一天' : '提前学这一天';
        const hint = !todo ? '这一天的知识点都练过了，可以再巩固一遍' : past ? '只练这一天还没学的知识点' : '只练这一天的新知识点；到期复习仍按实际日期安排';
        return `<div class="row" style="margin-top:14px;flex-wrap:wrap;gap:10px"><button class="btn ${todo && past ? 'primary' : ''}" data-a="practiceday" data-v="${esc(sel.day)}">${ic('bolt')} ${label} · ${dayCount(sel)} 题</button><span class="faint" style="font-size:12.5px">${hint}</span></div>`;
      })() : ''}
    </section>
  </div>`;
}

/** 自定进度的计划页：一条路径，没有日期。 */
function renderPath() {
  const plan = D.plan, t = D.stats, steps = plan.steps || [], next = nextStepNo();
  const selNo = steps.some(st => st.step === U.pathSel) ? U.pathSel : next ?? steps[0]?.step;
  const groups = [];
  for (const st of steps) { const ch = KP[st.newPoints[0]]?.chapter || ''; if (groups[groups.length - 1]?.ch !== ch) groups.push({ ch, steps: [] }); groups[groups.length - 1].steps.push(st); }
  const LABEL = { done: '已学', next: '下一站', doing: '进行中', later: '之后' };
  const row = st => {
    const state = stepState(st, next), open = st.step === selNo, todo = dayTodo(st).length;
    return `<button class="prow ${state} ${open ? 'sel' : ''}" data-a="pathsel" data-v="${esc(st.step)}"><span class="pdot"></span><span class="pt" data-content>${st.newPoints.map(kpTitle).map(esc).join(SEP())}</span><span class="ps">${LABEL[state]}</span></button>
      ${open ? `<div class="pdetail fade-in">
        <div class="row" style="flex-wrap:wrap;gap:8px">${st.newPoints.map(id => `<span class="chip ${M(id).attempts ? 'ok' : 'accent'}" data-content>${esc(kpTitle(id))}${M(id).attempts ? ` · ${pct(M(id).m)}` : ''}</span>`).join('')}</div>
        ${plan.status === 'confirmed' ? `<div class="row" style="margin-top:12px;flex-wrap:wrap;gap:8px">
          ${st.newPoints.map(id => `<button class="btn sm" data-a="openlesson" data-v="${esc(id)}">${ic('learn')} <span data-content>${esc(kpTitle(id))}</span></button>`).join('')}
          <button class="btn sm ${state === 'next' ? 'primary' : ''}" data-a="practicestep" data-v="${esc(st.step)}">${ic('bolt')} ${todo ? '练这一站' : '再练这一站'} · ${dayCount(st)} 题</button>
        </div>` : ''}
      </div>` : ''}`;
  };
  return `<div class="page fade-in">
    <div class="eyebrow">学习路径 · ${plan.status === 'confirmed' ? '已确认' : '草稿'}</div><h1 class="h1">${num(t.kpTotal)} 个知识点，按自己的节奏学</h1>
    ${plan.status === 'draft' ? `<div class="banner draft" style="margin-top:16px">${ic('spark')}<div class="grow"><b>这是 AI 老师排的学习路径草稿。</b>没有日期，按顺序想学就学；确认后「今日」页会告诉你下一站学什么。</div><button class="btn sm" data-a="askchange" data-v="我想调整学习路径：">告诉 AI 老师要改什么</button><button class="btn sm primary" data-a="confirmplan">确认路径</button></div>` : ''}
    <div class="row" style="margin:12px 0 20px;flex-wrap:wrap"><span class="chip">已学 ${num(t.learned)} / ${num(t.kpTotal)}</span><span class="chip">已掌握 ${num(t.mastered)}</span>${t.due.length ? `<span class="chip accent">可以复习 ${num(t.due.length)}</span>` : ''}${paceChip()}<span style="flex:1"></span>${plan.status === 'confirmed' ? `<button class="btn sm" data-a="askchange" data-v="我想调整学习路径：">${ic('spark')} 和 AI 老师调整路径</button>` : ''}</div>
    <section class="card"><div class="row" style="margin-bottom:6px"><div style="flex:1">${mbar(t.kpTotal ? t.learned / t.kpTotal : 0, 'var(--ok)')}</div><span class="faint" style="font-size:12.5px">已学 ${num(t.learned)} / ${num(t.kpTotal)} 个知识点</span></div>
      ${groups.map(g => `<div class="pgroup"><div class="pgh" data-content>${esc(g.ch)}</div>${g.steps.map(row).join('')}</div>`).join('')}
    </section>
  </div>`;
}
/** 切换学习节奏的确认框。 */
function paceDialog() {
  const self = selfPaced(), left = allPoints().filter(id => !M(id).attempts).length, pd = U.pd;
  if (self) return `<div class="h2">${ic('plan')} 改成按日程</div>
    <p style="margin-top:8px">${D.plan ? `把还没学的 ${left} 个知识点从今天起排进日历。学习记录、掌握度和复习都保留。` : '之后 AI 老师排计划时会带上日期。'}</p>
    ${D.plan ? `<div class="pdopts">
      <label class="chk"><input type="radio" name="pdkind" id="pdDaily" ${pd.kind === 'daily' ? 'checked' : ''}> <span>每天</span> <input type="number" id="pdCount" min="1" max="200" value="${num(pd.dailyCount)}"> <span>题</span></label>
      <label class="chk"><input type="radio" name="pdkind" id="pdDeadline" ${pd.kind === 'deadline' ? 'checked' : ''}> <span>在</span> <input type="number" id="pdDays" min="1" max="365" value="${num(pd.days)}"> <span>天内学完</span></label>
    </div>` : ''}
    <div class="acts"><button class="btn" data-a="closemodal">取消</button><button class="btn primary" data-a="paceok">改成按日程</button></div>`;
  return `<div class="h2">${ic('kps')} 改成自定进度</div>
    <p style="margin-top:8px">${D.plan ? '去掉日期，按知识点顺序自己安排：不再有每日任务，也不会显示"落后"。学习记录、掌握度和复习都保留，之后随时可以再排日程。' : '之后 AI 老师排的学习路径不带日期。'}</p>
    <div class="acts"><button class="btn" data-a="closemodal">取消</button><button class="btn primary" data-a="paceok">改成自定进度</button></div>`;
}

// ---------- render: learn（讲义）----------
const LSEC = { concept: '核心概念', walkthrough: '跟着走一遍', foryou: '对你来说', pitfalls: '常见的坑', cheatsheet: '速查', check: '自测' };
const lessonOf = id => D.lessons?.[id];
const allPoints = () => (D.syllabus?.chapters || []).flatMap(c => c.points.map(p => p.id));
/** 今天要学、还没练过、讲义也还没读的新知识点。 */
const learnTodo = () => (D.stats?.newToday || []).filter(id => !M(id).attempts && !lessonOf(id)?.read);
function lessonChip(id) {
  const l = lessonOf(id);
  if (!l) return '<span class="chip">还没写</span>';
  if (l.status === 'generating') return '<span class="chip accent">正在写…</span>';
  if (l.status === 'failed') return '<span class="chip bad">没写成</span>';
  return l.read ? `<span class="chip ok">${ic('check')}已读</span>` : `<span class="chip accent">约 ${num(l.minutes)} 分钟</span>`;
}
function renderLearn() {
  if (!D.syllabus) return `<div class="page fade-in"><div class="eyebrow">学习</div><h1 class="h1">还没有知识点</h1><div class="card empty" style="margin-top:20px"><div class="big">先确认知识点树</div>有了知识点，AI 老师才能为每一个写讲义。<div style="margin-top:14px"><button class="btn primary" data-a="nav" data-v="kps">去看知识点树</button></div></div></div>`;
  if (U.lessonId && KP[U.lessonId]) return renderLesson();
  const todo = learnTodo(), read = allPoints().filter(id => lessonOf(id)?.read).length;
  return `<div class="page fade-in">
    <div class="eyebrow">学习</div><h1 class="h1">做题之前，先读一读</h1>
    <div class="muted" style="margin-top:6px;font-size:13.5px">每个知识点一份讲义，由 AI 老师按你的背景和错题来写。只读不计分，随时可以跳过直接练。</div>
    <div class="row" style="margin:14px 0 20px;flex-wrap:wrap"><span class="chip">已读 ${read} / ${allPoints().length}</span>${todo.length ? `<button class="btn sm primary" data-a="learnfirst">${ic('learn')} 先学今天的 ${todo.length} 个新知识点</button>` : ''}</div>
    ${D.syllabus.chapters.map(c => `<section class="card" style="margin-bottom:14px">
      <div class="chhead"><b style="flex:1;min-width:0">${esc(c.title)}</b><span class="faint" style="font-size:12px">${c.points.filter(p => lessonOf(p.id)?.read).length}/${num(c.points.length)} 已读</span></div>
      ${c.points.map(p => `<button class="lrow" data-a="openlesson" data-v="${esc(p.id)}"><span class="lt">${esc(p.title)}</span>${(D.stats?.newToday || []).includes(p.id) && !M(p.id).attempts ? `<span class="chip warn">${selfPaced() ? '下一站' : '今日新学'}</span>` : ''}${lessonChip(p.id)}${ic('right')}</button>`).join('')}
    </section>`).join('')}
  </div>`;
}
function lessonBlock(b) {
  if (b.type === 'text') return `<div class="ltext" data-raw>${md(b.text)}</div>`;
  if (b.type === 'code') return `<div data-raw>${codeBlock(b.code, b.lang)}${b.caption ? `<div class="lcap">${fmt(b.caption)}</div>` : ''}</div>`;
  if (b.type === 'callout') return `<div class="lcall ${esc(b.tone)}" data-raw>${ic(b.tone === 'warn' ? 'x' : b.tone === 'tip' ? 'spark' : 'bolt')}<div>${md(b.text)}</div></div>`;
  if (b.type === 'table') return `<div class="ltablewrap" data-raw><table class="ltable">${b.head?.length ? `<thead><tr>${b.head.map(h => `<th>${fmt(h)}</th>`).join('')}</tr></thead>` : ''}<tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${fmt(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  if (b.type === 'diagram' && b.kind === 'compare') {
    const side = s => `<div class="lside"><div class="lsidet">${fmt(s.title)}</div>${s.code ? codeBlock(s.code, s.lang) : ''}${s.points ? `<ul>${s.points.map(p => `<li>${fmt(p)}</li>`).join('')}</ul>` : ''}</div>`;
    return `<figure class="lfig" data-raw><div class="lcompare">${side(b.left)}${side(b.right)}</div><figcaption>${fmt(b.caption)}</figcaption></figure>`;
  }
  // 图是唯一原样放进页面的内容：必须是字符串（服务端保存时已经过滤过标签和属性）。不是字符串就什么都不画，绝不把别的类型拼进 HTML。
  if (b.type === 'diagram') return typeof b.svg === 'string' ? `<figure class="lfig" data-raw><div class="lsvg">${b.svg}</div><figcaption>${fmt(b.caption)}</figcaption></figure>` : '';
  if (b.type === 'widget') {
    // 小组件的 HTML 绝不拼进这个页面：这里只放一个占位，mountWidgets() 再放一个隔离框架（/widget.html），用 postMessage 把 HTML 交给它。
    if (typeof b.html !== 'string') return '';
    const err = lessonOf(U.lessonId)?.widgetError || U.werr?.[U.lessonId];
    if (err) return `<figure class="lfig"><div class="lwerr"><b>这个交互小组件出错了</b><div class="lwfall" data-raw>${fmt(b.fallback)}</div><div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><button class="btn sm" data-a="widgetredo">${ic('spark')} 让 AI 老师重做</button><span class="faint mono" style="font-size:11.5px" data-raw>${esc(err)}</span></div></div></figure>`;
    return `<figure class="lfig"><div class="lwidget" data-th="${isDark() ? 'd' : 'l'}"><div class="lwload">正在载入交互小组件…</div></div><figcaption data-raw>${ic('bolt')} ${fmt(b.caption)}</figcaption></figure>`;
  }
  return '';
}
function lessonSection(s, kp) {
  if (s.kind === 'oneliner') return `<div class="lone"><div class="lonel">一句话</div><div class="lonet" data-raw>${fmt(s.text)}</div>${s.why ? `<div class="lonew" data-raw>${fmt(s.why)}</div>` : ''}</div>`;
  let body = '';
  if (s.kind === 'concept' || s.kind === 'foryou') body = s.blocks.map(lessonBlock).join('');
  else if (s.kind === 'walkthrough') {
    const cur = Math.min(U.lstep?.[kp] ?? 0, s.steps.length - 1), on = new Set(s.steps[cur].lines);
    const lines = s.code.split('\n');
    const py = /^py/i.test(s.lang || codeLang());
    let frame = null; for (let i = cur; i >= 0 && !frame; i--) { const sv = s.steps[i].svg; if (typeof sv === 'string' && sv) frame = sv; }   // 步进图：没有自己画面的步骤沿用上一步的；画面必须是字符串（服务端过滤过），其他类型不画
    const hide = s.predict && !U.lshow?.[kp] && cur < s.steps.length - 1;
    body = `${frame ? `<div class="lsvg lframe" data-raw>${frame}</div>` : ''}<div class="lwalk" data-raw>
      <pre class="code lwcode">${s.lang ? `<span class="lang">${esc(String(s.lang).toUpperCase())}</span>` : ''}${lines.map((l, i) => `<span class="lwl ${on.has(i + 1) ? 'on' : on.size ? 'dim' : ''}"><i>${i + 1}</i>${py ? hlPy(l) : esc(l)}\n</span>`).join('')}</pre>
      <div class="lsteps">${s.steps.map((st, i) => `<button class="lstep ${i === cur ? 'on' : ''}" data-a="lstep" data-v="${i}"><span class="n">${i + 1}</span><span>${fmt(st.text)}</span></button>`).join('')}</div>
    </div>${s.output ? (hide ? `<div class="lout"><button class="btn sm" data-a="lshow">${ic('spark')} 先猜一猜输出，再点开看</button></div>` : `<div class="lout"><span class="faint">输出</span><pre data-raw>${esc(s.output)}</pre></div>`) : ''}
    <div class="row" style="margin-top:8px;gap:8px"><button class="btn sm" data-a="lstep" data-v="${Math.max(0, cur - 1)}" ${cur ? '' : 'disabled'}>上一步</button><button class="btn sm ${cur < s.steps.length - 1 ? 'primary' : ''}" data-a="lstep" data-v="${Math.min(s.steps.length - 1, cur + 1)}" ${cur < s.steps.length - 1 ? '' : 'disabled'}>下一步</button><span class="faint" style="font-size:12px">${cur + 1} / ${num(s.steps.length)}</span>${s.verified ? `<span class="chip ok" style="margin-left:auto">${ic('check')}代码已实际运行</span>` : ''}</div>`;
  }
  else if (s.kind === 'pitfalls') body = s.items.map(it => `<div class="lpit">${it.yours ? '<div><span class="chip warn">你之前错在这里</span></div>' : ''}<div><span class="lk">你可能以为</span><span data-raw>${fmt(it.think)}</span></div><div><span class="lk">实际上</span><span data-raw>${fmt(it.actually)}</span></div></div>`).join('');
  else if (s.kind === 'cheatsheet') body = `<div class="ltablewrap" data-raw><table class="ltable lcheat"><tbody>${s.rows.map(r => `<tr><td>${fmt(r[0])}</td><td>${fmt(r[1])}</td></tr>`).join('')}</tbody></table></div>`;
  else if (s.kind === 'check') body = s.items.map((it, i) => {
    const pick = U.lcheck?.[kp]?.[i];
    return `<div class="lchk"><div class="lq" data-raw>${fmt(it.q)}</div><div class="row" style="flex-wrap:wrap;gap:8px;margin-top:8px">${it.options.map((o, j) => `<button class="btn sm ${pick == null ? '' : j === it.answer ? 'okbtn' : j === pick ? 'badbtn' : ''}" data-a="lcheck" data-v="${i}:${j}" data-raw>${fmt(o)}</button>`).join('')}</div>
      <div class="lwhy ${pick == null ? '' : pick === it.answer ? 'ok' : 'bad'}">${pick == null ? '<span class="faint">不计分，选一个看看解释</span>' : `<b>${pick === it.answer ? '对了。' : '不对。'}</b> <span data-raw>${fmt(it.why)}</span>`}</div></div>`;
  }).join('');
  return `<section class="lsec" id="lsec-${esc(s.kind)}"><h2 class="lh">${lab(LSEC, s.kind)}</h2>${body}</section>`;
}
function renderLesson() {
  const id = U.lessonId, kp = KP[id], st = lessonOf(id), L = D.lesson?.kpId === id ? D.lesson : null;
  const order = U.learnQueue?.includes(id) ? U.learnQueue : allPoints();
  const at = order.indexOf(id), prev = order[at - 1], next = order[at + 1];
  const inQueue = U.learnQueue?.includes(id);
  const head = `<button class="btn sm ghost" data-a="lessonlist" style="margin:-4px 0 10px -8px">${ic('left')} 全部讲义</button>
    <div class="row" style="flex-wrap:wrap;gap:8px"><span class="eyebrow">${esc(kp.chapter)}</span><span style="flex:1"></span>${L ? `<span class="faint" style="font-size:12.5px;display:inline-flex;gap:5px;align-items:center">${ic('clock')}约 ${num(L.minutes)} 分钟</span>` : ''}${st?.read ? `<span class="chip ok">${ic('check')}已读</span>` : ''}</div>
    <h1 class="h1" data-raw>${esc(L?.title || kp.title)}</h1>`;
  const practise = `<button class="btn ${inQueue && next ? '' : 'primary'}" data-a="practicelesson" data-v="${esc(id)}">${ic('bolt')} 练这个知识点 · 5 题</button>`;
  if (!L) {
    const gen = st?.status === 'generating';
    return `<div class="page lesson fade-in">${head}
      <div class="card empty" style="margin-top:20px">${gen
        ? `<div class="big">${offline() ? '等 AI 老师上线后开始写' : 'AI 老师正在为你写这份讲义…'}</div>${offline() ? '在你的 AI 工具里输入 <code>/learn</code>，讲义写好后会自动出现在这里。' : '通常不到一分钟。写好后会自动出现在这里。'}<div class="lskel"><i></i><i></i><i></i></div>`
        : st?.status === 'failed' ? `<div class="big">这份讲义没有写成</div>${esc(st.error || '')}<div style="margin-top:14px"><button class="btn primary" data-a="openlesson" data-v="${esc(id)}">再试一次</button></div>`
        : `<div class="big">还没有这份讲义</div><div style="margin-top:14px"><button class="btn primary" data-a="openlesson" data-v="${esc(id)}">让 AI 老师写</button></div>`}
      </div>
      <div class="row" style="margin-top:16px;justify-content:center">${practise.replace('btn primary', 'btn')}</div></div>`;
  }
  const revising = !!st?.revising;
  return `<div class="page lesson fade-in" data-lkey="${esc(id)}:${num(L.version)}">${head}
    <div class="row" style="margin:12px 0 18px;flex-wrap:wrap;gap:8px">${[['讲简单点', '请把这份讲义讲得更简单一些，少用术语，多用例子。'], ['讲深一点', '请把这份讲义讲得更深入一些，补充原理和边界情况。'], ['换个例子', '请换一组例子和图来讲这份讲义。']].map(([l, ask]) => `<button class="btn sm" data-a="lessonask" data-v="${esc(ask)}" ${revising ? 'disabled' : ''}>${l}</button>`).join('')}${revising ? `<span class="chip accent">${offline() ? '等 AI 老师上线后重写' : 'AI 老师正在重写…'}</span>` : ''}</div>
    ${L.sections.map((s, i) => lessonSection(s, id) + (i === 0 ? videoCard(id, L) : '')).join('')}
    ${L.sources?.length ? `<section class="lsec"><h2 class="lh">出处</h2>${L.sources.map((c, i) => citeBlock(c, `l:${id}:${i}`)).join('')}</section>` : ''}
    <div class="lfoot" id="lessonEnd">
      ${prev ? `<button class="btn sm ghost" data-a="openlesson" data-v="${esc(prev)}">${ic('left')} 上一份</button>` : '<span></span>'}
      <span style="flex:1"></span>
      ${practise}
      ${inQueue && !next ? `<button class="btn primary" data-a="starttoday">${ic('bolt')} 开始今日练习</button>` : ''}
      <span style="flex:1"></span>
      ${next ? `<button class="btn sm ${inQueue ? 'primary' : 'ghost'}" data-a="openlesson" data-v="${esc(next)}">下一份 ${ic('right')}</button>` : '<span></span>'}
    </div>
  </div>`;
}
// ---------- 视频讲解：把讲义做成一两分钟的动画（本机装了 Manim 才有） ----------
const videoOf = id => D.videos?.[id];
const videoHintOff = () => { try { return localStorage.getItem('folo.videoHint') === 'off'; } catch { return false; } };
const VSTAGES = ['script', 'render', 'check'];
/** 讲义页里的视频卡片：还没有 → 生成中 → 播放器。放在「一句话」下面。 */
function videoCard(id, L) {
  const V = D.video, v = videoOf(id);
  if (!V) return '';   // 演示模式，或者服务不支持
  const kp = encodeURIComponent(id);
  if (v?.status === 'generating') {
    const at = Math.max(0, VSTAGES.indexOf(v.stage)), total = num(v.total), ch = Math.min(num(v.chapter), total);
    const pct = at === 0 ? 8 : at === 1 ? 20 + (total ? ch / total * 65 : 0) : 92;
    const labels = ['写分镜和动画代码', v.voicing ? '合成旁白' : total && at === 1 ? `渲染 ${ch} / ${total}` : '渲染', '检查画面'];
    return `<section class="lvideo">
      <div class="lvsteps">${labels.map((l, i) => `<span class="lvstep ${i < at ? 'done' : i === at ? 'now' : ''}">${i < at ? ic('check') : i === at ? '<i class="spin"></i>' : '<i class="dot"></i>'}<span>${l}</span></span>`).join('')}</div>
      <div class="lvbar"><i style="width:${Math.round(pct)}%"></i></div>
      <div class="row" style="margin-top:10px;gap:10px"><span class="faint" style="font-size:12.5px;flex:1;min-width:0">${offline() && at === 0 ? '等 AI 老师上线后开始做' : num(v.attempts) > 1 ? `第 ${num(v.attempts)} 次渲染：上一次出错了，AI 老师改了代码` : '可以离开这个页面，做好后会自动出现在这里。'}</span><button class="btn sm" data-a="videocancel">取消</button></div>
    </section>`;
  }
  const failed = v?.status === 'failed' ? `<div class="lvfail"><b>视频没有做成</b><div class="faint" style="font-size:12.5px;margin-top:2px;word-break:break-word">${esc(v.error || '')}</div><div class="row" style="margin-top:10px;gap:8px"><button class="btn sm primary" data-a="videogen" ${V.available ? '' : 'disabled'}>再试一次</button><button class="btn sm ghost" data-a="videodismiss">关闭</button></div></div>` : '';
  if (v?.has) {
    const src = `/api/video?kp=${kp}&v=${num(v.version)}`;
    const stale = v.lessonVersion && L.version > v.lessonVersion;
    return `<section class="lvideo ready">${failed}
      ${vplayer(src, v)}
      <div class="lvchap">${(v.chapters || []).map((c, i) => `<button class="lvc" data-a="vseek" data-v="${num(c.start)}"><span class="n">${i + 1}</span><span data-raw>${esc(c.title)}</span></button>`).join('')}</div>
      <div class="row lvfoot"><span class="faint">根据讲义第 ${num(v.lessonVersion)} 版生成 · 本机渲染 · ${mm(num(v.duration))}</span><span class="faint">${v.voice ? `旁白：${esc(String(v.voice.name).replace(/^[a-z]{2}-[A-Z]{2}-|Neural$/g, ''))}${v.voice.online ? '（联网合成）' : ''}` : v.voiceFailed ? '旁白没有配上（语音服务没有响应）' : '只有字幕'}</span>${stale ? '<span class="chip warn">讲义已更新</span>' : ''}<span style="flex:1"></span>${failed ? '' : `<button class="btn sm ${stale ? '' : 'ghost'}" data-a="videogen" ${V.available ? '' : 'disabled'}>${ic('refresh')} 重新生成</button>`}<a class="btn sm ghost" href="${src}&f=py" target="_blank" rel="noopener">查看动画代码</a></div>
    </section>`;
  }
  if (failed) return `<section class="lvideo">${failed}</section>`;
  if (!V.available) {
    if (videoHintOff()) return '';
    return `<section class="lvideo lvhint"><span class="lvicon">${ic('video')}</span><div style="flex:1;min-width:0"><b>视频讲解</b><div class="muted" style="font-size:13px;margin-top:2px">视频讲解需要先安装 Manim（3Blue1Brown 的动画引擎）。在终端里运行 <code>uv tool install manim</code> 或 <code>pipx install manim</code>，一分钟内这里会出现「生成视频」按钮。</div></div><button class="btn sm ghost" data-a="videohintoff">不再提示</button></section>`;
  }
  return `<section class="lvideo lvhint"><span class="lvicon">${ic('video')}</span><div style="flex:1;min-width:0"><b>把这份讲义做成 1–2 分钟的动画</b><div class="muted" style="font-size:13px;margin-top:2px">AI 老师写讲稿和动画代码，在你的电脑上渲染。大约 1–3 分钟。${V.voice ? V.voice.online ? '旁白用联网语音合成，讲稿文字会发给语音服务。' : '旁白用本机的声音。' : ''}</div></div><button class="btn" data-a="videogen">生成视频</button></section>`;
}
// 播放到哪一章，就点亮哪一章的按钮。直接改 DOM，不重绘（重绘会让视频从头开始）。
document.addEventListener('timeupdate', e => {
  const v = e.target; if (!v.classList?.contains('lvplayer')) return;
  let cur = -1; const chips = [...v.closest('.lvideo').querySelectorAll('.lvc')];
  chips.forEach((c, i) => { if (v.currentTime + 0.05 >= +c.dataset.v) cur = i; });
  chips.forEach((c, i) => c.classList.toggle('on', i === cur));
}, true);

// ---------- 视频播放器 ----------
// 自己画控制条（像 YouTube）：章节分段的进度条、倍速、全屏、快捷键。字幕默认关着，按 CC 或 c 打开，记住选择。
// 字幕不用浏览器自带的显示（会盖在画面中间偏下、样式没法管），而是读字幕轨当前的句子，放在控制条上方。
const VP_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
const vclock = s => { s = Math.max(0, Math.floor(+s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** 一个视频播放器的 HTML。章节变成进度条上的分段；状态（播放、进度、字幕）由下面的事件直接改 DOM，不重绘。 */
function vplayer(src, v) {
  const dur = Math.max(1, num(v.duration)), chs = (v.chapters || []).filter(c => num(c.start) < dur).sort((a, b) => num(a.start) - num(b.start));
  if (!chs.length || num(chs[0].start) > 0) chs.unshift({ title: '', start: 0 });
  const segs = chs.map((c, i) => { const a = num(c.start), b = i + 1 < chs.length ? num(chs[i + 1].start) : dur; return `<div class="vpseg" data-from="${a}" data-to="${b}" data-title="${esc(c.title)}" style="flex:${Math.max(0.01, b - a).toFixed(2)} 1 0"></div>`; }).join('');
  return `<div class="vp paused fresh" tabindex="0" data-dur="${dur}">
    <video class="lvplayer" playsinline preload="metadata" src="${src}"><track kind="captions" srclang="${esc(D.topic?.explainLanguage || D.topic?.language || 'zh')}" label="CC" src="${src}&f=vtt"></video>
    <div class="vpcap" data-raw hidden></div>
    <button class="vpbig" data-vp="play" title="播放（k）">${ic('vplay')}</button>
    <div class="vpctl">
      <div class="vpbar">${segs}<i class="vpknob"></i><div class="vptip"><b data-raw></b><span></span></div></div>
      <div class="vprow">
        <button class="vpb vpplay" data-vp="play" title="播放 / 暂停（k）">${ic('vplay', 'ip-play')}${ic('vpause', 'ip-pause')}</button>
        <button class="vpb" data-vp="back" title="后退 10 秒（j）">${ic('vback')}</button>
        <button class="vpb" data-vp="fwd" title="前进 10 秒（l）">${ic('vfwd')}</button>
        <span class="vpvolw"><button class="vpb" data-vp="mute" title="静音（m）">${ic('vvol', 'ip-vol')}${ic('vmute', 'ip-mute')}</button><input class="vpvol" type="range" min="0" max="1" step="0.05" value="1" title="音量"></span>
        <span class="vptime"><span class="vpcur">0:00</span> / ${vclock(dur)}</span>
        <span class="vpch" data-raw></span>
        <span style="flex:1"></span>
        <button class="vpb vpccb" data-vp="cc" aria-pressed="false" title="字幕（c）"><span class="vpcc">CC</span></button>
        <button class="vpb vpspeed" data-vp="speed" title="播放速度"><b>1×</b></button>
        <button class="vpb" data-vp="fs" title="全屏（f）">${ic('vfs', 'ip-fs')}${ic('vfsx', 'ip-fsx')}</button>
      </div>
      <div class="vpmenu" hidden><div class="vpmh">播放速度</div>${VP_RATES.map(r => `<button data-vp="rate" data-v="${r}">${r === 1 ? '正常' : `${r}×`}</button>`).join('')}</div>
    </div>
  </div>`;
}
const vpPrefs = () => { try { return JSON.parse(localStorage.getItem('folo-player') || '{}') || {}; } catch { return {}; } };
const vpSave = p => { try { localStorage.setItem('folo-player', JSON.stringify({ ...vpPrefs(), ...p })); } catch { /* 隐私模式 */ } };
const vpOf = el => (el && el.closest ? el.closest('.vp') : null);
const vpVid = vp => vp.querySelector('video');
/** 第一次碰到这个播放器时套上记住的设置（字幕、倍速、音量）。 */
function vpSetup(vp) {
  if (vp.__ready) return;
  vp.__ready = true;
  const v = vpVid(vp), p = vpPrefs();
  v.playbackRate = VP_RATES.includes(p.rate) ? p.rate : 1;
  if (typeof p.vol === 'number' && p.vol >= 0 && p.vol <= 1) v.volume = p.vol;
  v.muted = !!p.muted;
  vpCC(vp, !!p.cc);
  vpSync(vp);
}
function vpCC(vp, on) {
  const tr = vpVid(vp).textTracks?.[0];
  vp.classList.toggle('cc', on);
  vp.querySelector('[data-vp=cc]')?.setAttribute('aria-pressed', String(on));
  if (tr) { tr.mode = on ? 'hidden' : 'disabled'; tr.oncuechange = () => vpCue(vp); }
  vpCue(vp);
}
function vpCue(vp) {
  const tr = vpVid(vp).textTracks?.[0], box = vp.querySelector('.vpcap');
  const cues = vp.classList.contains('cc') && tr?.activeCues ? [...tr.activeCues] : [];
  const t = cues.map(c => (c.getCueAsHTML ? c.getCueAsHTML().textContent : c.text)).join('\n').replace(/`([^`\n]+)`/g, '$1').trim();   // 讲稿里标代码的反引号不显示
  if (box.textContent !== t) box.textContent = t;
  box.hidden = !t;
}
/** 进度条上某个横坐标对应的时间（落在两段之间的缝里时算后一段的开头）。 */
function vpTimeAt(vp, x) {
  const segs = [...vp.querySelectorAll('.vpseg')];
  for (const s of segs) {
    const r = s.getBoundingClientRect();
    if (x <= r.right || s === segs[segs.length - 1]) { const f = Math.min(1, Math.max(0, (x - r.left) / (r.width || 1))); return { t: +s.dataset.from + f * (+s.dataset.to - +s.dataset.from), title: s.dataset.title }; }
  }
  return { t: 0, title: '' };
}
/** 按视频现在的状态更新控制条。 */
function vpSync(vp) {
  const v = vpVid(vp), t = v.currentTime || 0;
  vp.classList.toggle('paused', v.paused);
  vp.classList.toggle('muted', v.muted || v.volume === 0);
  if (!v.paused || t > 0.2) vp.classList.remove('fresh');
  vp.querySelector('.vpcur').textContent = vclock(t);
  let buf = 0;
  for (let i = 0; i < (v.buffered?.length || 0); i++) if (v.buffered.start(i) <= t + 0.5) buf = Math.max(buf, v.buffered.end(i));
  let title = '', knob = 0;
  const bar = vp.querySelector('.vpbar').getBoundingClientRect();
  for (const s of vp.querySelectorAll('.vpseg')) {
    const a = +s.dataset.from, b = +s.dataset.to, f = x => Math.min(1, Math.max(0, (x - a) / ((b - a) || 1)));
    s.style.setProperty('--p', f(t)); s.style.setProperty('--b', f(buf));
    if (t >= a - 0.05) { title = s.dataset.title; const r = s.getBoundingClientRect(); knob = r.left - bar.left + f(t) * r.width; }
  }
  vp.querySelector('.vpknob').style.left = `${knob}px`;
  const ch = vp.querySelector('.vpch'); if (ch.textContent !== title) ch.textContent = title;
  vp.querySelector('[data-vp=speed] b').textContent = `${v.playbackRate}×`;
  vp.querySelectorAll('[data-vp=rate]').forEach(b => b.classList.toggle('on', +b.dataset.v === v.playbackRate));
  const vol = vp.querySelector('.vpvol'); vol.value = v.muted ? 0 : v.volume; vol.style.setProperty('--v', vol.value);
}
/** 有动作时露出控制条；播放中 2.5 秒没动静就收起来。 */
function vpWake(vp) {
  vp.classList.remove('idle');
  clearTimeout(vp.__idle);
  vp.__idle = setTimeout(() => { if (!vpVid(vp).paused && !vp.querySelector('.vpmenu:not([hidden])') && !vp.classList.contains('drag')) vp.classList.add('idle'); }, 2500);
}
function vpMenu(vp, open) { const m = vp.querySelector('.vpmenu'); m.hidden = open === undefined ? !m.hidden : !open; }
function vpDo(vp, what, val) {
  const v = vpVid(vp), d = v.duration || +vp.dataset.dur || 0, seek = x => { v.currentTime = Math.min(Math.max(0, x), Math.max(0, d - 0.05)); };
  if (what !== 'speed' && what !== 'rate') vpMenu(vp, false);
  if (what === 'play') { if (v.paused || v.ended) { if (v.ended) v.currentTime = 0; v.play?.()?.catch?.(() => {}); } else v.pause(); }
  else if (what === 'back') seek(v.currentTime - 10);
  else if (what === 'fwd') seek(v.currentTime + 10);
  else if (what === 'back5') seek(v.currentTime - 5);
  else if (what === 'fwd5') seek(v.currentTime + 5);
  else if (what === 'mute') { v.muted = !(v.muted || v.volume === 0); if (!v.muted && v.volume === 0) v.volume = 0.5; vpSave({ muted: v.muted, vol: v.volume }); }
  else if (what === 'volup' || what === 'voldown') { v.volume = Math.min(1, Math.max(0, v.volume + (what === 'volup' ? 0.1 : -0.1))); v.muted = false; vpSave({ muted: false, vol: v.volume }); }
  else if (what === 'cc') { const on = !vp.classList.contains('cc'); vpCC(vp, on); vpSave({ cc: on }); }
  else if (what === 'speed') vpMenu(vp);
  else if (what === 'rate') { v.playbackRate = +val || 1; vpSave({ rate: v.playbackRate }); vpMenu(vp, false); }
  else if (what === 'fs') {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl === vp) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    else (vp.requestFullscreen || vp.webkitRequestFullscreen)?.call(vp)?.catch?.(() => {});
  }
  vpSync(vp);
}
document.addEventListener('click', e => {
  for (const m of document.querySelectorAll('.vpmenu:not([hidden])')) if (!m.contains(e.target) && !e.target.closest?.('[data-vp=speed]')) m.hidden = true;
  const vp = vpOf(e.target); if (!vp) return;
  vpSetup(vp); vpWake(vp);
  if (!vp.contains(document.activeElement)) vp.focus({ preventScroll: true });
  const b = e.target.closest('[data-vp]');
  if (b) { vpDo(vp, b.dataset.vp, b.dataset.v); return; }
  if (e.target.closest('.vpctl')) return;
  vpDo(vp, 'play');   // 点画面：播放 / 暂停
});
document.addEventListener('dblclick', e => { const vp = vpOf(e.target); if (vp && !e.target.closest('.vpctl')) vpDo(vp, 'fs'); });
/** 焦点在播放器上时的按键。返回做了什么（没做返回 ''）。单个按键都归播放器：页面自己的快捷键（n 开始练习、/、?）不响应，免得看视频时误按跳走。 */
function vpKey(vp, e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return '';
  if (e.target?.classList?.contains('vpvol') && /^Arrow/.test(e.key)) return '';   // 音量条自己处理方向键
  const keys = { ' ': 'play', k: 'play', j: 'back', l: 'fwd', ArrowLeft: 'back5', ArrowRight: 'fwd5', ArrowUp: 'volup', ArrowDown: 'voldown', m: 'mute', c: 'cc', f: 'fs' };
  const what = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!what) { if (e.key.length === 1) e.stopPropagation(); return ''; }
  e.preventDefault(); e.stopPropagation();
  vpSetup(vp); vpWake(vp); vpDo(vp, what);
  return what;
}
document.addEventListener('keydown', e => { const vp = vpOf(document.activeElement); if (vp) vpKey(vp, e); }, true);
document.addEventListener('input', e => {
  if (!e.target.classList?.contains('vpvol')) return;
  const vp = vpOf(e.target), v = vpVid(vp);
  vpSetup(vp); v.volume = +e.target.value; v.muted = v.volume === 0; vpSave({ vol: v.volume, muted: v.muted }); vpSync(vp);
});
// 拖动进度条；鼠标停在上面时显示那一点的时间和章节
document.addEventListener('pointerdown', e => {
  const bar = e.target.closest?.('.vpbar'); if (!bar || e.button) return;
  const vp = vpOf(bar), v = vpVid(vp);
  vpSetup(vp); vp.classList.add('drag'); bar.setPointerCapture?.(e.pointerId);
  const go = x => { v.currentTime = Math.min(vpTimeAt(vp, x).t, Math.max(0, (v.duration || +vp.dataset.dur) - 0.05)); vpSync(vp); };
  go(e.clientX);
  const move = ev => go(ev.clientX), up = () => { vp.classList.remove('drag'); bar.removeEventListener('pointermove', move); vpWake(vp); };
  bar.addEventListener('pointermove', move);
  bar.addEventListener('pointerup', up, { once: true }); bar.addEventListener('pointercancel', up, { once: true });
});
document.addEventListener('pointermove', e => {
  const vp = vpOf(e.target); if (!vp) return;
  vpWake(vp);
  const bar = e.target.closest('.vpbar'); if (!bar) return;
  const { t, title } = vpTimeAt(vp, e.clientX), tip = bar.querySelector('.vptip'), r = bar.getBoundingClientRect();
  tip.querySelector('b').textContent = title; tip.querySelector('span').textContent = vclock(t);
  const w = tip.offsetWidth || 60;
  tip.style.left = `${Math.min(r.width - w / 2, Math.max(w / 2, e.clientX - r.left))}px`;
});
document.addEventListener('pointerleave', e => { const vp = e.target.classList?.contains('vp') ? e.target : null; if (vp && !vpVid(vp).paused) { clearTimeout(vp.__idle); vp.__idle = setTimeout(() => vp.classList.add('idle'), 600); } }, true);
for (const ev of ['loadedmetadata', 'play', 'pause', 'timeupdate', 'progress', 'seeked', 'volumechange', 'ratechange', 'ended']) {
  document.addEventListener(ev, e => { const vp = vpOf(e.target); if (!vp || e.target.tagName !== 'VIDEO') return; vpSetup(vp); vpSync(vp); if (ev === 'play' || ev === 'pause') vpWake(vp); }, true);
}
document.addEventListener('fullscreenchange', () => { for (const vp of document.querySelectorAll('.vp')) vpSync(vp); });

// ---------- 资料：学习者自己的 PDF、笔记、代码库 ----------
/** 出处的位置写法：PDF 写页码（印刷页码和 PDF 页序不同时两个都写），文本和代码写文件和行号。 */
function citeWhere(c) {
  if (c.page) return c.label && c.label !== String(c.page) ? `第 ${esc(c.label)} 页（PDF 第 ${num(c.page)} 页）` : `第 ${num(c.page)} 页`;
  if (c.lines) return c.lines[1] !== c.lines[0] ? `第 ${num(c.lines[0])}–${num(c.lines[1])} 行` : `第 ${num(c.lines[0])} 行`;
  return '';
}
/** 资料名、文件名（资料原文，不翻译）和位置（界面文字），用 · 隔开。 */
const citeMeta = c => [`<span data-raw>${esc(c.title)}</span>`, c.file && c.file !== c.title ? `<span data-raw>${esc(c.file)}</span>` : '', citeWhere(c) ? `<span>${citeWhere(c)}</span>` : ''].filter(Boolean).join('<span> · </span>');
/** 一条出处：引文、翻译、位置和「看原文」。引文是资料原文，只当文字显示。 */
function citeBlock(c, key) {
  return `<div class="cite"><div class="cq" data-raw>${esc(c.quote)}</div>${c.gloss ? `<div class="cg" data-raw>${esc(c.gloss)}</div>` : ''}
    <div class="cm"><span class="cw">${ic('sources')}${citeMeta(c)}</span>${D.features?.sources ? `<button class="btn sm ghost" data-a="viewsrc" data-v="${esc(key)}">看原文</button>` : ''}</div></div>`;
}
const SKIP_LABEL = { ignored: '忽略的文件', binary: '图片和二进制文件', tooLarge: '太大的文件', secret: '像密钥的文件', generated: '生成或压缩的文件', link: '符号链接', overLimit: '超出上限', unreadable: '读不了的文件' };
const bigNum = n => String(num(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function srcStatus(x) {
  if (x.status === 'proposed') return '<span class="chip warn">待确认</span>';
  if (x.status === 'indexing') return `<span class="chip accent">读取中${x.progress?.total ? ` ${num(x.progress.done)}/${num(x.progress.total)}` : ''}</span>`;
  if (x.status === 'error') return `<span class="chip bad">${x.indexedAt ? '读取失败 · 用上次的结果' : '读取失败'}</span>`;
  return '<span class="chip ok">已读取</span>';
}
function srcCard(x) {
  const st = x.stats, skipped = Object.entries(st?.skipped || {}).filter(([, n]) => n);
  const facts = st ? [`${num(st.files)} 个文件`, st.pages ? `${num(st.pages)} 页` : '', `${bigNum(st.chars)} 字`, x.git?.commit ? `提交 ${esc(x.git.commit)}` : ''].filter(Boolean).map(t => `<span>${t}</span>`).join('<span> · </span>') : '';
  const ch = x.changes?.counts;
  return `<section class="card srccard">
    <div class="row srchead">
      <span class="tic" style="background:var(--accent-soft);color:var(--accent-text)">${ic(x.kind === 'folder' ? 'folder' : 'note')}</span>
      <div class="srcmain">
        <div class="row" style="gap:8px;flex-wrap:wrap"><b class="srct" data-raw>${esc(x.title)}</b>${srcStatus(x)}</div>
        <div class="faint srcp">${x.uploaded ? '上传的文件' : `<span data-raw>${esc(x.path || '')}</span>`}</div>
        ${facts ? `<div class="srcf">${facts}</div>` : ''}
      </div>
      ${x.status !== 'proposed' ? `<span class="seg srctrust" title="AI 老师怎么对待这份资料">${[['reference', '参考资料'], ['notes', '我的笔记']].map(([v, l]) => `<button class="${x.trust === v ? 'on' : ''}" data-a="srctrust" data-v="${esc(x.id)}:${v}">${l}</button>`).join('')}</span>` : ''}
    </div>
    ${x.status !== 'proposed' ? `<div class="srchint">${x.trust === 'notes' ? '我的笔记：可能有写错的地方，AI 老师会按正确的教并指出来' : '参考资料：以它为准；AI 老师觉得过时或有误时会加一句说明'}</div>` : ''}
    ${x.status === 'proposed' ? `<div class="banner draft" style="margin:12px 0 0">${ic('spark')}<div class="grow">AI 老师提议把这个位置作为学习资料。确认之后才会读取。</div><button class="btn sm primary" data-a="srcconfirm" data-v="${esc(x.id)}">确认添加</button><button class="btn sm" data-a="srcremove" data-v="${esc(x.id)}">不要</button></div>` : ''}
    ${x.status === 'error' ? `<div class="banner err" style="margin:12px 0 0"><div class="grow">${esc(x.error || '')}</div></div>` : ''}
    ${x.noTextPages?.length ? `<div class="srcnote warn">${x.noTextPages.map(n => `<div>「${esc(n.file)}」有 ${num(n.pages)} 页读不到文字（可能是扫描页），这些页暂时不能用来出题</div>`).join('')}</div>` : ''}
    ${skipped.length ? `<div class="srcnote"><span>跳过了：</span>${skipped.map(([k, n]) => `<span>${SKIP_LABEL[k] || esc(k)}</span> ${num(n)}`).join(SEP())}</div>` : ''}
    ${(x.notes || []).length ? `<div class="srcnote">${x.notes.map(n => `<div>${esc(n)}</div>`).join('')}</div>` : ''}
    ${ch ? `<div class="srcnote accent">重新读取后：新增 ${num(ch.added)} 个、改动 ${num(ch.changed)} 个、删除 ${num(ch.removed)} 个文件</div>` : ''}
    ${x.status !== 'proposed' ? `<div class="row srcacts">
      <button class="btn sm ghost" data-a="srcreindex" data-v="${esc(x.id)}" ${x.status === 'indexing' ? 'disabled' : ''}>${ic('refresh')} 重新读取</button>
      ${x.uploaded ? '' : `<button class="btn sm ghost" data-a="srcrelink" data-v="${esc(x.id)}">${ic('folder')} 重新指定位置</button>`}
      <span style="flex:1"></span>
      <button class="btn sm ghost" data-a="srcremove" data-v="${esc(x.id)}">${ic('trash')} 移除</button>
    </div>` : ''}
  </section>`;
}
function srcAdder() {
  const pick = D.features?.pick;
  return `<section class="card">
    <div class="h2">${ic('plus')} 添加资料</div>
    <div class="row srcadd">
      <input id="srcPath" placeholder="文件或文件夹的完整路径，例如 ~/Documents/教材.pdf" value="${esc(U.srcPath || '')}" autocomplete="off" spellcheck="false">
      <button class="btn primary" data-a="srcadd">添加</button>
    </div>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
      ${pick ? `<button class="btn sm" data-a="srcpick" data-v="folder">${ic('folder')} 选择文件夹…</button><button class="btn sm" data-a="srcpick" data-v="file">${ic('note')} 选择文件…</button>` : ''}
      <button class="btn sm" data-a="srcupload">${ic('upload')} 上传文件</button>
    </div>
    <div class="srchint" style="margin-left:0">${pick ? '<div>选择：文件留在原处，改了之后可以重新读取</div>' : ''}<div>上传：随学另存一份，之后改原文件不影响它</div></div>
    <div class="faint" style="font-size:12.5px;margin-top:10px;line-height:1.6">可以是有文字的 PDF、Markdown 或文本笔记、代码仓库。文件夹里 .gitignore 忽略的文件、像密钥的文件（.env、私钥等）会跳过。按路径添加的资料留在原处，只记位置；AI 老师只读到它用到的段落。</div>
  </section>`;
}
function sourcesStartCard() {
  const list = D.sources || [], ok = list.some(x => x.indexedAt), busy = list.some(x => x.status === 'indexing');
  const row = (n, cls, t, d, btn) => `<div class="step ${cls}"><div class="no">${cls === 'done' ? ic('check') : n}</div><div style="flex:1;min-width:0"><div class="t">${t}</div><div class="d">${d}</div></div>${btn || ''}</div>`;
  return `<section class="card" style="margin-top:20px">
    <div class="h2">${ic('sources')} 从你的资料开始</div>
    <div class="steps">
      ${row(1, ok ? 'done' : 'cur', '添加资料', '教材 PDF、笔记文件夹或代码仓库，可以加好几份。', ok ? '' : `<button class="btn primary sm" data-a="nav" data-v="sources">去添加</button>`)}
      ${row(2, ok ? 'cur' : '', '开始规划', 'AI 老师会先看资料的目录，再问你想学哪部分、现在的基础和目标。', ok ? `<button class="btn primary sm" data-a="srcstart" ${busy ? 'disabled' : ''}>${busy ? '资料读取中…' : '开始规划'}</button>` : '')}
      ${row(3, '', '确认知识点树和计划', '每个知识点都对应资料里讲它的地方。')}
    </div>
  </section>`;
}
function renderSources() {
  const list = D.sources || [];
  const pending = D.topic.fromSources === 'pending';
  const linked = new Set(Object.values(KP).flatMap(p => (p.refs || []).map(r => r.sid)));
  const fresh = list.filter(x => x.indexedAt && (!linked.has(x.id) || x.changes));
  const busy = list.some(x => x.status === 'indexing');
  return `<div class="page fade-in">
    <div class="eyebrow">学习资料</div>
    <h1 class="h1">资料</h1>
    <p class="muted" style="margin:6px 0 18px;font-size:14px">AI 老师依据这里的资料写讲义、出题，每道题都标出原文在哪一页、哪几行。资料留在你的电脑上。</p>
    ${pending ? `<div class="banner draft">${ic('spark')}<div class="grow">${list.some(x => x.indexedAt) ? '资料准备好了就开始规划：AI 老师会先看目录，再问你想学哪部分。' : '先添加至少一份资料。'}</div>${list.some(x => x.indexedAt) ? `<button class="btn primary sm" data-a="srcstart" ${busy ? 'disabled' : ''}>${busy ? '资料读取中…' : '开始规划'}</button>` : ''}</div>`
      : D.syllabus && fresh.length ? `<div class="banner draft">${ic('spark')}<div class="grow">${fresh.length === 1 ? `「${esc(fresh[0].title)}」` : `${num(fresh.length)} 份资料`}还没有对应到知识点，或者有了变化。</div><button class="btn primary sm" data-a="srcplan" ${busy ? 'disabled' : ''}>让 AI 老师据此补充知识点</button></div>` : ''}
    ${list.map(srcCard).join('')}
    ${srcAdder()}
  </div>`;
}
function sourceModal(m) {
  const r = m.res;
  if (!r) return `<div class="h2">${ic('quote')} 原文</div><div class="faint" style="padding:20px 0">正在读取…</div>`;
  const where = r.kind === 'pdf' ? (r.label || '').replace(/^p\.(\S+) \(PDF p\.(\d+)\)$/, '第 $1 页（PDF 第 $2 页）').replace(/^p\.(\d+)$/, '第 $1 页') : r.from ? `第 ${num(r.from)}–${num(r.to)} 行` : '';
  const body = r.missing ? `<div class="banner draft" style="margin:12px 0">${ic('note')}<div class="grow">这份资料已经不在了（被移除，或者在另一台电脑上）。下面是保存时的引文。</div></div>`
    : r.kind === 'pdf' ? `<pre class="srctext" data-raw>${esc(r.text)}</pre>`
    : `<div class="srclines" data-raw>${(r.rows || []).map(([n, t]) => `<div class="${n >= r.mark[0] && n <= r.mark[1] ? 'hit' : ''}"><span class="ln">${num(n)}</span><span class="lt">${esc(t) || ' '}</span></div>`).join('')}</div>`;
  return `<div class="h2">${ic('quote')} <span data-raw>${esc(r.title || '')}</span></div>
    <div class="faint" style="font-size:12.5px;margin-top:4px">${r.file ? `<span data-raw>${esc(r.file)}</span>` : ''}${r.file && where ? '<span> · </span>' : ''}${where ? `<span>${esc(where)}</span>` : ''}</div>
    ${r.moved ? `<div class="banner draft" style="margin:12px 0 0">${ic('note')}<div class="grow">资料改动过，原文里已经找不到这句引文。下面是它原来所在的位置。</div></div>` : ''}
    <div class="cite" style="margin-top:12px"><div class="cq" data-raw>${esc(r.quote || '')}</div>${r.gloss ? `<div class="cg" data-raw>${esc(r.gloss)}</div>` : ''}</div>
    ${body}
    <div class="acts"><button class="btn primary" data-a="closemodal">关闭</button></div>`;
}
/** 上传一个或几个文件（一个一个传，服务同时只收一个）。 */
async function uploadSources(files) {
  for (const f of files) {
    toast(`正在上传「${f.name}」`, 'upload');
    let j;
    try { j = await (await fetch('/api/sources/upload?name=' + encodeURIComponent(f.name), { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: f })).json(); }
    catch { toast('无法连接本地服务', 'x'); return; }
    if (!j.ok) { toast(j.error || '上传失败', 'x'); continue; }
    if (j.state) applyState(j.state);
  }
}

// ---------- 交互小组件：隔离框架 ----------
const isDark = () => U.theme === 'dark' || (U.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
const WIDGET_VARS = ['--bg', '--surface', '--surface-2', '--border', '--border-2', '--text', '--text-2', '--text-3', '--accent', '--accent-h', '--accent-soft', '--accent-text', '--ok', '--ok-soft', '--bad', '--bad-soft', '--warn', '--warn-soft', '--code-bg', '--mono'];
// 小组件是 AI 老师写的 HTML + JS，页面不信任它。它不在这个页面里运行，而是在 /widget.html 这个宿主页里：
//   · 框架是 sandbox="allow-scripts"、没有 allow-same-origin，宿主页的响应头里也有 CSP sandbox：来源是不透明的，
//     读不到这个页面的 DOM、Cookie 和本地存储，不能弹窗、提交表单、跳转整个页面；
//   · 宿主页有自己的内容安全策略（default-src 'none'，只许内联脚本和样式、data: 图片）：不能 fetch / XHR / WebSocket，
//     不能加载外部脚本、样式、字体、图片；
//   · 它仍然可以让自己这个框架跳转（location、链接），也就是能发出一个 GET，地址里可以带上它自己知道的内容；
//     这个页面的 frame-src 'self' 把跳转目标限制在本站，跳转后的页面它读不到。所以不能说它"完全不能联网"。
// 页面和框架之间只有 postMessage：页面发一次 init（小组件的 HTML 和主题颜色），框架回报内容高度、ready 和运行错误。
// 以前用的是 srcdoc，但 srcdoc 框架会继承这个页面的 CSP（script-src 'self'），内联脚本跑不了，所以换成单独的宿主页。
/** 发给宿主页的那一条 init 消息。基础样式和报告高度/错误的脚本都在 widget.html 里。 */
function widgetInit(html) {
  const cs = getComputedStyle(document.documentElement);
  const vars = WIDGET_VARS.map(v => `${v}:${String(cs.getPropertyValue(v)).trim()}`).join(';');
  return { folo: 1, t: 'init', html: typeof html === 'string' ? html : '', vars, dark: isDark() };
}
const lessonWidget = () => (D.lesson?.sections || []).flatMap(s => s.blocks || []).find(b => b.type === 'widget' && typeof b.html === 'string');
function mountWidgets() {
  if (U.view !== 'learn' || D.lesson?.kpId !== U.lessonId) return;
  const w = lessonWidget(); if (!w) return;
  for (const box of document.querySelectorAll('.lwidget:not([data-m])')) {
    box.dataset.m = '1';
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');          // 没有 allow-same-origin：来源不透明，读不到这个页面，也用不了这个页面的 Cookie 和存储
    f.setAttribute('referrerpolicy', 'no-referrer');
    f.title = String(w.caption ?? ''); f.dataset.kp = U.lessonId;
    f.__html = w.html;                                   // 等宿主页说"好了"（t:'host'）再发过去，见 onWidgetMessage
    f.src = '/widget.html';
    box.appendChild(f);
  }
}
/** 框架发来的消息。只认自己放的框架（比对 e.source）；框架的来源是不透明的，所以不能比对 e.origin。 */
function onWidgetMessage(e) {
  const m = e.data; if (!m || m.folo !== 1) return;
  const f = [...document.querySelectorAll('.lwidget iframe')].find(x => x.contentWindow === e.source);
  if (!f) return;
  if (m.t === 'host') {
    // 宿主页载入完成：把小组件交给它。每个框架只发一次；来源不透明，targetOrigin 只能是 '*'，所以只发给自己框架的 contentWindow
    if (f.__sent) return;
    f.__sent = true;
    f.contentWindow.postMessage(widgetInit(f.__html), '*');
  }
  else if (m.t === 'h') f.style.height = Math.max(60, Math.min(640, +m.h || 0)) + 'px';
  else if (m.t === 'ready') f.parentElement.classList.add('ready');
  else if (m.t === 'error') {
    const kp = f.dataset.kp; if (U.werr?.[kp]) return;
    (U.werr ||= {})[kp] = String(m.msg || 'error').slice(0, 300);
    act('reportWidgetError', { kpId: kp, message: U.werr[kp] });
  }
}
addEventListener('message', onWidgetMessage);

// ---------- 重绘时保留小组件和视频 ----------
// 整页 innerHTML 重绘会让隔离框架重新加载、丢掉学习者操作到一半的状态；正在播放的视频也会从头开始。
// 所以讲义页里有小组件或视频时，只替换变了的部分：沿着"#app → … → 讲义页"这条路径原地更新，讲义页里没变的小节不动。
const stampSrc = root => root.querySelectorAll('.page.lesson[data-lkey] > *').forEach(c => { c.__src = c.outerHTML; });
function canMorph(oldP, newP, keep, neu) {
  if (oldP === keep) return newP === neu && oldP.children.length === newP.children.length;
  const oc = [...oldP.children], nc = [...newP.children];
  if (oc.length !== nc.length) return false;
  const i = oc.findIndex(c => c === keep || c.contains(keep));
  if (i < 0 || !(nc[i] === neu || nc[i].contains(neu)) || oc[i].tagName !== nc[i].tagName) return false;
  return canMorph(oc[i], nc[i], keep, neu);
}
function doMorph(oldP, newP, keep) {
  const oc = [...oldP.children], nc = [...newP.children];
  if (oldP === keep) {
    oc.forEach((o, k) => { const src = nc[k].outerHTML; if (o.__src !== src) { nc[k].__src = src; o.replaceWith(nc[k]); } });
    return;
  }
  oc.forEach((o, k) => {
    if (!(o === keep || o.contains(keep))) { o.replaceWith(nc[k]); return; }
    for (const a of [...o.attributes]) if (!nc[k].hasAttribute(a.name)) o.removeAttribute(a.name);
    for (const a of [...nc[k].attributes]) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
    doMorph(o, nc[k], keep);
  });
}
function swapApp(html) {
  const app = document.getElementById('app');
  const keep = app.querySelector('.page.lesson[data-lkey]');
  if (keep && keep.querySelector('.lwidget iframe, .lvplayer')) {
    const tpl = document.createElement('template'); tpl.innerHTML = html;
    const neu = [...tpl.content.querySelectorAll('.page.lesson[data-lkey]')].find(n => n.dataset.lkey === keep.dataset.lkey);
    if (neu && canMorph(app, tpl.content, keep, neu)) { doMorph(app, tpl.content, keep); return; }
  }
  app.innerHTML = html;
  stampSrc(app);
}

/** 读到讲义末尾就记为已读。 */
function watchLessonEnd() {
  const end = document.getElementById('lessonEnd'), id = U.lessonId;
  if (!end || U.view !== 'learn' || !id || lessonOf(id)?.read || D.lesson?.kpId !== id || U.marking === id) return;
  const root = document.querySelector('.main');
  const io = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    io.disconnect();
    if (U.view !== 'learn' || U.lessonId !== id || U.marking === id) return;
    U.marking = id; act('markLessonRead', { kpId: id }).then(() => { U.marking = null; });
  }, { root, threshold: 0.6 });
  io.observe(end);
}

// ---------- render: panel ----------
function renderPanel() {
  const key = ctxKey(), isQ = key !== 'assistant';
  const th = threadOf(key);
  let head, top = '', chips = [], ph;
  if (isQ) {
    const s = cset(), q = cq(), a = s.answers[q.id];
    head = `<div class="pav">${ic('spark')}</div><div style="min-width:0;flex:1"><div class="ttl">第 ${cidx() + 1} 题 · 讲解与问答</div><div class="ctx">${esc(q.kpIds.map(kpTitle).join(' · '))}</div></div>`;
    top = explainCard(q, a, s);
    chips = a?.grading ? [] : !shown(a) ? (a ? [] : ['给我一点提示']) : [(!a.correct ? '为什么我错了？' : '为什么是这个答案？'), '再举个例子', '出一道类似的题'];
    ph = shown(a) ? '对这道题还有什么疑问？' : a?.grading ? '判分完成后可以继续追问' : a ? '交卷后可以继续追问' : '卡住了？可以要提示（不会直接告诉你答案）';
  } else {
    head = `<div class="pav">${ic('spark')}</div><div style="min-width:0;flex:1"><div class="ttl">学习助手</div><div class="ctx">${D.topic ? esc(D.topic.title) + ' · 计划、进度、任何问题' : '新建主题后开始'}</div></div>`;
    chips = !D.topic ? [] : !D.syllabus ? [] : D.plan?.status === 'confirmed' ? ['今天先学什么？', '总结一下我最近的薄弱点', '我想调整计划'] : [];
    ph = D.topic ? '问 AI 老师任何关于学习的问题…' : '先新建一个学习主题';
  }
  const typing = pendingFor(key, isQ ? ['chat.message'] : ['chat.message', 'topic.create', 'syllabus.confirm', 'plan.confirm', 'set.finished']);
  const off = offline();
  const msgs = th.map((m, n) => m.role === 'user'
    ? `<div class="msg user"><div><div class="bub">${fmt(m.text).replace(/\n/g, '<br>')}</div>${typing && off && n === th.length - 1 ? '<div class="q">排队中 · AI 老师上线后回复</div>' : ''}</div></div>`
    : `<div class="msg"><div class="av">${ic('spark')}</div><div class="bub">${md(m.text)}</div></div>`).join('');
  const dots = typing && !off ? `<div class="msg"><div class="av">${ic('spark')}</div><div class="typing"><i></i><i></i><i></i></div></div>` : '';
  const empty = !th.length && !top && !typing ? `<div class="faint" style="text-align:center;padding:30px 10px;font-size:13px">${D.topic ? '这里是你和 AI 老师的对话。<br>你在这里发的消息，AI 老师会看到并回复。' : '新建主题后，AI 老师会在这里和你一起制定计划。'}</div>` : '';
  const draft = U.drafts['chat:' + key] || '';
  return `<aside class="panel">
    <div class="presize" data-resize title="拖动调整宽度，双击恢复默认"></div>
    <div class="phead">${head}<button class="iconbtn" data-a="panel" title="收起">${ic('right')}</button></div>
    <div class="pbody" id="pbody">${top}${th.length && isQ ? '<div class="sysline">问答</div>' : ''}${empty}${msgs}${dots}</div>
    <div class="pfoot">
      ${chips.length ? `<div class="suggest">${chips.map(c => `<button class="sugg" data-a="sugg" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      <div class="inbox ${V.state}">${V.state === 'recording'
        ? `<div class="wavebox" title="正在听…说完再点一次麦克风"><canvas id="voiceWave"></canvas></div>`
        : `<textarea id="chatInput" rows="1" placeholder="${esc(V.state === 'transcribing' ? '正在转成文字…' : ph)}" ${D.topic && V.state !== 'transcribing' ? '' : 'disabled'}>${esc(draft)}</textarea>`}${voiceButton()}<button class="send" data-a="send" ${draft.trim() ? '' : 'disabled'} title="发送">${ic('send')}</button></div>
      <div class="infoot"><span id="voiceHint">${V.state === 'recording' ? '正在录音 ' + mm((Date.now() - V.t0) / 1000) + ' · Esc 取消' : V.state === 'transcribing' ? '本机 Whisper 正在转写…' : '↵ 发送 · ⇧↵ 换行'}</span><span>${off ? '离线：消息会排队' : D.agent.demo ? '演示模式' : `已连接 ${esc(agentName())}`}</span></div>
    </div>
  </aside>`;
}
function explainCard(q, a, s) {
  if (!a) return finished(s) ? `<div class="xcard"><div class="xhead lock">${ic('lock')} 这道题没有作答</div></div>`
    : `<div class="xcard"><div class="xhead lock">${ic('lock')} 提交答案后显示讲解</div><div class="xsec muted" style="font-size:13px">先独立思考。卡住了可以在下面要一个提示，AI 老师不会直接告诉你答案。</div></div>`;
  if (a.grading) return `<div class="xcard"><div class="xhead warn">${ic('spark')} ${offline() ? '等待 AI 老师上线后判分' : 'AI 老师正在判分…'}</div>${offline() ? '' : '<div class="xsec"><div class="typing"><i></i><i></i><i></i></div></div>'}</div>`;
  if (a.hidden) return `<div class="xcard"><div class="xhead lock">${ic('lock')} 整套交卷后统一显示讲解</div></div>`;
  const ex = q.explanation || {}, secs = [];
  if (q.type === 'short') {
    secs.push(`<div class="xsec"><div class="h">评分要点</div>${(q.rubric || []).map((r, i) => `<div class="rubric"><span class="m" style="color:${a.rubricHits?.[i] ? 'var(--ok)' : 'var(--bad)'}">${ic(a.rubricHits?.[i] ? 'check' : 'x')}</span><span>${fmt(r)}</span></div>`).join('')}${a.comment ? `<div style="margin-top:8px">${md(a.comment)}</div>` : ''}${a.gradeError ? `<div style="margin-top:8px;color:var(--bad)">${esc(a.gradeError)}</div>` : ''}</div>`);
    if (q.reference) secs.push(`<div class="xsec"><div class="h">参考答案</div>${md(q.reference)}</div>`);
    if (ex.summary) secs.push(`<div class="xsec"><div class="h">讲解</div>${md(ex.summary)}</div>`);
  } else {
    secs.push(`<div class="xsec"><div class="h">核心讲解</div>${md(ex.summary || '')}</div>`);
    if (ex.options && Object.keys(ex.options).length) {
      const bad = k => arr(a.response).includes(k) && !arr(q.answer).includes(k);
      const order = [...optsOf(q)].sort((x, y) => bad(y.key) - bad(x.key));
      secs.push(`<div class="xsec"><div class="h">逐项解析</div>${order.filter(o => ex.options[o.key]).map(o => { const ok = arr(q.answer).includes(o.key), mine = bad(o.key); return `<div class="xopt ${ok ? 'ok' : mine ? 'bad mine' : ''}"><span class="k">${esc(o.key)}</span><div style="flex:1;min-width:0">${mine ? '<b>你的选择 · </b>' : ''}${fmt(ex.options[o.key])}</div></div>`; }).join('')}</div>`);
    }
  }
  if (ex.example) secs.push(`<div class="xsec"><div class="h">举个例子</div>${md(ex.example)}</div>`);
  if (q.source) secs.push(`<div class="xsec"><div class="h">出处</div>${citeBlock(q.source, `q:${s.meta.id}/${q.id}`)}</div>`);
  if (ex.tip) secs.push(`<div class="xsec"><div class="h">记住一句话</div>${fmt(ex.tip)}</div>`);
  if (a.feedback) secs.push(`<div class="xsec fade-in" style="background:var(--accent-soft)"><div class="h" style="color:var(--accent-text)">针对你的作答</div>${md(a.feedback)}</div>`);
  else if (a.feedbackPending) secs.push(`<div class="xsec"><div class="xpend">${ic('spark')} ${offline() ? '已排队，AI 老师上线后分析' : 'AI 老师正在分析你的作答…'}</div></div>`);
  if (a.flag) secs.push(a.flag.status === 'pending'
    ? `<div class="xsec"><div class="xpend">${ic('flag')} 已反馈「${esc(a.flag.reason)}」· ${offline() ? 'AI 老师上线后复核' : 'AI 老师正在复核…'}</div></div>`
    : `<div class="xsec fade-in" style="background:var(--warn-soft)"><div class="h" style="color:var(--warn)">复核结果${a.flag.regraded ? ' · 已重新判分' : a.flag.changed ? ' · 题目已修正' : ''}</div>${md(a.flag.result || '')}</div>`);
  const head = q.type === 'short'
    ? `<div class="xhead ${a.correct ? 'ok' : 'warn'}">${ic(a.correct ? 'check' : 'note')} 得分 ${Math.round((a.score || 0) * 100)} · ${a.correct ? '要点基本覆盖' : '还差一些要点'}</div>`
    : `<div class="xhead ${a.correct ? 'ok' : 'bad'}">${ic(a.correct ? 'check' : 'x')} ${a.correct ? '回答正确' : `${a.skipped ? '你选了“我不会”' : '你选了 ' + esc(arr(a.response).join(SEP()))}，正确答案是 ${esc(arr(q.answer).join(SEP()))}`}</div>`;
  const btns = [
    !a.correct && !a.feedback && !a.feedbackPending ? `<button class="btn sm" data-a="personal">${ic('spark')} 针对我的答案再分析</button>` : '',
    !a.flag ? `<button class="btn sm ghost" data-a="flag">${ic('flag')} 这题有问题</button>` : '',
  ].join('');
  const flagBox = U.flagOpen === q.id ? `<div class="flagbox fade-in"><div style="font-size:12.5px;font-weight:600">哪里有问题？AI 老师会复核，有误就修正并重新判分。</div><div class="toggles">${['答案有误', '题目表述不清', '有多个正确答案', '超出学习范围'].map(r => `<button class="tog" data-a="flagwhy" data-v="${r}">${r}</button>`).join('')}</div></div>` : '';
  return `<div class="xcard fade-in">${head}${secs.join('')}${btns ? `<div class="xacts">${btns}</div>` : ''}${flagBox}</div>`;
}

// ---------- render: root ----------
let lastKey = null, lastAnim = null, composing = false, pendingRender = false;
function render(scrollTop) {
  if (!D) return;
  if (composing) { pendingRender = true; return; }   // 输入法正在组字时不重绘，避免打断输入
  document.documentElement.lang = U.lang === 'en' ? 'en' : 'zh-CN';   // 标签页标题和文档语言跟着界面语言走
  document.title = U.lang === 'en' ? 'Folo' : '随学 · Folo';
  const active = document.activeElement, focusId = active && active.id, selStart = active && active.selectionStart;
  const pb = document.getElementById('pbody'), pScroll = pb ? pb.scrollTop : 0;
  const pAtBottom = !pb || pb.scrollHeight - pb.scrollTop - pb.clientHeight < 48;   // 重绘前是否停在对话末尾
  const mainEl = document.querySelector('.main'), mScroll = mainEl ? mainEl.scrollTop : 0;

  let main;
  if (!D.topic) main = renderWelcome();
  else if (U.view === 'practice') {
    const s = cset();
    main = !s ? renderSetup() : s.meta.status === 'failed' ? renderFailed() : (finished(s) && !U.reviewing) ? renderSummary() : renderQuestion();
  }
  else if (U.view === 'wrong') main = renderWrong();
  else if (U.view === 'kps') main = renderKps();
  else if (U.view === 'plan') main = renderPlan();
  else if (U.view === 'learn') main = renderLearn();
  else if (U.view === 'stats') main = renderStats();
  else if (U.view === 'sources') main = renderSources();
  else main = renderToday();
  if (ctxKey() === 'assistant' && (narrow() ? U.drawer : U.panel)) U.unread = false;

  swapApp(`<div class="app ${U.panel ? '' : 'nopanel'} ${U.drawer ? 'drawer' : ''} ${U.connected ? '' : 'disconnected'} ${resizing ? 'resizing' : ''}" ${panelStyle()}>${renderTop()}${U.connected ? '' : `<div class="connbar">和本地服务的连接断开了。重新打开你的 AI 工具并输入 /learn，页面会自动恢复。</div>`}<div class="body">${D.topic ? renderNav() : '<nav class="nav"></nav>'}<main class="main">${main}</main>${renderPanel()}</div><div class="backdrop" data-a="closedrawer"></div></div>${modal()}`);

  localize(document.getElementById('app'));
  watchLessonEnd();
  mountWidgets();
  const s = cset();
  const animKey = U.view + '|' + (s ? [s.meta.id, cidx(), s.meta.status, U.reviewing, !!cq()].join(':') : '') + '|' + (D.topic?.id || '');
  if (!U.anim && animKey === lastAnim) document.querySelectorAll('.fade-in,.pop-in').forEach(el => el.classList.remove('fade-in', 'pop-in'));
  lastAnim = animKey; U.anim = false;
  const key = ctxKey() + '|' + U.view;
  const nb = document.getElementById('pbody');
  // 侧边栏滚动位置：
  //   切到学习助手 → 直接显示最新消息；切到某道题 → 从讲解开头看起；
  //   同一个对话里重绘 → 原来停在末尾就继续贴着末尾（有新消息时自动跟上），否则保持用户滚到的位置。
  const pin = () => {
    const b = document.getElementById('pbody'); if (!b) return;
    b.scrollTop = key !== lastKeyBefore ? (ctxKey() === 'assistant' ? b.scrollHeight : 0) : (pAtBottom ? b.scrollHeight : pScroll);
  };
  const lastKeyBefore = lastKey;
  pin();
  lastKey = key;
  const nm = document.querySelector('.main');
  if (nm && !scrollTop) nm.scrollTop = mScroll;
  if (focusId) { const el = document.getElementById(focusId); if (el && !el.disabled) { el.focus(); try { el.setSelectionRange(selStart, selStart); } catch { /* number 输入框不支持 */ } } }
  autosize(); pin();   // 输入框高度变化会改变对话区高度，调整后再定位一次
  requestAnimationFrame(() => { autosize(); pin(); });
}
let shownModal = null;
function modal() {
  const m = U.modal; if (!m) { shownModal = null; return ''; }
  let inner = '';
  if (m.type === 'help') {
    const k = (keys, d) => `<div class="kk">${keys.map(x => `<span class="kbd">${x}</span>`).join('')}</div><div>${d}</div>`;
    inner = `<div class="h2">${ic('keyboard')} 快捷键</div><div class="keys">${k(['A', '–', 'E'], '选择选项（也可用 1–5）')}${k(['↵'], '提交 / 下一题')}${k(['⌘', '↵'], '提交简答题')}${k(['←', '→'], '上一题 / 下一题')}${k(['/'], '到侧边栏提问')}${k(['N'], '新建练习')}${k(['?'], '显示本帮助')}${k(['Esc'], '关闭弹窗 / 退出输入框')}</div><div class="acts"><button class="btn" data-a="closemodal">关闭</button></div>`;
  } else if (m.type === 'source') {
    inner = sourceModal(m);
  } else if (m.type === 'srcrelink') {
    inner = `<div class="h2">${ic('folder')} 重新指定位置</div><p class="muted" style="margin-top:8px;font-size:13.5px">资料搬到别处之后，指到新的位置。题目和讲义里的出处保持不变。</p>
      <div class="form"><input id="srcRelink" value="${esc(U.srcRelink || '')}" placeholder="新的完整路径" autocomplete="off" spellcheck="false"></div>
      <div class="acts">${D.features?.pick ? `<button class="btn" data-a="srcrelinkpick">${ic('folder')} 选择…</button><span style="flex:1"></span>` : ''}<button class="btn" data-a="closemodal">取消</button><button class="btn primary" data-a="srcrelinkok">重新读取</button></div>`;
  } else if (m.type === 'confirm') {
    inner = `<div class="h2">${esc(m.title)}</div><p style="margin-top:8px">${esc(m.text)}</p><div class="acts"><button class="btn" data-a="closemodal">取消</button><button class="btn primary" data-a="modalok" id="modalOk">${esc(m.ok)}</button></div>`;
  } else if (m.type === 'topicsettings') {
    inner = `<div class="h2">${ic('note')} 主题设置</div><div class="form"><label for="tsTitle" style="margin-top:10px">名称</label><input id="tsTitle" value="${esc(U.ts.title)}" maxlength="60" autocomplete="off">${langFields('ts', U.ts.lang, U.ts.explain)}<p style="margin-top:12px">语言的改动从下一组题开始生效，已有的题目不变。</p><div class="acts"><button class="btn" data-a="closemodal">取消</button><button class="btn primary" data-a="savetopic">保存</button></div>
      <div class="danger"><div class="dh">归档</div>
        <div class="drow"><div><b>归档主题</b><div class="faint">从列表里收起来，数据原样保留，随时可以恢复</div></div><button class="btn sm" data-a="archivetopic">${ic('archive')} 归档</button></div>
      </div>
      <div class="danger"><div class="dh">重置和删除</div>
        ${[['progress', '重置进度', '清空练习记录和掌握度，保留知识点树、计划和讲义'], ['all', '重新开始', '只保留名称和语言，回到第一步重新规划'], ['delete', '删除主题', '从列表里移除这个主题']].map(([k, l, d]) => `<div class="drow"><div><b>${l}</b><div class="faint">${d}</div></div><button class="btn sm badbtn" data-a="topicdanger" data-v="${k}">${l}…</button></div>`).join('')}
      </div></div>`;
  } else if (m.type === 'topicdanger') {
    const T = {
      progress: ['重置进度', ['练习记录和所有题组', '掌握度和复习排期', '错题本', '知识点笔记', '讲义的已读标记'], ['知识点树', '计划（从今天重新排）', '讲义', '和学习助手的对话'], '重置进度'],
      all: ['重新开始', ['知识点树和计划', '练习记录、掌握度、错题本、笔记', '讲义', '和学习助手的对话'], ['主题名称和语言设置'], '重新开始'],
      delete: ['删除主题', ['这个主题的全部内容'], [], '删除'],
    }[m.kind];
    const li = a => a.map(x => `<li>${x}</li>`).join('');
    inner = `<div class="h2"><span>${T[0]}</span> · <span data-content>${esc(D.topic.title)}</span></div>
      <div class="dlist"><div><div class="dk bad">会清空</div><ul>${li(T[1])}</ul></div>${T[2].length ? `<div><div class="dk ok">会保留</div><ul>${li(T[2])}</ul></div>` : ''}</div>
      <p style="margin-top:10px">旧数据不会被销毁：会先放进学习文件夹的 <code>.trash</code> 里，需要时可以手动搬回来。</p>
      ${m.kind === 'all' ? `<label class="chk" style="margin-top:10px"><input type="checkbox" id="tdPlacement" ${U.td.placement ? 'checked' : ''}> <span>重新规划前先做摸底测试</span></label>` : ''}
      ${m.kind === 'delete' ? `<div class="form"><label for="tdName" style="margin-top:10px">输入主题名称以确认</label><input id="tdName" placeholder="${esc(D.topic.title)}" autocomplete="off" value="${esc(U.td.typed)}"></div>` : ''}
      <div class="acts"><button class="btn" data-a="closemodal">取消</button><button class="btn badbtn" id="tdOk" data-a="topicdangerok" ${m.kind === 'delete' && U.td.typed.trim() !== D.topic.title ? 'disabled' : ''}>${T[3]}</button></div>`;
  } else if (m.type === 'syledit') {
    const e = U.se, H = { renameChapter: '给这一章改名', renamePoint: '给知识点改名', addPoint: '添加知识点', addChapter: '添加一章' }[e.op];
    inner = `<div class="h2">${H}</div><div class="form">
      ${e.op === 'addPoint' ? `<p style="margin-top:8px">加到「<span data-content>${esc(e.chapterTitle)}</span>」</p>` : ''}
      <label for="seTitle" style="margin-top:10px">${e.op === 'addChapter' || e.op === 'renameChapter' ? '章节名称' : '知识点名称'}</label><input id="seTitle" value="${esc(e.title)}" maxlength="80" autocomplete="off">
      ${e.op === 'addChapter' ? `<label for="sePoint">第一个知识点</label><input id="sePoint" value="${esc(e.pointTitle)}" maxlength="80" autocomplete="off">` : ''}
      ${e.op === 'addPoint' || e.op === 'addChapter' ? `<p style="margin-top:12px">新知识点会排进${selfPaced() ? '路径' : '计划'}。讲义和题目在你学到它时由 AI 老师生成。</p>` : ''}
      <div class="acts"><button class="btn" data-a="closemodal">取消</button><button class="btn primary" data-a="syleditok">${e.op.startsWith('add') ? '添加' : '保存'}</button></div></div>`;
  } else if (m.type === 'pace') {
    inner = paceDialog();
  } else if (m.type === 'newtopic') {
    inner = `<div class="h2">${ic('plus')} 新建学习主题</div>${topicForm(true)}`;
  }
  // 弹窗已经开着时的重绘（比如在弹窗里点了一个选项）不重放出场动画，否则会闪一下
  const key = m.type + (m.kind || ''), still = shownModal === key;
  shownModal = key;
  return `<div class="modal-bg ${still ? 'still' : ''}" data-a="closemodal"><div class="modal" data-stop="1">${inner}</div></div>`;
}
function autosize() { const t = document.getElementById('chatInput'); if (t) { t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight) + 'px'; } }
function applyTheme() { if (U.theme === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', U.theme); }

// ---------- 语音输入：浏览器录音 → 本机 Whisper 转文字 → 填进输入框 ----------
// 只有服务端检测到本机装了本地 Whisper（D.voice.available）时才显示麦克风按钮。
const V = { state: 'idle', rec: null, stream: null, chunks: [], t0: 0, key: null, cancelled: false, ac: null, analyser: null, levels: [], raf: 0, lastLevelAt: 0 };
const VOICE_MAX_SEC = 300;
function voiceButton() {
  if (!D.voice?.available || !D.topic || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return '';
  const t = V.state === 'recording' ? '结束录音并转成文字' : V.state === 'transcribing' ? '正在转写…' : '语音输入';
  return `<button class="mic ${V.state}" data-a="voice" title="${t}" ${V.state === 'transcribing' ? 'disabled' : ''}>${V.state === 'recording' ? ic('stop') : V.state === 'transcribing' ? '<span class="spin"></span>' : ic('mic')}</button>`;
}
async function voiceToggle() {
  if (V.state === 'recording') { V.rec.stop(); return; }
  if (V.state !== 'idle') return;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { toast(e.name === 'NotAllowedError' ? '没有麦克风权限：请在浏览器里允许这个页面使用麦克风' : '无法使用麦克风', 'x'); return; }
  V.stream = stream; V.chunks = []; V.cancelled = false; V.key = ctxKey(); V.t0 = Date.now();
  V.rec = new MediaRecorder(stream);
  V.rec.ondataavailable = e => { if (e.data.size) V.chunks.push(e.data); };
  V.rec.onstop = voiceFinish;
  V.rec.start();
  V.state = 'recording';
  waveStart(stream);
  render();
}

// ----- 录音时的声波：把麦克风音量画成从右向左滚动的竖条 -----
function waveStart(stream) {
  V.levels = []; V.lastLevelAt = 0;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    V.ac = new AC();
    V.analyser = V.ac.createAnalyser();
    V.analyser.fftSize = 1024;
    V.ac.createMediaStreamSource(stream).connect(V.analyser);
  } catch { V.analyser = null; }   // 画不了声波不影响录音
  const buf = new Uint8Array(1024);
  const tick = now => {
    if (V.state !== 'recording') return;
    if (V.analyser && now - V.lastLevelAt >= 45) {     // 每 45ms 取一次音量
      V.lastLevelAt = now;
      V.analyser.getByteTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; sum += x * x; }
      const rms = Math.sqrt(sum / buf.length);
      V.levels.push(Math.min(1, Math.pow(rms * 4.5, 0.7)));   // 放大并压缩，让小声也看得见
      if (V.levels.length > 400) V.levels.shift();
    }
    waveDraw();
    V.raf = requestAnimationFrame(tick);
  };
  V.raf = requestAnimationFrame(tick);
}
function waveStop() {
  cancelAnimationFrame(V.raf);
  try { V.ac?.close(); } catch { /* 已经关闭 */ }
  V.ac = null; V.analyser = null;
}
function waveDraw() {
  const c = document.getElementById('voiceWave'); if (!c) return;
  const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const css = getComputedStyle(c);
  const bar = 3, gap = 2, step = bar + gap, n = Math.floor(w / step), mid = h / 2;
  for (let i = 0; i < n; i++) {
    const lv = V.levels[V.levels.length - n + i];          // 最新的在最右边
    const x = i * step + (w - n * step) / 2;
    const bh = lv === undefined ? 2 : Math.max(2, lv * (h - 4));
    g.fillStyle = lv === undefined ? css.getPropertyValue('--border-2') : css.getPropertyValue('--accent');
    g.globalAlpha = lv === undefined ? 0.7 : 0.55 + 0.45 * Math.min(1, lv * 1.5);
    g.beginPath();
    if (g.roundRect) g.roundRect(x, mid - bh / 2, bar, bh, 1.5); else g.rect(x, mid - bh / 2, bar, bh);
    g.fill();
  }
  g.globalAlpha = 1;
}
function voiceCancel() {
  if (V.state !== 'recording') return;
  V.cancelled = true; V.rec.stop();
}
async function voiceFinish() {
  waveStop();
  V.stream?.getTracks().forEach(t => t.stop());
  const blob = new Blob(V.chunks, { type: V.rec.mimeType || 'audio/webm' });
  const sec = (Date.now() - V.t0) / 1000;
  if (V.cancelled || sec < 0.4 || !blob.size) { V.state = 'idle'; render(); if (!V.cancelled) toast('录音太短了', 'note'); return; }
  V.state = 'transcribing'; render();
  try {
    const wav = await toWav16k(blob);
    const lang = D.topic?.explainLanguage || D.topic?.language || 'auto';
    const r = await fetch('/api/transcribe?lang=' + encodeURIComponent(lang), { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || '转写失败');
    if (!j.text) toast('没有听清，再说一次试试', 'note');
    else {
      const k = 'chat:' + V.key, cur = U.drafts[k] || '';
      U.drafts[k] = cur + (cur && !/\s$/.test(cur) ? ' ' : '') + j.text;
    }
  } catch (e) { toast('语音转文字失败：' + (e.message || e), 'x'); }
  V.state = 'idle'; render();
  const el = document.getElementById('chatInput');
  if (el && ctxKey() === V.key) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}
/** 把浏览器录的音（webm/mp4）解码并重采样成 16kHz 单声道 16 位 WAV——Whisper 直接能读，不需要 ffmpeg。 */
async function toWav16k(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  const audio = await ac.decodeAudioData(await blob.arrayBuffer());
  ac.close();
  const rate = 16000, frames = Math.max(1, Math.ceil(audio.duration * rate));
  const off = new OfflineAudioContext(1, frames, rate);
  const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) { const x = Math.max(-1, Math.min(1, pcm[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return buf;
}
setInterval(() => {
  if (V.state !== 'recording') return;
  const sec = (Date.now() - V.t0) / 1000, el = document.getElementById('voiceHint');
  if (el) el.textContent = trString('正在录音 ' + mm(sec) + ' · Esc 取消');
  if (sec >= VOICE_MAX_SEC) V.rec.stop();
}, 500);

// ---------- 侧边栏宽度：拖动左边缘调整 ----------
let resizing = false;
const PW_MIN = 300;
const pwMax = () => Math.max(PW_MIN, Math.min(900, window.innerWidth - (window.innerWidth <= 1180 ? 62 : 196) - 440));   // 给题目区至少留 440px
const clampPw = w => Math.round(Math.max(PW_MIN, Math.min(pwMax(), w)));
function panelStyle() { return U.pw && U.panel && !narrow() ? `style="--pw:${clampPw(U.pw)}px"` : ''; }
document.addEventListener('pointerdown', e => {
  if (!e.target.closest?.('[data-resize]') || narrow()) return;
  e.preventDefault();
  resizing = true;
  document.querySelector('.app')?.classList.add('resizing');
});
document.addEventListener('pointermove', e => {
  if (!resizing) return;
  U.pw = clampPw(window.innerWidth - e.clientX);
  document.querySelector('.app')?.style.setProperty('--pw', U.pw + 'px');
  autosize();
});
const endResize = () => {
  if (!resizing) return;
  resizing = false;
  document.querySelector('.app')?.classList.remove('resizing');
  try { localStorage.setItem('folo-panel-w', String(U.pw)); } catch { /* 隐私模式 */ }
};
document.addEventListener('pointerup', endResize);
document.addEventListener('pointercancel', endResize);
document.addEventListener('dblclick', e => {
  if (!e.target.closest?.('[data-resize]')) return;
  U.pw = 0; try { localStorage.removeItem('folo-panel-w'); } catch { /* 隐私模式 */ }
  render();
});

// ---------- events ----------
const A = {
  nav: v => { U.view = v; U.pop = null; U.drawer = false; if (v === 'practice') U.reviewing = false; render(true); if (v === 'learn' && U.lessonId) refresh(); },
  pop: v => { U.pop = U.pop === v ? null : v; render(); },
  help: () => { U.pop = null; U.modal = { type: 'help' }; render(); },
  closemodal: () => { U.modal = null; render(); },
  modalok: () => { const m = U.modal; U.modal = null; m?.run?.(); render(); },
  // 把导出的文件（folo export，或者页面上导出的）放进来
  importdata: () => {
    const f = document.createElement('input');
    f.type = 'file'; f.accept = '.json,application/json';
    f.onchange = async () => {
      const file = f.files?.[0]; if (!file) return;
      let text, topics;
      try { text = await file.text(); topics = JSON.parse(text).topics; } catch { /* 下面一起提示 */ }
      if (!Array.isArray(topics) || !topics.length) { toast('这个文件读不了', 'x'); return; }
      U.pop = null;
      U.modal = { type: 'confirm', title: '导入学习数据', text: `文件里有 ${topics.length} 个主题。已有的同名主题会先放进回收站，再换成文件里的。`, ok: '导入', run: () => importData(text) };
      render();
    };
    f.click();
  },
  closedrawer: () => { U.drawer = false; render(); },
  settheme: v => {
    U.theme = ['light', 'dark'].includes(v) ? v : 'auto';
    try { localStorage.setItem('ll-theme', U.theme); } catch { /* 隐私模式 */ }
    applyTheme(); render();
  },
  setlang: v => { if (v !== U.lang) A.lang(); },
  panel: () => { if (narrow()) U.drawer = !U.drawer; else U.panel = !U.panel; render(); },
  openpanel: () => openPanel(false),
  openchat: () => { if (U.view === 'practice' && inQuestion()) U.view = 'today'; openPanel(true); },
  askchange: v => { U.view = U.view === 'practice' ? 'today' : U.view; U.drafts['chat:assistant'] = trString(v); openPanel(true); },
  lang: () => {
    U.lang = U.lang === 'en' ? 'zh' : 'en';
    try { localStorage.setItem('folo-lang', U.lang); } catch { /* 隐私模式 */ }
    render(); act('setUiLanguage', { language: U.lang });
    // 界面语言和题目语言是两回事：切换界面后提醒一下当前主题的题目语言
    if (D.topic && (D.topic.language || 'zh') !== U.lang) toast(`界面语言已切换。「${D.topic.title}」的题目语言仍是 ${langLabel(D.topic.language || 'zh')}，可在主题设置里修改`, 'note');
  },
  topicsettings: () => { U.pop = null; U.ts = { title: D.topic.title, lang: D.topic.language || 'zh', explain: D.topic.explainLanguage || D.topic.language || 'zh' }; U.modal = { type: 'topicsettings' }; render(); },
  savetopic: async () => {
    const title = (U.ts.title || '').trim();
    if (!title) { toast('请填写主题名称', 'x'); return; }
    U.modal = null;
    if (title !== D.topic.title && !(await act('renameTopic', { title }))) return;
    act('updateTopic', { language: U.ts.lang, explainLanguage: U.ts.explain }).then(ok => ok && toast('主题设置已保存'));
  },
  topicdanger: v => { U.td = { typed: '', placement: false }; U.modal = { type: 'topicdanger', kind: v }; render(); if (v === 'delete') setTimeout(() => document.getElementById('tdName')?.focus(), 50); },
  topicdangerok: () => {
    const kind = U.modal?.kind; if (!kind) return;
    if (kind === 'delete' && U.td.typed.trim() !== D.topic.title) return;
    U.modal = null;
    U.setId = null; U.lessonId = null; U.learnQueue = null; U.showSetup = false; U.reviewing = false; U.idx = {}; U.planSel = null; U.kpOpen = null; U.view = 'today';
    const done = { progress: '进度已重置，旧数据在 .trash 里', all: '已重新开始，旧数据在 .trash 里', delete: '主题已删除，旧数据在 .trash 里' }[kind];
    (kind === 'delete' ? act('deleteTopic', {}) : act('resetTopic', { mode: kind, placement: !!U.td.placement })).then(ok => ok && toast(done, 'check'));
  },
  archivetopic: () => {
    U.modal = null; U.setId = null; U.lessonId = null; U.learnQueue = null; U.showSetup = false; U.reviewing = false; U.idx = {}; U.planSel = null; U.kpOpen = null; U.kpEdit = false; U.view = 'today';
    act('archiveTopic', {}).then(ok => ok && toast('主题已归档，可以在主题列表里恢复', 'archive'));
  },
  bgtoggle: () => { const on = !D.agent.background?.enabled; act('setBackground', { enabled: on }).then(ok => ok && toast(on ? '后台运行已开启' : '后台运行已关闭')); },
  bgagent: v => { U.bgModel = null; U.bgCustom = false; act('setBackground', { agent: v }); },
  bgretry: () => act('retryBackground'),
  showarch: () => { U.showArch = !U.showArch; render(); },
  unarchive: v => { U.pop = null; U.setId = null; U.lessonId = null; U.showSetup = false; U.reviewing = false; U.idx = {}; U.planSel = null; U.kpOpen = null; U.kpEdit = false; U.view = 'today'; act('archiveTopic', { id: v, archived: false }).then(ok => ok && toast('主题已恢复')); },
  delset: v => {
    const h = D.sets.find(x => x.id === v) || (D.set?.meta.id === v ? D.set.meta : null); if (!h) return;
    U.modal = { type: 'confirm', title: '删除这组练习', text: `「${h.title}」会从练习记录里移除，并放进学习文件夹的 .trash 里。掌握度、每日统计和错题本不变。`, ok: '删除', run: () => {
      if (U.setId === v || D.set?.meta.id === v) { U.setId = null; U.reviewing = false; if (U.view === 'practice') U.view = 'stats'; }
      act('deleteSet', { setId: v }).then(ok => ok && toast('这组练习已删除，旧数据在 .trash 里'));
    } };
    render();
  },
  statrange: v => { U.statRange = +v; render(); },
  kpjump: v => { U.view = 'kps'; U.kpEdit = false; U.kpOpen = v; U.anim = true; render(true); requestAnimationFrame(() => document.querySelector(`.kpline[data-v="${CSS.escape(v)}"]`)?.scrollIntoView({ block: 'center' })); },
  kpedit: () => { U.kpEdit = !U.kpEdit; U.kpOpen = null; render(); },
  sylrename: v => {
    const [kind, id] = v.split('|');
    const c = D.syllabus.chapters.find(c => c.id === id);
    U.se = kind === 'c' ? { op: 'renameChapter', chapterId: id, title: c?.title || '' } : { op: 'renamePoint', pointId: id, title: kpTitle(id) };
    U.modal = { type: 'syledit', kind: U.se.op }; render(); setTimeout(() => { const el = document.getElementById('seTitle'); el?.focus(); el?.select(); }, 50);
  },
  syladd: v => { U.se = { op: 'addPoint', chapterId: v, chapterTitle: D.syllabus.chapters.find(c => c.id === v)?.title || '', title: '' }; U.modal = { type: 'syledit', kind: 'addPoint' }; render(); setTimeout(() => document.getElementById('seTitle')?.focus(), 50); },
  syladdch: () => { U.se = { op: 'addChapter', title: '', pointTitle: '' }; U.modal = { type: 'syledit', kind: 'addChapter' }; render(); setTimeout(() => document.getElementById('seTitle')?.focus(), 50); },
  syleditok: () => {
    const e = U.se;
    if (!(e.title || '').trim() || (e.op === 'addChapter' && !(e.pointTitle || '').trim())) return toast('请填写名称', 'x');
    U.modal = null;
    act('editSyllabus', { op: e.op, chapterId: e.chapterId, pointId: e.pointId, title: e.title, pointTitle: e.pointTitle });
  },
  sylmove: v => { const [kind, id, d] = v.split('|'); act('editSyllabus', kind === 'c' ? { op: 'moveChapter', chapterId: id, dir: +d } : { op: 'movePoint', pointId: id, dir: +d }); },
  syldel: v => {
    const [kind, id] = v.split('|');
    const c = D.syllabus.chapters.find(c => c.id === id), n = kind === 'p' ? M(id).attempts : 0;
    const where = selfPaced() ? '路径' : '计划';
    U.modal = kind === 'c'
      ? { type: 'confirm', title: '删除这一章', text: `「${c.title}」和它的 ${num(c.points.length)} 个知识点会从知识点树和${where}里移除。已有的练习记录不受影响。`, ok: '删除', run: () => act('editSyllabus', { op: 'removeChapter', chapterId: id }) }
      : { type: 'confirm', title: '删除这个知识点', text: n ? `「${kpTitle(id)}」已经练过 ${n} 次。删除后它不再出现在${where}和练习里，已有的练习记录不受影响。` : `「${kpTitle(id)}」会从知识点树和${where}里移除。`, ok: '删除', run: () => act('editSyllabus', { op: 'removePoint', pointId: id }) };
    render();
  },
  newtopic: () => { U.pop = null; U.nt = { title: '', goal: '', lang: '', explain: '', placement: false }; U.modal = { type: 'newtopic' }; render(); setTimeout(() => document.getElementById('ntTitle')?.focus(), 50); },
  createtopic: async () => {
    const title = U.nt.title.trim();
    if (!title) { toast('先填写想学的主题', 'note'); document.getElementById('ntTitle')?.focus(); return; }
    U.modal = null; U.setId = null; U.showSetup = false; U.idx = {}; U.planSel = null; U.view = 'today';
    const fromSources = !!U.nt.fromSources && !!D.features?.sources;
    if (fromSources) U.view = 'sources';
    const ok = await act('createTopic', { title, goal: U.nt.goal.trim(), language: U.nt.lang || U.lang, explainLanguage: U.nt.explain || U.lang, placement: U.nt.placement, pace: U.nt.pace || 'self', fromSources });
    if (ok) { U.nt = { title: '', goal: '', lang: '', explain: '', placement: false }; openPanel(false); }
    else if (fromSources) U.view = 'today';
  },
  seltopic: v => { U.pop = null; if (v === D.workspace.current) return render(); U.setId = null; U.showSetup = false; U.reviewing = false; U.idx = {}; U.planSel = null; U.kpOpen = null; act('selectTopic', { id: v }); },
  confirmsyl: () => act('confirmSyllabus').then(ok => ok && toast('知识点树已确认')),
  confirmplan: () => act('confirmPlan').then(ok => ok && toast('计划已确认')),
  starttoday: () => startSet({ ...U.cfg, count: todayCount(), mode: 'mixed', scope: 'plan', picks: [] }),
  redo: () => startSet({ mode: 'wrong', feedback: U.cfg.feedback }).then(ok => ok && toast('已载入错题原题，无需等待', 'bolt')),
  resume: () => { U.showSetup = false; U.reviewing = false; U.setId = D.activeSetId; U.view = 'practice'; refresh(); },
  newset: () => { U.showSetup = true; U.reviewing = false; U.view = 'practice'; render(true); },
  discard: () => { const s = cset(); act('finishSet', { setId: s.meta.id }).then(() => A.newset()); },
  openset: v => { U.showSetup = false; U.reviewing = false; U.setId = v; U.view = 'practice'; U.anim = true; refresh(); },
  cfg: (v, el) => { const k = el.dataset.k; U.cfg[k] = k === 'count' ? +v : v; if (k === 'feedback') savePrefs(); render(); },
  timerstart: v => { const m = Math.round(v === 'custom' ? +document.getElementById('timerInput')?.value : +v); if (!(m >= 1 && m <= 600)) return toast('请输入 1–600 之间的分钟数', 'x'); U.pop = null; U.warned = null; act('setTimer', { setId: cset().meta.id, minutes: m }).then(ok => ok && toast('开始计时', 'clock')); },
  timerreset: () => { U.warned = null; act('setTimer', { setId: cset().meta.id, minutes: 0 }).then(ok => ok && toast('计时已重置', 'clock')); },
  type: v => { const t = U.cfg.types; if (t.includes(v)) { if (t.length > 1) U.cfg.types = t.filter(x => x !== v); } else U.cfg.types = [...t, v]; render(); },
  pickkp: v => { const p = U.cfg.picks; U.cfg.picks = p.includes(v) ? p.filter(x => x !== v) : [...p, v]; render(); },
  generate: () => { if (!D.activeSetId) startSet(U.cfg); },
  ntmode: v => { U.nt.placement = v === 'quiz'; U.nt.fromSources = v === 'sources'; render(); },
  ntpace: v => { U.nt.pace = v; render(); },
  startplacement: () => startSet({ mode: 'placement', count: 10 }),
  skipplacement: () => act('skipPlacement'),
  idk: async () => {
    const s = cset(), q = cq(); if (!s || !q || U.busy || ansOf(q.id)) return;
    freeze(q); U.busy = true; U.anim = true;
    await act('answer', { setId: s.meta.id, qid: q.id, skip: true, timeSpentSec: Math.round(U.spent[rkey(q)] || 0) });
    U.busy = false;
    const ns = cset(); if (!ns) return;
    const nx = ns.questions.findIndex((qq, i) => i > cidx() && !ns.answers[qq.id]);
    if (nx >= 0) setTimeout(() => go(nx), 160);
  },
  pacedlg: () => { U.pop = null; U.pd = { kind: 'daily', dailyCount: 20, days: 14 }; U.modal = { type: 'pace' }; render(); },
  paceok: () => {
    const toSelf = !selfPaced(); U.modal = null; U.planSel = null; U.pathSel = null;
    act('setPace', toSelf ? { pace: 'self' } : { pace: 'scheduled', ...(U.pd.kind === 'deadline' ? { days: U.pd.days } : { dailyCount: U.pd.dailyCount }) }).then(ok => ok && toast(toSelf ? '已改成自定进度' : '已改成按日程', 'check'));
  },
  persession: v => act('setPerSession', { n: +v }),
  pathsel: v => { U.pathSel = +v; render(); },
  practicestep: v => {
    const st = (D.plan?.steps || []).find(x => x.step === +v), picks = dayPicks(st);
    if (!picks.length) return;
    if (D.activeSetId) { toast('先完成进行中的练习', 'note'); A.resume(); return; }
    startSet({ ...U.cfg, count: dayCount(st), mode: 'mixed', scope: 'pick', picks });
  },
  practiceday: v => {
    const p = (D.plan?.schedule || [])[+v - 1], picks = dayPicks(p);
    if (!picks.length) return;
    if (D.activeSetId) { toast('先完成进行中的练习', 'note'); A.resume(); return; }
    startSet({ ...U.cfg, count: dayCount(p), mode: 'mixed', scope: 'pick', picks });
  },
  openlesson: v => { U.view = 'learn'; U.lessonId = v; U.pop = null; U.drawer = false; if (!U.learnQueue?.includes(v)) U.learnQueue = null; act('requestLesson', { kpId: v }).then(() => { render(true); document.querySelector('.main')?.scrollTo(0, 0); }); },
  lessonlist: () => { U.lessonId = null; U.learnQueue = null; render(true); },
  learnfirst: () => { const q = learnTodo(); if (!q.length) return; U.learnQueue = q; A.openlesson(q[0]); },
  lessonask: v => act('requestLesson', { kpId: U.lessonId, ask: trString(v) }).then(ok => ok && toast('已告诉 AI 老师，重写好后会自动更新', 'spark')),
  // 发给 AI 老师的是一句固定的话：出错信息是小组件自己报的（不可信），只显示在页面上，不写进给 AI 老师的指令
  widgetredo: () => { const kp = U.lessonId; if (U.werr) delete U.werr[kp]; act('requestLesson', { kpId: kp, ask: 'The interactive widget in this lesson failed to run in the browser. Fix it, or replace it with a simpler widget or a diagram.' }).then(ok => ok && toast('已告诉 AI 老师，重写好后会自动更新', 'spark')); },
  videogen: () => act('requestVideo', { kpId: U.lessonId }),
  videocancel: () => act('cancelVideo', { kpId: U.lessonId }),
  videodismiss: () => act('dismissVideoError', { kpId: U.lessonId }),
  videohintoff: () => { try { localStorage.setItem('folo.videoHint', 'off'); } catch { /* 存不了就只在这次关掉 */ } render(); },
  vseek: (v, el) => { const p = el.closest('.lvideo')?.querySelector('video'); if (!p) return; p.currentTime = (+v || 0) + 0.06; p.play?.().catch?.(() => {}); },   // 稍微过一点章节起点：正好落在两条字幕的交界上时，两条会一起显示
  lstep: v => { (U.lstep ||= {})[U.lessonId] = +v; render(); },
  lshow: () => { (U.lshow ||= {})[U.lessonId] = true; render(); },
  lcheck: v => { const [i, j] = v.split(':').map(Number); ((U.lcheck ||= {})[U.lessonId] ||= {})[i] = j; render(); },
  practicelesson: v => { if (D.activeSetId) { toast('先完成进行中的练习', 'note'); A.resume(); return; } startSet({ ...U.cfg, count: 5, mode: 'mixed', scope: 'pick', picks: [v] }); },
  practicekp: v => {
    U.cfg = { ...U.cfg, scope: 'pick', picks: [v], mode: U.cfg.mode === 'wrong' ? 'mixed' : U.cfg.mode };
    U.view = 'practice';
    if (D.activeSetId) { toast('先完成进行中的练习，再针对这个知识点出题', 'note'); A.resume(); return; }
    U.showSetup = true; render(true);
  },
  go: v => go(+v),
  pick: v => pick(v),
  submit: () => submit(),
  next: () => next(),
  finish: () => finish(true),
  backsum: () => { U.reviewing = false; render(true); },
  review: v => { U.reviewing = true; U.idx[cset().meta.id] = +v; U.qt0 = Date.now(); render(true); },
  weakset: () => {
    const s = cset(), ids = [...new Set(s.questions.filter(q => s.answers[q.id]).flatMap(q => q.kpIds))];
    const weak = ids.filter(id => M(id).m < .6);
    startSet({ ...U.cfg, mode: 'mixed', scope: 'pick', picks: weak.length ? weak : ids, count: 10 });
  },
  wfilter: v => { U.wrongFilter = v; render(); },
  srcadd: async () => {
    const p = (U.srcPath || '').trim();
    if (!p) { toast('先填写文件或文件夹的路径', 'note'); document.getElementById('srcPath')?.focus(); return; }
    if (await act('addSource', { path: p })) { U.srcPath = ''; render(); toast('已添加，正在读取'); }
  },
  srcpick: async v => {
    const r = await act('pickSourcePath', { folder: v === 'folder' });
    if (r?.path && await act('addSource', { path: r.path })) toast('已添加，正在读取');
  },
  srcupload: () => {
    const f = document.createElement('input');
    f.type = 'file'; f.multiple = true; f.accept = '.pdf,.md,.markdown,.txt,.rst,.tex,.adoc,.org,application/pdf,text/plain,text/markdown';
    f.onchange = () => uploadSources([...f.files]);
    f.click();
  },
  srctrust: v => { const [id, trust] = String(v).split(':'); act('updateSource', { id, trust }); },
  srcconfirm: v => act('confirmSource', { id: v }).then(ok => ok && toast('已添加，正在读取')),
  srcreindex: v => act('reindexSource', { id: v }).then(ok => ok && toast('正在重新读取')),
  srcrelink: v => { U.srcRelinkId = v; U.srcRelink = ''; U.modal = { type: 'srcrelink' }; render(); setTimeout(() => document.getElementById('srcRelink')?.focus(), 50); },
  srcrelinkpick: async () => { const x = (D.sources || []).find(s => s.id === U.srcRelinkId); const r = await act('pickSourcePath', { folder: x?.kind === 'folder' }); if (r?.path) { U.srcRelink = r.path; render(); } },
  srcrelinkok: async () => {
    const to = (U.srcRelink || '').trim();
    if (!to) return toast('先填写新的路径', 'note');
    if (await act('reindexSource', { id: U.srcRelinkId, to })) { U.modal = null; render(); toast('正在重新读取'); }
  },
  srcremove: v => {
    const x = (D.sources || []).find(s => s.id === v); if (!x) return;
    if (x.status === 'proposed') { act('removeSource', { id: v }); return; }
    U.modal = { type: 'confirm', title: '移除这份资料', text: `「${x.title}」会从资料里移除${x.uploaded ? '，上传的文件也会删掉' : '（原文件不动）'}。题目和讲义里已经保存的引文不受影响，但不能再看原文。`, ok: '移除', run: () => act('removeSource', { id: v }) };
    render();
  },
  srcstart: () => act('startFromSources').then(ok => { if (ok) { U.view = 'today'; openPanel(true); render(); } }),
  srcplan: () => act('planFromSources').then(ok => { if (ok) { toast('已请 AI 老师根据资料补充知识点', 'spark'); openPanel(true); } }),
  viewsrc: async v => {
    const m = /^q:([^/]+)\/(.+)$/.exec(v || ''), l = /^l:(.+):(\d+)$/.exec(v || '');
    U.modal = { type: 'source', res: null }; render();
    const r = await act('viewSource', m ? { setId: m[1], qid: m[2] } : l ? { kpId: l[1], i: +l[2] } : {});
    if (U.modal?.type === 'source') { if (r) U.modal.res = r; else U.modal = null; render(); }
  },
  kpopen: v => { U.anim = true; U.kpOpen = U.kpOpen === v ? null : v; render(); },
  plansel: v => { U.planSel = +v; render(); },
  sugg: v => send(trString(v)),
  voice: () => voiceToggle(),
  send: () => send(U.drafts['chat:' + ctxKey()]),
  personal: () => { const s = cset(), q = cq(); U.anim = true; act('explain', { setId: s.meta.id, qid: q.id }).then(scrollPanel); },
  flag: () => { U.anim = true; U.flagOpen = U.flagOpen === cq().id ? null : cq().id; render(); scrollPanel(); },
  flagwhy: v => { const s = cset(), q = cq(); U.flagOpen = null; U.anim = true; act('dispute', { setId: s.meta.id, qid: q.id, reason: v }).then(ok => { if (ok) { toast(`已反馈：${v}`, 'flag'); scrollPanel(); } }); },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (el && el.dataset.a === 'closemodal' && el.classList.contains('modal-bg') && e.target.closest('[data-stop]')) return;
  if (!el) { if (U.pop && !e.target.closest('.popover')) { U.pop = null; render(); } return; }
  if (el.disabled) return;
  if (U.pop && !el.closest('.popover') && el.dataset.a !== 'pop') U.pop = null;
  A[el.dataset.a]?.(el.dataset.v, el, e);
});
document.addEventListener('compositionstart', () => { composing = true; });
document.addEventListener('compositionend', e => {
  composing = false; syncInput(e.target);
  if (pendingRender) { pendingRender = false; render(); }
});
function syncInput(t) {
  if (t.id === 'chatInput') { U.drafts['chat:' + ctxKey()] = t.value; autosize(); const b = document.querySelector('.send'); if (b) b.disabled = !t.value.trim(); }
  else if (t.id === 'shortInput' && cq()) U.drafts['short:' + rkey(cq())] = t.value;
  else if (t.id === 'ntTitle') U.nt.title = t.value;
  else if (t.id === 'srcPath') U.srcPath = t.value;
  else if (t.id === 'srcRelink') U.srcRelink = t.value;
  else if (t.id === 'tsTitle') U.ts.title = t.value;
  else if (t.id === 'seTitle') U.se.title = t.value;
  else if (t.id === 'sePoint') U.se.pointTitle = t.value;
  else if (t.id === 'tdName') { U.td.typed = t.value; const b = document.getElementById('tdOk'); if (b) b.disabled = t.value.trim() !== D.topic.title; }
  else if (t.id === 'ntGoal') U.nt.goal = t.value;
  else if (t.id === 'countInput') {
    const v = Math.max(1, Math.min(50, Math.round(+t.value)));
    if (v > 0) { U.cfg.count = v; const s = document.getElementById('goSum'); if (s) s.textContent = `将生成 ${v} 道题`; document.querySelectorAll('.seg button[data-k="count"]').forEach(b => b.classList.remove('on')); }
  }
}
/** 模型选单：选「自定义…」只是把输入框露出来，其余的马上保存。 */
function pickBgModel(v) {
  U.bgModel = null;
  if (v === '__custom') { U.bgCustom = true; render(); document.getElementById('bgModel')?.focus(); return; }
  U.bgCustom = false;
  if (v === (D.agent.background?.model || '')) return render();
  act('setBackground', { agent: D.agent.background.agent, model: v }).then(ok => ok && toast(v ? '模型已更换' : '已改回默认模型'));
}
/** 自定义的模型名：改完（回车或点到别处）才保存；服务不认的名字会提示，输入框恢复原样。 */
function saveBgModel(v) {
  U.bgModel = null;
  if (v.trim() === (D.agent.background?.model || '')) return render();
  act('setBackground', { agent: D.agent.background.agent, model: v.trim() }).then(ok => ok && toast(v.trim() ? '模型已更换' : '已改回默认模型'));
}
document.addEventListener('input', e => { if (e.target.id === 'bgModel') U.bgModel = e.target.value; else syncInput(e.target); });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'bgModel') saveBgModel(t.value);
  else if (t.id === 'bgPick') pickBgModel(t.value);
  else if (t.id === 'countInput') render();
  else if (t.id === 'ntLang') U.nt.lang = t.value;
  else if (t.id === 'tdPlacement') U.td.placement = t.checked;
  else if (t.id === 'pdDaily' || t.id === 'pdDeadline') U.pd.kind = t.id === 'pdDaily' ? 'daily' : 'deadline';
  else if (t.id === 'pdCount') { U.pd.dailyCount = +t.value || 20; U.pd.kind = 'daily'; }
  else if (t.id === 'pdDays') { U.pd.days = +t.value || 14; U.pd.kind = 'deadline'; }
  else if (t.id === 'ntExplain') U.nt.explain = t.value;
  else if (t.id === 'tsLang') U.ts.lang = t.value;
  else if (t.id === 'tsExplain') U.ts.explain = t.value;
});
document.addEventListener('keydown', e => {
  const t = e.target, typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA';
  const ime = e.isComposing || e.keyCode === 229;
  if (e.key === 'Escape' && V.state === 'recording') { voiceCancel(); return; }
  if (e.key === 'Escape') { if (U.modal || U.pop || U.flagOpen || U.drawer) { U.modal = null; U.pop = null; U.flagOpen = null; U.drawer = false; render(); } else if (typing) t.blur(); return; }
  if (typing) {
    if (ime) return;
    if (t.id === 'chatInput' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); A.send(); }
    else if (t.id === 'shortInput' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
    else if (t.id === 'bgModel' && e.key === 'Enter') { e.preventDefault(); t.blur(); }
    else if (t.id === 'countInput' && e.key === 'Enter') { t.blur(); render(); }
    else if (t.id === 'timerInput' && e.key === 'Enter') { e.preventDefault(); A.timerstart('custom'); }
    else if (t.id === 'ntTitle' && e.key === 'Enter') { e.preventDefault(); A.createtopic(); }
    else if (t.id === 'srcPath' && e.key === 'Enter') { e.preventDefault(); A.srcadd(); }
    else if (t.id === 'srcRelink' && e.key === 'Enter') { e.preventDefault(); A.srcrelinkok(); }
    else if ((t.id === 'seTitle' || t.id === 'sePoint') && e.key === 'Enter') { e.preventDefault(); if (t.id === 'seTitle' && U.se.op === 'addChapter' && !(U.se.pointTitle || '').trim()) document.getElementById('sePoint')?.focus(); else A.syleditok(); }
    else if (t.id === 'ntGoal' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); A.createtopic(); }
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey || !D || !D.topic) return;
  if (U.modal) { if (e.key === 'Enter' && U.modal.type === 'confirm') { e.preventDefault(); A.modalok(); } return; }
  if (e.key === '?') { A.help(); return; }
  if (e.key === '/') { e.preventDefault(); openPanel(true); return; }
  if (e.key === 'n' || e.key === 'N') { if (D.activeSetId) A.resume(); else A.newset(); return; }
  if (U.view !== 'practice') return;
  const s = cset();
  if (!s) { if (e.key === 'Enter') { e.preventDefault(); A.generate(); } return; }
  if (s.meta.status === 'failed' || (finished(s) && !U.reviewing)) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); go(cidx() + 1); return; }
  if (e.key === 'ArrowLeft') { e.preventDefault(); go(cidx() - 1); return; }
  const q = cq(); if (!q) return;
  if (e.key === 'Enter') { e.preventDefault(); submit(); return; }
  if (q.type !== 'short') {
    const k = e.key.toUpperCase();
    let i = 'ABCDEFGH'.indexOf(k); if (i < 0 || k.length !== 1) i = '12345678'.indexOf(k);
    if (i >= 0 && i < q.options.length) pick(q.options[i].key);
  }
});
// 图表的悬停提示：一个浮在最上层的小标签，跟着鼠标走
const tipEl = document.createElement('div'); tipEl.className = 'hovertip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl);
document.addEventListener('mousemove', e => {
  const el = e.target.closest?.('[data-tip]');
  if (!el) { tipEl.style.display = 'none'; return; }
  const text = trString(el.dataset.tip);
  if (tipEl.textContent !== text) tipEl.textContent = text;
  tipEl.style.display = 'block';
  const r = tipEl.getBoundingClientRect();
  tipEl.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, e.clientX - r.width / 2)) + 'px';
  tipEl.style.top = (e.clientY - r.height - 14 < 8 ? e.clientY + 18 : e.clientY - r.height - 14) + 'px';
});
document.addEventListener('scroll', () => { tipEl.style.display = 'none'; }, true);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());
let wasNarrow = narrow();
addEventListener('resize', () => { if (narrow() !== wasNarrow) { wasNarrow = narrow(); U.drawer = false; render(); } else if (U.pw) render(); else requestAnimationFrame(autosize); });
setInterval(() => {
  const s = cset(); if (!s || finished(s) || U.view !== 'practice' || s.meta.status === 'failed') return;
  const tl = timerOn(s), el = document.querySelector('#settimer span'), elapsed = tl ? timerElapsed(s) : setClock(s);
  if (el) el.textContent = trString(tl ? '剩余 ' + mm(s.meta.limitSec - elapsed) : mm(elapsed));
  if (tl) {
    const st = timeState(s, elapsed), chip = document.getElementById('settimer'), bar = document.getElementById('timebar'), pace = document.getElementById('pace');
    if (chip) chip.className = 'chip countdown ' + st;
    if (bar) { bar.className = 'timebar ' + st; bar.firstElementChild.style.width = Math.max(0, 100 - elapsed / s.meta.limitSec * 100) + '%'; }
    if (pace) pace.textContent = trString(paceText(s, elapsed));
    const left = s.meta.limitSec - elapsed;
    if (left <= 60 && left > 0 && s.meta.limitSec > 90 && U.warned !== s.meta.id) { U.warned = s.meta.id; toast('还剩 1 分钟', 'clock'); }
    if (left <= 0 && s.questions.length && !U.busy) { toast('时间到，已自动交卷', 'clock'); U.anim = true; act('finishSet', { setId: s.meta.id, timedOut: true }); return; }
  }
  const q = cq(), qt = document.getElementById('qtimer');
  if (q && qt && !ansOf(q.id)) qt.textContent = mm((U.spent[rkey(q)] || 0) + (Date.now() - U.qt0) / 1000);
}, 1000);

applyTheme();
refresh().then(connect);
