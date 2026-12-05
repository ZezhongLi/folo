// 导出和导入学习数据：把所有主题打包成一个 JSON 文件，或者把这样的文件放回学习文件夹。
// folo export / import 和页面上的导出、导入用的是同一份代码。
//
// 文件格式：{ format: 'folo-export', version: 1, exportedAt, topics: [{ id, title }], files: { 'topics/<主题>/…': '文件内容' } }
// 只包含 topics/ 下面的东西；工作区设置、事件队列、回收站、账号和用量都不在里面。
//
// 导入的文件可能是别人精心伪造的，而里面的内容会被页面显示出来，所以导入时一概不相信：
//   1. 路径必须是随学自己会写的那几种（见 kindOf），其余的跳过；
//   2. 每种文件按它该有的样子逐个字段检查（见 CHECK）：该是数字的必须是数字，id 只能是安全的短字符串，
//      不认识的字段丢掉；整份文件不对就跳过这份文件（topic.json、syllabus.json 不对则跳过整个主题）；
//   3. 讲义重新走一遍保存时的校验（normalizeLesson），图和小组件重新过滤。
import path from 'node:path';
import { normalizeLesson, cleanCite } from './lesson.js';
import { TYPES } from './engine.js';
import { nowIso } from './util.js';

export const BUNDLE_FORMAT = 'folo-export';
export const BUNDLE_VERSION = 1;
const EXT = /\.(json|jsonl|md)$/;
const LIMITS = { fileBytes: 1_500_000, files: 5000, totalBytes: 200_000_000 };
const bytes = s => new TextEncoder().encode(s).length;

/** 把所有主题（或 topicIds 指定的那些）打成一个包。 */
export function exportBundle(store, { topicIds } = {}) {
  const want = topicIds ? new Set(topicIds) : null;
  const topics = store.listTopics().filter(t => !want || want.has(t.id));
  const files = {};
  const walk = (abs, rel, top) => {
    for (const d of store.fs.readdirSync(abs, { withFileTypes: true })) {
      const a = path.join(abs, d.name), r = `${rel}/${d.name}`;
      if (d.isDirectory()) { if (!(top && (d.name === 'sources' || d.name === 'videos'))) walk(a, r, false); }   // 资料（本机路径、上传的文件）和视频不导出
      else if (EXT.test(d.name)) files[r] = String(store.fs.readFileSync(a, 'utf8'));
    }
  };
  for (const t of topics) {
    const dir = path.basename(store.topicDir(t.id));
    walk(store.topicDir(t.id), `topics/${dir}`, true);
  }
  return { format: BUNDLE_FORMAT, version: BUNDLE_VERSION, exportedAt: nowIso(), topics: topics.map(t => ({ id: t.id, title: t.title })), files };
}

// ---------------------------------------------------------------------------
// 路径白名单：只认随学自己会写的这些（全部小写，大小写不同的不算）
//   topics/<主题>/topic.json | syllabus.json | plan.json | mastery.json | progress.json | wrongbook.json
//   topics/<主题>/sets/<题组>/meta.json | questions.json | answers.json
//   topics/<主题>/sets/<题组>/threads/<题目>.jsonl
//   topics/<主题>/chat/assistant.jsonl
//   topics/<主题>/lessons/<知识点>.json | lessons/_state.json
//   topics/<主题>/notes/<知识点>.md
// ---------------------------------------------------------------------------
/** 主题、题组、题目、知识点的 id：和 store.js 的 safe() 用同一套字符，不能以点开头（所以 . 和 .. 也不行），不能太长。 */
const ID = /^(?!\.)[\w.\-一-龥]{1,120}$/;
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
const isId = v => typeof v === 'string' && ID.test(v) && !RESERVED.has(v);
const TOP = { 'topic.json': 'topic', 'syllabus.json': 'syllabus', 'plan.json': 'plan', 'mastery.json': 'mastery', 'progress.json': 'progress', 'wrongbook.json': 'wrongbook' };
const SET = { 'meta.json': 'meta', 'questions.json': 'questions', 'answers.json': 'answers' };
const stem = (name, ext) => (name.endsWith(ext) && isId(name.slice(0, -ext.length)) ? name.slice(0, -ext.length) : null);

