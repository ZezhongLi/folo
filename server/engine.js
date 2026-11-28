// 确定性逻辑：题目校验、判分、掌握度、间隔复习、出题配比、计划排期。
// 这里的函数都是纯函数，不读写文件，方便测试。
import { addDays, slugify } from './util.js';

export const TYPES = ['single', 'multiple', 'truefalse', 'short'];
export const LEITNER_DAYS = [0, 1, 2, 4, 7, 15]; // 第 n 盒 → 多少天后复习
export const PASS = 0.66;       // 得分达到这个比例算"答对"
export const MASTERED = 0.8;
export const WEAK = 0.6;

const KEYS = 'ABCDEFGH';
const str = v => (typeof v === 'string' ? v.trim() : '');

/**
 * 校验并规范化 Agent 提交的一道题。
 * @returns {{q?: object, errors: string[]}}
 */
export function normalizeQuestion(raw, { validKpIds, language = 'zh' } = {}) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return { errors: ['question must be an object'] };
  const type = raw.type;
  if (!TYPES.includes(type)) errors.push(`type must be one of ${TYPES.join('|')}`);
  let stem = str(raw.stem);
  let code = str(raw.code) ? String(raw.code) : '';
  // Agent 有时不按约定，把代码用 ``` 围栏写进题干或 code 字段：围栏去掉，题干里唯一的一段代码挪到 code。
  const FENCE = /```[\w+-]*[ \t]*\n([\s\S]*?)\n?```/g;
  const whole = code.trim().match(/^```[\w+-]*[ \t]*\n([\s\S]*?)\n?```$/);
  if (whole) code = whole[1];
  const fences = [...stem.matchAll(FENCE)];
  if (!code.trim() && fences.length === 1) {
    const rest = stem.replace(FENCE, '\n\n').replace(/\n{3,}/g, '\n\n').trim();
    if (rest) { code = fences[0][1]; stem = rest; }
  }
  if (!stem) errors.push('stem is required');
  const q = { id: raw.id, type, stem };
  if (code.trim()) q.code = code.replace(/\s+$/, '');

  if (type === 'single' || type === 'multiple') {
    const opts = Array.isArray(raw.options) ? raw.options : [];
    if (opts.length < 2 || opts.length > KEYS.length) errors.push('options must have 2-8 items');
    q.options = opts.map((o, i) => ({ key: KEYS[i], text: typeof o === 'string' ? o : String(o?.text ?? '') }));
    if (q.options.some(o => !o.text.trim())) errors.push('every option needs non-empty text');
    // 允许 Agent 用自己的 key（如 A/B/C），按顺序映射
    const keyMap = {};
    opts.forEach((o, i) => { if (o && typeof o === 'object' && o.key) keyMap[String(o.key).toUpperCase()] = KEYS[i]; });
    let ans = raw.answer;
    if (typeof ans === 'string') ans = ans.split(/[,\s、]+/).filter(Boolean);
    if (!Array.isArray(ans)) ans = [];
    ans = [...new Set(ans.map(a => { const k = String(a).toUpperCase(); return keyMap[k] || k; }))].sort();
    const valid = q.options.map(o => o.key);
    if (!ans.length || ans.some(a => !valid.includes(a))) errors.push(`answer must be option key(s) among ${valid.join(',')}`);
    if (type === 'single' && ans.length !== 1) errors.push('single choice needs exactly one answer');
    q.answer = ans;
  } else if (type === 'truefalse') {
    const en = language.startsWith('en');
    q.options = [{ key: 'A', text: en ? 'True' : '正确' }, { key: 'B', text: en ? 'False' : '错误' }];
    let a = raw.answer;
    if (Array.isArray(a)) a = a[0];
    if (typeof a === 'string') a = /^(true|a|t|正确|对)$/i.test(a.trim()) ? true : /^(false|b|f|错误|错)$/i.test(a.trim()) ? false : null;
    if (typeof a !== 'boolean') errors.push('truefalse answer must be true or false');
    q.answer = [a ? 'A' : 'B'];
  } else if (type === 'short') {
    const src = raw.answer && typeof raw.answer === 'object' && !Array.isArray(raw.answer) ? raw.answer : raw;
    q.reference = str(src.reference);
    q.rubric = (Array.isArray(src.rubric) ? src.rubric : []).map(r => str(r)).filter(Boolean);
    if (!q.reference) errors.push('short answer needs reference');
    if (!q.rubric.length) errors.push('short answer needs rubric (array of key points)');
  }

  const kp = Array.isArray(raw.kpIds) ? raw.kpIds.map(String) : [];
  if (!kp.length) errors.push('kpIds is required');
  else if (validKpIds) {
    const bad = kp.filter(k => !validKpIds.has(k));
    if (bad.length) errors.push(`unknown kpIds: ${bad.join(', ')} (use ids from the syllabus)`);
  }
  q.kpIds = kp;
  const d = Math.round(Number(raw.difficulty));
  q.difficulty = d >= 1 && d <= 5 ? d : 3;

  let ex = raw.explanation;
  if (typeof ex === 'string') ex = { summary: ex };
  ex = ex && typeof ex === 'object' ? ex : {};
  const explanation = { summary: str(ex.summary) };
  if (!explanation.summary) errors.push('explanation.summary is required');
  if (ex.options && typeof ex.options === 'object' && q.options) {
    explanation.options = {};
    const src = Array.isArray(ex.options) ? Object.fromEntries(ex.options.map((t, i) => [KEYS[i], t])) : ex.options;
    for (const o of q.options) {
      const t = src[o.key] ?? src[o.key.toLowerCase()];
      if (str(t)) explanation.options[o.key] = str(t);
    }
  }
  if (str(ex.example)) explanation.example = String(ex.example).trim();
  if (str(ex.tip)) explanation.tip = str(ex.tip);
  q.explanation = explanation;
  if (str(raw.hint)) q.hint = str(raw.hint);
  q.verified = !!raw.verified;
  q.source = null;   // 出处由 App 核对引文之后填（见 app.js 的 cite）
  return errors.length ? { errors } : { q, errors };
}

