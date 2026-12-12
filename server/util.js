// 不依赖运行环境的小工具：日期、id、文件读写的工厂。
/** 用给定的 fs（Node 的 fs，或别的平台上实现了同样方法的对象）做 JSON 文件读写。fs.atomicWrites 为 true 时不需要"先写临时文件再改名"。 */
export function fileIo(fs, path) {
  function readJson(file, fallback = null) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
    try { return JSON.parse(text); }
    catch (e) { throw new Error(`无法解析 ${file}：${e.message}`); }
  }
  /** 原子写入：先写临时文件再 rename，避免写到一半时被读到。 */
  function writeJson(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const text = JSON.stringify(data, null, 2) + '\n';
    if (fs.atomicWrites) return fs.writeFileSync(file, text);
    const tmp = `${file}.tmp-${globalThis.process?.pid || 0}-${Date.now()}`;
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  }
  function appendLine(file, obj) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify(obj) + '\n');
  }
  function readLines(file) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    return text.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  }
  return { readJson, writeJson, appendLine, readLines };
}

const AGENT_NAMES = [[/claude[-_ ]?ai|claude[-_ ]?desktop/i, 'Claude'], [/claude/i, 'Claude Code'], [/codex/i, 'Codex'], [/opencode/i, 'OpenCode'], [/cursor/i, 'Cursor'], [/gemini/i, 'Gemini CLI'], [/antigravity/i, 'Antigravity'], [/copilot/i, 'GitHub Copilot'], [/qwen/i, 'Qwen Code'], [/kimi/i, 'Kimi CLI'], [/goose/i, 'Goose']];
/** AI 工具自己报的名字（比如 codex-mcp-client）→ 页面上显示的名字。认不出来就原样显示，去掉奇怪的字符。 */
export function agentName(raw) {
  const s = String(raw || '');
  return (AGENT_NAMES.find(([re]) => re.test(s)) || [])[1] || s.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40);
}
/** 后台进程的 agentId 都以 bg- 开头，服务靠它区分"后台"和"终端会话"。 */
export const isBg = id => typeof id === 'string' && id.startsWith('bg-');

const pad = n => String(n).padStart(2, '0');

// "今天"默认按系统时区算；需要按另一个时区算日期时用 setTimeZone。
let TZ = null, tzFmt = null;
/** 设置之后 localDate() 按这个时区算日期；传 null 回到系统时区。无效的时区名被忽略。 */
export function setTimeZone(tz) {
  if (tz === TZ) return;
  try { tzFmt = tz ? new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }) : null; TZ = tz || null; }
  catch { tzFmt = null; TZ = null; }
}

/** 本地日期 YYYY-MM-DD。测试时可用环境变量 FOLO_TODAY 固定"今天"。 */
export function localDate(d) {
  if (!d && globalThis.process?.env?.FOLO_TODAY) return globalThis.process.env.FOLO_TODAY;
  d = d || new Date();
  if (tzFmt) { const p = Object.fromEntries(tzFmt.formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));   // 纯日历运算，和时区无关
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** b - a，单位：天 */
export function diffDays(a, b) {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

export function slugify(s) {
  return String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

export const nowIso = () => new Date().toISOString();