/** p 是 topics/<主题>/ 后面的各段。返回 { kind, set?, name? }，不在白名单里返回 null。 */
function kindOf(p) {
  if (p.length === 1) return Object.hasOwn(TOP, p[0]) ? { kind: TOP[p[0]] } : null;
  if (p[0] === 'sets') {
    if (!isId(p[1])) return null;
    if (p.length === 3 && Object.hasOwn(SET, p[2])) return { kind: SET[p[2]], set: p[1] };
    if (p.length === 4 && p[2] === 'threads' && stem(p[3], '.jsonl')) return { kind: 'thread', set: p[1] };
    return null;
  }
  if (p.length !== 2) return null;
  if (p[0] === 'chat') return p[1] === 'assistant.jsonl' ? { kind: 'chat' } : null;
  if (p[0] === 'lessons') return p[1] === '_state.json' ? { kind: 'lessonState' } : stem(p[1], '.json') ? { kind: 'lesson', name: stem(p[1], '.json') } : null;
  if (p[0] === 'notes') return stem(p[1], '.md') ? { kind: 'note' } : null;
  return null;
}

// ---------------------------------------------------------------------------
// 字段检查。每个检查函数要么返回整理好的值，要么抛错（整份文件就不要了）。
// ---------------------------------------------------------------------------
const need = (ok, why) => { if (!ok) throw new Error(why); };
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const S = v => { need(typeof v === 'string', 'expected text'); return v; };
const N = v => { need(typeof v === 'number' && Number.isFinite(v), 'expected a number'); return v; };
const B = v => { need(typeof v === 'boolean', 'expected true or false'); return v; };
const I = v => { need(isId(v), 'unsafe id'); return v; };
const DAY = v => { need(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v), 'expected a date'); return v; };
const T = v => { need(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/.test(v), 'expected a timestamp'); return v; };   // 也认带时区偏移的写法（手工整理过的数据里有）
const LANG = v => { need(typeof v === 'string' && /^[A-Za-z-]{2,12}$/.test(v), 'unexpected language code'); return v; };
const REF = v => { need(typeof v === 'string' && v.split('/').length === 2 && v.split('/').every(isId), 'unsafe reference'); return v; };   // 错题的出处：<题组>/<题目>
const one = (...ok) => v => { need(ok.includes(v), 'unexpected value'); return v; };
const or = (ok, fallback) => v => (ok.includes(v) ? v : fallback);   // 以前没有检查过的选项字段：不认识的换成默认值
const nullable = f => v => (v === null ? null : f(v));
const list = f => v => { need(Array.isArray(v), 'expected a list'); return v.map(x => f(x)); };
const map = (key, f) => v => {
  need(isObj(v), 'expected an object');
  const out = {};
  for (const [k, x] of Object.entries(v)) { key(k); out[k] = f(x); }
  return out;
};
/** 按 spec 逐个字段检查，保持原来的字段顺序；spec 里没有的字段丢掉；required 里的字段缺了就整份不要。 */
const obj = (spec, required = []) => v => {
  need(isObj(v), 'expected an object');
  const out = {};
  for (const [k, x] of Object.entries(v)) if (Object.hasOwn(spec, k)) out[k] = spec[k](x);
  for (const k of required) need(Object.hasOwn(out, k), `missing "${k}"`);
  return out;
};
/** 页面不会显示的自由数据（计划里 Claude 记的学习者情况）：只允许普通的 JSON 值，层数有限。 */
const plain = (v, depth = 0) => {
  need(depth <= 6, 'nested too deep');
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return N(v);
  if (Array.isArray(v)) return v.map(x => plain(x, depth + 1));
  need(isObj(v), 'unexpected value');
  const out = {};
  for (const [k, x] of Object.entries(v)) { need(!RESERVED.has(k) && k.length <= 100, 'unexpected key'); out[k] = plain(x, depth + 1); }
  return out;
};