/** 客观题判分。多选题全对才得分。 */
export function gradeObjective(q, response) {
  const r = [...new Set((Array.isArray(response) ? response : [response]).filter(x => x != null && x !== '').map(x => String(x).toUpperCase()))].sort();
  const correct = r.length === q.answer.length && r.every((k, i) => k === q.answer[i]);
  return { response: r, correct, score: correct ? 1 : 0 };
}

/** 一次作答之后更新某个知识点的掌握度和复习盒。 */
export function updateMastery(entry, score, today) {
  const e = { m: 0, box: 0, nextReview: null, attempts: 0, correct: 0, lastSeen: null, ...(entry || {}) };
  // 第一次作答直接给一个起点，之后用指数滑动平均
  e.m = e.attempts === 0 ? score * 0.5 : e.m + 0.3 * (score - e.m);
  e.m = Math.round(Math.min(1, Math.max(0, e.m)) * 1000) / 1000;
  e.attempts += 1;
  if (score >= PASS) { e.correct += 1; e.box = Math.min(5, (e.box || 0) + 1); }
  else e.box = 1;
  e.nextReview = addDays(today, LEITNER_DAYS[e.box]);
  e.lastSeen = today;
  return e;
}

export function kpStatus(entry) {
  if (!entry || !entry.attempts) return 'new';
  return entry.m >= MASTERED ? 'mastered' : entry.m >= WEAK ? 'learning' : 'weak';
}

export function flattenPoints(syllabus) {
  return (syllabus?.chapters || []).flatMap(c => (c.points || []).map(p => ({ ...p, chapterId: c.id, chapterTitle: c.title })));
}

