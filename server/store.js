// 文件存储层：工作区里所有文件的读写都经过这里。
// fs 由外面传进来：平时是 Node 的 fs，测试时可以换成实现了同样方法的对象。
import path from 'node:path';
import { fileIo } from './util.js';

/** 把 id 变成可以放进路径里的一段。空的、`.` 和 `..` 也换掉：它们会指到上一层目录去。 */
export const safe = s => { const x = String(s).replace(/[^\w.\-一-龥]/g, '_'); return x === '' || x === '.' || x === '..' ? '_' : x; };

export class Store {
  /** opts.trashKeep：回收站最多留几份（不传就一直留着）。 */
  constructor(root, fs, opts = {}) {
    if (!fs) throw new Error('Store needs a file system');
    this.fs = fs;
    this.trashKeep = Number.isFinite(opts.trashKeep) && opts.trashKeep >= 0 ? Math.floor(opts.trashKeep) : null;
    this.io = fileIo(fs, path);
    this.root = path.resolve(root);
    this.fs.mkdirSync(this.root, { recursive: true });
    // 改名之前（LearnLoop）建的工作区：把旧文件名迁移过来
    for (const [from, to] of [['learn' + 'loop.json', 'folo.json'], ['.learn' + 'loop', '.folo']]) {
      if (this.fs.existsSync(this.p(from)) && !this.fs.existsSync(this.p(to))) this.fs.renameSync(this.p(from), this.p(to));
    }
    if (!this.fs.existsSync(this.p('folo.json'))) this.saveConfig({ version: 1, currentTopic: null, port: 4317, uiLanguage: 'zh' });
  }
  p(...parts) { return path.join(this.root, ...parts); }

  // ----- 工作区配置 -----
  config() { return this.io.readJson(this.p('folo.json'), { version: 1, currentTopic: null, port: 4317 }); }
  saveConfig(c) { this.io.writeJson(this.p('folo.json'), c); }

  // ----- 主题 -----
  topicDir(id) { return this.p('topics', safe(id)); }
  listTopics() {
    let dirs = [];
    try { dirs = this.fs.readdirSync(this.p('topics'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch { /* 还没有主题 */ }
    return dirs.map(d => this.io.readJson(this.p('topics', d, 'topic.json'))).filter(Boolean)
      .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  }
  read(topicId, name, fallback = null) { return this.io.readJson(path.join(this.topicDir(topicId), `${name}.json`), fallback); }
  write(topicId, name, data) { this.io.writeJson(path.join(this.topicDir(topicId), `${name}.json`), data); }

  // ----- 回收站：重置和删除都不直接销毁数据，而是放进学习文件夹的 .trash/ 里，可以手动搬回来 -----
  trashPath(topicId, tag) { return path.join('.trash', `${safe(topicId)}-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}-${tag}`); }
  /** 把整个主题复制一份到回收站，返回相对路径。 */
  backupTopic(topicId, tag, { videos = true } = {}) {
    const rel = this.trashPath(topicId, tag);
    this.fs.mkdirSync(this.p('.trash'), { recursive: true });
    const skip = [path.join(this.topicDir(topicId), 'sources', 'files')];   // 上传的资料原地保留，不必每次重置都复制一份
    if (!videos) skip.push(this.videoDir(topicId));                         // 视频留在原地时也不用复制
    this.fs.cpSync(this.topicDir(topicId), this.p(rel), { recursive: true, filter: src => !skip.some(d => src === d || src.startsWith(d + path.sep)) });
    this.purgeTrash(rel);
    return rel;
  }
  /** 把整个主题搬进回收站，返回相对路径。 */
  trashTopic(topicId) {
    const rel = this.trashPath(topicId, 'deleted');
    this.fs.mkdirSync(this.p('.trash'), { recursive: true });
    this.fs.renameSync(this.topicDir(topicId), this.p(rel));
    this.purgeTrash(rel);
    return rel;
  }
  /** 把一组练习搬进回收站，返回相对路径。 */
  trashSet(topicId, setId) {
    const rel = this.trashPath(topicId, `set-${safe(setId)}`);
    this.fs.mkdirSync(this.p('.trash'), { recursive: true });
    this.fs.renameSync(this.setDir(topicId, setId), this.p(rel));
    this.purgeTrash(rel);
    return rel;
  }
  /**
   * 回收站只留最新的 keep 份，更早的删掉。没有设置 trashKeep 时什么也不做（本机默认一直留着）。
   * 每一份的名字是 <主题>-<时间>-<标签>：按名字里的时间排，不按主题排。
   */
  purgeTrash(latest = '', keep = this.trashKeep) {
    if (keep == null) return [];
    latest = path.basename(latest);   // 刚放进来的那一份算最新的（同一秒里的几份光看名字分不出先后）
    let names = [];
    try { names = this.fs.readdirSync(this.p('.trash')); } catch { return []; }
    const when = n => (n.match(/\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}/g) || ['']).pop();
    const old = names.map(n => [when(n), n]).sort((a, b) => (a[1] === latest) - (b[1] === latest) || a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])).slice(0, Math.max(0, names.length - keep)).map(x => x[1]);
    for (const n of old) this.fs.rmSync(this.p('.trash', n), { recursive: true, force: true });
    return old;
  }
  removeInTopic(topicId, names) { for (const n of names) this.fs.rmSync(path.join(this.topicDir(topicId), n), { recursive: true, force: true }); }