const KEY = one(...'ABCDEFGH');
const question = v => {
  const q = obj({
    id: I, type: one(...TYPES), stem: S, code: S, options: list(obj({ key: KEY, text: S }, ['key', 'text'])), answer: list(KEY),
    reference: S, rubric: list(S), kpIds: list(I), difficulty: N,
    explanation: obj({ summary: S, options: map(KEY, S), example: S, tip: S }, ['summary']),
    hint: S, verified: B, source: v => (v === null ? null : cleanCite(v)), origin: REF,
  }, ['id', 'type', 'stem', 'kpIds', 'difficulty', 'explanation'])(v);
  if (q.type === 'short') need(typeof q.reference === 'string' && Array.isArray(q.rubric), 'short answer needs reference and rubric');
  else need(q.options?.length >= 2 && q.answer?.length >= 1, 'needs options and answer');
  return q;
};
const message = obj({ role: one('user', 'agent'), text: S, at: T }, ['role', 'text']);
const slot = obj({ day: N, step: N, date: DAY, newPoints: list(I), count: N, note: S });
const CHECK = {
  topic: obj({ id: I, title: S, goal: S, language: LANG, explainLanguage: LANG, createdAt: T, placement: one('pending', 'done'), pace: one('self', 'scheduled'), archived: one(true), archivedAt: T }, ['id', 'title']),
  syllabus: obj({
    status: one('draft', 'confirmed'), updatedAt: T, confirmedAt: T, editedAt: T,
    chapters: list(obj({ id: I, title: S, points: list(obj({ id: I, title: S, summary: S, refs: list(obj({ sid: I, file: S, pages: list(N), lines: list(N), note: S }, ['sid'])) }, ['id', 'title'])) }, ['id', 'title', 'points'])),
  }, ['chapters']),
  plan: obj({
    status: one('draft', 'confirmed'), confirmedAt: T, mode: one('self', 'deadline', 'daily'), perSession: N, steps: list(slot),
    startDate: DAY, days: N, dailyCount: N, endDate: DAY, updatedAt: T, profile: plain, schedule: list(slot),
  }, ['mode']),
  mastery: map(I, obj({ m: N, box: N, nextReview: nullable(DAY), attempts: N, correct: N, lastSeen: nullable(DAY) })),
  progress: obj({ days: map(DAY, obj({ done: N, correct: N }, ['done', 'correct'])), total: N, correct: N }, ['days', 'total', 'correct']),
  wrongbook: list(obj({ ref: REF, times: N, streak: N, last: DAY, addedAt: DAY, question }, ['ref', 'times', 'streak', 'question'])),
  meta: obj({
    id: I, title: S, status: one('generating', 'ready', 'finished', 'failed'), feedback: one('each', 'whole'), limitSec: N,
    config: obj({
      mode: one('mixed', 'new', 'review', 'wrong', 'placement'), count: N, scope: or(['plan', 'learned', 'pick'], 'plan'),
      picks: v => (Array.isArray(v) ? v.filter(isId) : []), difficulty: or(['auto', 'easy', 'medium', 'hard', 'ladder'], 'auto'),
      types: v => (Array.isArray(v) ? v.filter(t => TYPES.includes(t)) : [...TYPES]),
    }),
    total: N, count: N, answered: N, createdAt: T, before: map(I, N), firstReadyAt: T,
    allocation: list(obj({ kind: one('new', 'review', 'weak', 'learned', 'pick', 'any', 'placement', 'wrong'), label: S, count: N })),
    startedAt: T, finishedAt: T, timedOut: B, score: N, note: S, error: S, timerStartedAt: T,
    imported: obj({ source: S }),   // 随学自己不写：从别处整理进来的题组带的出处标记，页面不显示
  }, ['id', 'status', 'total', 'config', 'before']),
  questions: list(question),
  answers: map(I, obj({
    answeredAt: T, timeSpentSec: N, response: v => (typeof v === 'string' ? v : list(KEY)(v)), grading: B, correct: B, score: N, skipped: B, gradeError: S,
    rubricHits: list(B), comment: S, feedback: S, feedbackPending: B, imported: B,
    flag: obj({ reason: S, status: one('pending', 'resolved'), at: T, result: S, changed: B, regraded: B }, ['status']),
  })),
  lessonState: map(I, obj({ status: one('generating', 'ready', 'failed'), requestedAt: T, error: S, readAt: DAY, readVersion: N, widgetError: obj({ version: N, message: S, at: T }, ['version', 'message']) })),
};