/** 把知识点分成几个池子：今天要学的新知识点 / 到期复习 / 薄弱 / 已学 */
export function pools({ syllabus, mastery = {}, plan, today }) {
  const all = flattenPoints(syllabus);
  const attempted = all.filter(p => mastery[p.id]?.attempts > 0);
  const fresh = all.filter(p => !(mastery[p.id]?.attempts > 0));
  if (plan?.mode === 'self') {
    // 自定进度：没有日期。"接下来要学的"= 路径上最靠前的、还没学过的 N 个知识点。
    const order = [...new Set([...(plan.steps || []).flatMap(s => s.newPoints || []), ...all.map(p => p.id)])];
    const isFresh = new Set(fresh.map(p => p.id));
    const newIds = order.filter(id => isFresh.has(id)).slice(0, Math.max(1, Math.min(3, plan.perSession || 2)));
    const due = attempted.filter(p => mastery[p.id].nextReview && mastery[p.id].nextReview <= today)
      .sort((a, b) => mastery[a.id].nextReview.localeCompare(mastery[b.id].nextReview)).map(p => p.id);
    const weak = attempted.filter(p => mastery[p.id].m < WEAK && !due.includes(p.id)).sort((a, b) => mastery[a.id].m - mastery[b.id].m).map(p => p.id);
    const learned = attempted.sort((a, b) => (mastery[a.id].lastSeen || '').localeCompare(mastery[b.id].lastSeen || '')).map(p => p.id);
    return { new: newIds, review: due, weak, learned, all: all.map(p => p.id) };
  }
  const todayPlan = plan?.schedule?.find(s => s.date === today);
  let planned = (todayPlan?.newPoints || []).filter(id => fresh.some(p => p.id === id));
  // 计划里更早的天还没学的也算进来（落后进度时先补上）
  if (plan?.schedule) {
    const overdue = plan.schedule.filter(s => s.date < today).flatMap(s => s.newPoints || []).filter(id => fresh.some(p => p.id === id));
    planned = [...new Set([...overdue, ...planned])];
  }
  // 计划当天的新知识点太少时（比如只有 1 个），顺延补到 3 个，避免一组题全考同一个点
  const newIds = [...new Set([...planned, ...fresh.map(p => p.id)])].slice(0, Math.max(planned.length, 3));
  const due = attempted.filter(p => mastery[p.id].nextReview && mastery[p.id].nextReview <= today)
    .sort((a, b) => mastery[a.id].nextReview.localeCompare(mastery[b.id].nextReview)).map(p => p.id);
  const weak = attempted.filter(p => mastery[p.id].m < WEAK && !due.includes(p.id))
    .sort((a, b) => mastery[a.id].m - mastery[b.id].m).map(p => p.id);
  const learned = attempted.sort((a, b) => (mastery[a.id].lastSeen || '').localeCompare(mastery[b.id].lastSeen || '')).map(p => p.id);
  return { new: newIds, review: due, weak, learned, all: all.map(p => p.id) };
}

const LABELS = { new: '新知识点', review: '到期复习', weak: '薄弱点', learned: '已学知识点', pick: '自选知识点', any: '全部知识点' };

/** 出题配比：决定这一组题里各类知识点各出几道。 */
export function allocation({ mode = 'mixed', count, scope = 'plan', picks = [] }, ctx) {
  const P = pools(ctx);
  const group = (kind, n, ids) => ({ kind, label: LABELS[kind], count: n, pointIds: ids.slice(0, Math.max(n, 3)) });
  if (scope === 'pick' && picks.length) {
    const ids = picks.filter(id => P.all.includes(id));
    if (ids.length) return [group('pick', count, ids)];
  }
  if (scope === 'learned') P.new = [];
  let want;
  if (mode === 'new') want = { new: count, review: 0, weak: 0 };
  else if (mode === 'review') want = { new: 0, review: count, weak: 0 };
  else { const a = Math.round(count * 0.5), b = Math.round(count * 0.3); want = { new: a, review: b, weak: count - a - b }; }
  if (mode === 'review' && !P.review.length) P.review = P.learned;
  let spill = 0;
  for (const k of ['new', 'review', 'weak']) if (want[k] && !P[k].length) { spill += want[k]; want[k] = 0; }
  if (spill) {
    const k = ['new', 'review', 'weak'].find(k => P[k].length && (mode !== 'review' || k !== 'new'))
      || ['new', 'review', 'weak'].find(k => P[k].length);
    if (k) want[k] += spill;
    else {
      const ids = P.learned.length && scope === 'learned' ? P.learned : P.all;
      return ids.length ? [group(scope === 'learned' ? 'learned' : 'any', count, ids)] : [];
    }
  }
  return ['new', 'review', 'weak'].filter(k => want[k] > 0).map(k => group(k, want[k], P[k]));
}

/** 摸底测试考哪些知识点：按知识点树的顺序均匀抽样，覆盖从头到尾。 */
export function placementPoints(syllabus, count) {
  const all = flattenPoints(syllabus).map(p => p.id);
  if (all.length <= count) return all;
  return Array.from({ length: count }, (_, i) => all[Math.min(all.length - 1, Math.round(i * (all.length - 1) / (count - 1)))]);
}

/** 按知识点顺序自动排出每天的安排。 */
/** 自定进度的路径：知识点按知识点树的顺序分成若干"站"，每站 size 个，不跨主题分组。 */
export function buildSteps(syllabus, { size = 2 } = {}) {
  const steps = [];
  for (const c of syllabus?.chapters || []) {
    const ids = (c.points || []).map(p => p.id);
    for (let i = 0; i < ids.length; i += size) steps.push({ step: steps.length + 1, newPoints: ids.slice(i, i + size) });
  }
  return steps;
}