  // ----- 知识点笔记（Markdown，一行一条）-----
  noteFile(topicId, kpId) { return path.join(this.topicDir(topicId), 'notes', `${safe(kpId)}.md`); }
  appendNote(topicId, kpId, title, kind, text, date) {
    const f = this.noteFile(topicId, kpId);
    this.fs.mkdirSync(path.dirname(f), { recursive: true });
    if (!this.fs.existsSync(f)) this.fs.writeFileSync(f, `# ${title}\n\n`);
    this.fs.appendFileSync(f, `- [${kind}] ${date} ${String(text).replace(/\s*\n\s*/g, ' ').trim()}\n`);
  }
  readNotes(topicId, kpIds) {
    const out = {};
    for (const id of kpIds) {
      let text;
      try { text = this.fs.readFileSync(this.noteFile(topicId, id), 'utf8'); } catch { continue; }
      const items = [];
      for (const line of text.split('\n')) {
        const m = line.match(/^- \[([^\]]+)\]\s+(\d{4}-\d{2}-\d{2})\s+(.*)$/);
        if (m) items.push({ kind: m[1], at: m[2], text: m[3] });
        else if (/^- /.test(line)) items.push({ kind: '笔记', at: '', text: line.slice(2) });
      }
      if (items.length) out[id] = items.reverse(); // 新的在前
    }
    return out;
  }

  // ----- 题组 -----
  setDir(topicId, setId) { return path.join(this.topicDir(topicId), 'sets', safe(setId)); }
  listSetIds(topicId) {
    try { return this.fs.readdirSync(path.join(this.topicDir(topicId), 'sets'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort(); }
    catch { return []; }
  }
  readMeta(topicId, setId) { return this.io.readJson(path.join(this.setDir(topicId, setId), 'meta.json')); }
  readSet(topicId, setId) {
    const dir = this.setDir(topicId, setId);
    const meta = this.io.readJson(path.join(dir, 'meta.json'));
    if (!meta) return null;
    return { meta, questions: this.io.readJson(path.join(dir, 'questions.json'), []), answers: this.io.readJson(path.join(dir, 'answers.json'), {}) };
  }
  writeMeta(topicId, setId, meta) { this.io.writeJson(path.join(this.setDir(topicId, setId), 'meta.json'), meta); }
  writeQuestions(topicId, setId, qs) { this.io.writeJson(path.join(this.setDir(topicId, setId), 'questions.json'), qs); }
  writeAnswers(topicId, setId, a) { this.io.writeJson(path.join(this.setDir(topicId, setId), 'answers.json'), a); }

  // ----- 对话 -----
  threadFile(topicId, setId, qid) { return path.join(this.setDir(topicId, setId), 'threads', `${safe(qid)}.jsonl`); }
  readThread(topicId, setId, qid) { return this.io.readLines(this.threadFile(topicId, setId, qid)); }
  appendThread(topicId, setId, qid, msg) { this.io.appendLine(this.threadFile(topicId, setId, qid), msg); }
  readThreads(topicId, setId) {
    const dir = path.join(this.setDir(topicId, setId), 'threads');
    const out = {};
    let files = [];
    try { files = this.fs.readdirSync(dir); } catch { return out; }
    for (const f of files) if (f.endsWith('.jsonl')) out[f.slice(0, -6)] = this.io.readLines(path.join(dir, f));
    return out;
  }
  assistantFile(topicId) { return path.join(this.topicDir(topicId), 'chat', 'assistant.jsonl'); }
  readAssistant(topicId) { return this.io.readLines(this.assistantFile(topicId)); }
  appendAssistant(topicId, msg) { this.io.appendLine(this.assistantFile(topicId), msg); }

  // ----- 讲义（一个知识点一份）-----
  lessonFile(topicId, kpId) { return path.join(this.topicDir(topicId), 'lessons', `${safe(kpId)}.json`); }
  readLesson(topicId, kpId) { return this.io.readJson(this.lessonFile(topicId, kpId)); }
  writeLesson(topicId, kpId, lesson) { this.io.writeJson(this.lessonFile(topicId, kpId), lesson); }
  readLessonState(topicId) { return this.io.readJson(path.join(this.topicDir(topicId), 'lessons', '_state.json'), {}); }
  writeLessonState(topicId, st) { this.io.writeJson(path.join(this.topicDir(topicId), 'lessons', '_state.json'), st); }

  // ----- 视频讲解（一个知识点一段）：<知识点>.mp4 是成片，.json 是章节和字幕，.py 是场景代码 -----
  videoDir(topicId) { return path.join(this.topicDir(topicId), 'videos'); }
  videoFile(topicId, kpId, ext) { return path.join(this.videoDir(topicId), `${safe(kpId)}.${ext}`); }
  readVideo(topicId, kpId) { return this.io.readJson(this.videoFile(topicId, kpId, 'json')); }
  writeVideo(topicId, kpId, meta) { this.io.writeJson(this.videoFile(topicId, kpId, 'json'), meta); }
  /** 有成片信息的知识点（文件名里的那一段）。 */
  listVideos(topicId) {
    try { return this.fs.readdirSync(this.videoDir(topicId)).filter(f => f.endsWith('.json') && f !== '_state.json').map(f => f.slice(0, -5)); }
    catch { return []; }
  }
  readVideoState(topicId) { return this.io.readJson(path.join(this.videoDir(topicId), '_state.json'), {}); }
  writeVideoState(topicId, st) { this.io.writeJson(path.join(this.videoDir(topicId), '_state.json'), st); }

  // ----- 事件队列 -----
  readEvents() { return this.io.readJson(this.p('.folo', 'events.json'), []); }
  writeEvents(ev) { this.io.writeJson(this.p('.folo', 'events.json'), ev); }
}