/** 讲义里的图和小组件会在浏览器里显示和运行：svg / html 字段不管在哪一层，只要不是字符串就整份不要。 */
function textOnly(node) {
  if (Array.isArray(node)) return node.forEach(textOnly);
  if (!node || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    if (k === 'svg' || k === 'html') need(typeof v === 'string', `"${k}" must be text`);
    else textOnly(v);
  }
}
/**
 * 导入一份讲义：重新走一遍 save_lesson 的校验（结构、长度、图和小组件的过滤全部重做），
 * 只留下校验认识的字段，再加上保存时附带的 version / generatedAt / words。
 */
function lesson(data, name) {
  need(isObj(data), 'expected an object');
  textOnly(data);
  // 保存下来的对比图是 { kind: 'compare', left, right }，校验要的是提交时的样子 { compare: { left, right } }
  const blocks = b => (isObj(b) && b.type === 'diagram' && b.kind === 'compare' && !b.compare ? { ...b, compare: { left: b.left, right: b.right } } : b);
  const sections = Array.isArray(data.sections) ? data.sections.map(s => (isObj(s) && Array.isArray(s.blocks) ? { ...s, blocks: s.blocks.map(blocks) } : s)) : data.sections;
  const r = normalizeLesson({ ...data, sections });
  need(!r.errors.length, r.errors[0]);
  need(r.lesson.kpId === name, 'kpId does not match the file name');
  const out = { ...r.lesson, version: Number.isInteger(data.version) && data.version >= 1 ? data.version : 1 };
  if (data.generatedAt !== undefined) out.generatedAt = T(data.generatedAt);
  if (data.words !== undefined) out.words = N(data.words);
  return out;
}
/** 对话记录（一行一条 JSON）。 */
function lines(text) {
  return text.split('\n').filter(Boolean).map(l => message(JSON.parse(l)));
}

/** 导入的数据里"正在等 Claude"的状态没有意义了（对应的请求不在这边），改成可以重新发起的状态。 */
function settle(rel, kind, data, get) {
  if (kind === 'meta' && data.status === 'generating') {
    const n = get(rel.replace(/meta\.json$/, 'questions.json'))?.length || 0;
    return n ? { ...data, status: 'ready', total: n } : { ...data, status: 'failed', error: 'Imported before the questions were generated' };
  }
  if (kind === 'lessonState') {
    const out = {};
    for (const [kp, st] of Object.entries(data)) {
      out[kp] = st.status === 'generating' ? { ...st, status: get(rel.replace(/_state\.json$/, `${kp}.json`)) ? 'ready' : 'failed' } : st;
    }
    return out;
  }
  if (kind === 'topic' && data.placement === 'pending') { const { placement: _p, ...rest } = data; return rest; }
  return data;
}

/**
 * 把一个包放进学习文件夹。已有同名（同 id）的主题会先整个搬进回收站，再换成包里的。
 * 返回 { imported: [{ id, title, replaced }], skipped: [{ path, reason }] }；包本身不对时抛错。
 */