export function buildSchedule(syllabus, { mode = 'deadline', days, dailyCount = 20, startDate, mastery = {} }) {
  const fresh = flattenPoints(syllabus).filter(p => !(mastery[p.id]?.attempts > 0)).map(p => p.id);
  if (mode === 'daily' || !days) {
    const perDay = Math.max(1, Math.floor(dailyCount / 7)); // 一个新知识点大约需要 7 道题
    days = Math.max(1, Math.ceil(fresh.length / perDay));
  }
  days = Math.max(1, Math.min(365, Math.round(days)));
  const schedule = Array.from({ length: days }, (_, i) => ({ day: i + 1, date: addDays(startDate, i), newPoints: [], count: dailyCount }));
  fresh.forEach((id, i) => schedule[Math.min(days - 1, Math.floor(i * days / fresh.length))].newPoints.push(id));
  return schedule;
}

/** 规范化 Agent 提交的知识点树，自动补 id 并保证唯一。 */
/**
 * 知识点挂的资料位置：[{ sid, file?, pages?:[a,b], lines?:[a,b], note? }]，最多 6 条。
 * check(ref) 返回错误文字或 null（资料是否存在、页码有没有文字由调用方判断）。
 */
export function normalizeRefs(refs, check, where) {
  if (refs === undefined || refs === null) return undefined;
  if (!Array.isArray(refs)) throw new Error(`${where}: refs must be a list`);
  if (refs.length > 6) throw new Error(`${where}: at most 6 refs per point`);
  const range = v => (Array.isArray(v) && v.length === 2 && v.every(n => Number.isInteger(n) && n > 0) && v[0] <= v[1] ? [v[0], v[1]] : undefined);
  return refs.map((r, i) => {
    const sid = String(r?.sourceId ?? r?.sid ?? '');
    if (!/^[\w.-]{1,40}$/.test(sid)) throw new Error(`${where}: refs[${i}] needs sourceId`);
    const out = { sid };
    if (typeof r.file === 'string' && r.file.trim()) out.file = r.file.trim().slice(0, 300);
    if (r.pages !== undefined) { const p = range(r.pages); if (!p) throw new Error(`${where}: refs[${i}].pages must be [first, last]`); out.pages = p; }
    if (r.lines !== undefined) { const l = range(r.lines); if (!l) throw new Error(`${where}: refs[${i}].lines must be [first, last]`); out.lines = l; }
    if (str(r.note)) out.note = str(r.note).slice(0, 200);
    const bad = check ? check(out) : null;
    if (bad) throw new Error(`${where}: refs[${i}]: ${bad}`);
    return out;
  });
}

export function normalizeSyllabus(chapters, { checkRef } = {}) {
  if (!Array.isArray(chapters) || !chapters.length) throw new Error('chapters must be a non-empty array');
  const used = new Set();
  const uniq = id => { let x = id, n = 2; while (used.has(x)) x = `${id}-${n++}`; used.add(x); return x; };
  return chapters.map((c, ci) => {
    if (!str(c?.title)) throw new Error(`chapter ${ci + 1} needs a title`);
    const cid = uniq(slugify(c.id || c.title) || `c${ci + 1}`);
    const pts = Array.isArray(c.points) ? c.points : [];
    if (!pts.length) throw new Error(`chapter "${c.title}" needs at least one point`);
    return {
      id: cid, title: str(c.title),
      points: pts.map((p, pi) => {
        const title = typeof p === 'string' ? p.trim() : str(p?.title);
        if (!title) throw new Error(`chapter "${c.title}" point ${pi + 1} needs a title`);
        // Agent 自己起的 id 会进文件名、也会被页面当成标识用：只留安全的字符，别太长
        const given = typeof p === 'object' && p.id ? String(p.id).trim().replace(/[^\w.\-一-龥]+/g, '-').replace(/^[.-]+/, '').slice(0, 80) : '';
        const id = uniq(given || `${cid}.${slugify(title) || 'p' + (pi + 1)}`);
        const out = { id, title };
        if (typeof p === 'object' && str(p.summary)) out.summary = str(p.summary);
        const refs = typeof p === 'object' ? normalizeRefs(p.refs, checkRef, `point "${title}"`) : undefined;
        if (refs?.length) out.refs = refs;
        return out;
      }),
    };
  });
}

/** 发给浏览器前去掉答案和讲解（除非已经可以揭晓）。 */
export function sanitizeQuestion(q, reveal) {
  const { answer, explanation, reference, rubric, hint, source, ...rest } = q;   // 出处的引文可能透露答案
  return reveal ? { ...q } : rest;
}