export function importBundle(store, bundle, limits = {}) {
  const L = { ...LIMITS, ...limits };
  if (!bundle || typeof bundle !== 'object' || bundle.format !== BUNDLE_FORMAT) throw new Error('这不是随学的导出文件');
  if (bundle.version !== BUNDLE_VERSION) throw new Error(`不认识的导出文件版本：${bundle.version}`);
  const entries = Object.entries(bundle.files && typeof bundle.files === 'object' ? bundle.files : {});
  if (!entries.length) throw new Error('导出文件里没有学习数据');
  if (entries.length > L.files) throw new Error(`导出文件里的文件太多（${entries.length} 个，最多 ${L.files} 个）`);

  const skipped = [], byTopic = new Map();
  const skipTo = list => (p, why) => list.push({ path: String(p).slice(0, 200), reason: String(why).slice(0, 300) });
  let skip = skipTo(skipped);
  let total = 0;
  for (const [rel, text] of entries) {
    const parts = String(rel).split('/');
    const what = parts.length >= 3 && parts[0] === 'topics' && isId(parts[1]) ? kindOf(parts.slice(2)) : null;
    if (!what) { skip(rel, 'unexpected path'); continue; }
    if (typeof text !== 'string') { skip(rel, 'not text'); continue; }
    const size = bytes(text);
    if (size > L.fileBytes) { skip(rel, `too large (${size} bytes, max ${L.fileBytes})`); continue; }
    total += size;
    if (total > L.totalBytes) throw new Error('导出文件太大');
    if (!byTopic.has(parts[1])) byTopic.set(parts[1], new Map());
    byTopic.get(parts[1]).set(rel, { ...what, text });
  }

  const imported = [];
  for (const [dir, files] of byTopic) {
    // 先把每个文件检查、整理好；全部准备完才动磁盘，免得换到一半
    const good = new Map();   // 路径 → { kind, set, data | text }
    const mine = [];          // 这个主题里被跳过的文件；整个主题都不要时只报主题本身
    skip = skipTo(mine);
    for (const [rel, f] of files) {
      try {
        if (f.kind === 'note') { good.set(rel, f); continue; }
        if (f.kind === 'thread' || f.kind === 'chat') { good.set(rel, { ...f, data: lines(f.text) }); continue; }
        let data;
        try { data = JSON.parse(f.text); } catch { skip(rel, 'not valid JSON'); continue; }
        data = f.kind === 'lesson' ? lesson(data, f.name) : CHECK[f.kind](data);
        if (f.kind === 'meta') need(data.id === f.set, 'id does not match the folder name');
        good.set(rel, { ...f, data });
      } catch (e) { skip(rel, `${f.kind === 'lesson' ? 'lesson rejected' : 'unexpected content'} (${e instanceof RangeError ? 'nested too deep' : e.message})`); }
    }
    // 主题本身和知识点树不对：整个主题都不要（页面的每个画面都靠它们）
    const top = `topics/${dir}/topic.json`, syl = `topics/${dir}/syllabus.json`;
    const topic = good.get(top)?.data;
    if (!topic || !topic.title.trim() || topic.id !== dir || path.basename(store.topicDir(topic.id)) !== dir) { skipTo(skipped)(`topics/${dir}`, 'no valid topic.json'); continue; }
    if (files.has(syl) && !good.has(syl)) { skipTo(skipped)(`topics/${dir}`, `no valid syllabus.json: ${mine.find(x => x.path === syl)?.reason}`); continue; }
    // 题组没有可用的 meta.json 时，它下面的东西都不要（留下一个没有 meta 的题组文件夹会让页面出错）
    for (const [rel, f] of good) {
      if (f.set && !good.has(`topics/${dir}/sets/${f.set}/meta.json`)) { good.delete(rel); skip(rel, 'the set has no valid meta.json'); }
    }
    const ready = [];
    for (const [rel, f] of good) {
      if (f.kind === 'note') ready.push([rel, f.text]);
      else if (f.kind === 'thread' || f.kind === 'chat') ready.push([rel, f.data.map(m => JSON.stringify(m) + '\n').join('')]);
      else ready.push([rel, JSON.stringify(settle(rel, f.kind, f.data, r => good.get(r)?.data), null, 2) + '\n']);
    }
    const replaced = store.fs.existsSync(store.topicDir(topic.id));
    if (replaced) store.trashTopic(topic.id);
    for (const [rel, body] of ready) {
      const abs = store.p(...rel.split('/'));
      store.fs.mkdirSync(path.dirname(abs), { recursive: true });
      store.fs.writeFileSync(abs, body);
    }
    skipped.push(...mine);
    imported.push({ id: topic.id, title: topic.title, replaced });
  }
  if (!imported.length) throw new Error('导出文件里没有可以导入的主题');
  const cfg = store.config();
  if (!cfg.currentTopic || !store.listTopics().some(t => t.id === cfg.currentTopic)) store.saveConfig({ ...cfg, currentTopic: imported[0].id });
  return { imported, skipped };
}
