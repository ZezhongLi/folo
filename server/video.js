// 视频讲解：检测本机有没有装 Manim（3Blue1Brown 的动画引擎，社区版）；有的话把 Claude 写的场景代码渲染成 mp4。
// 不下载任何东西：只有找到 manim 命令时才算可用。渲染在临时目录里进行，做完把结果搬进学习文件夹。
// 场景代码是 Claude 写的 Python，不能当成可信的：在 macOS 上放进沙盒里运行（不能联网，只能写临时目录，读不到主目录里的其他文件）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findBin } from './voice.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HELPER = path.join(HERE, 'folo_scene.py');
const SANDBOX_EXEC = '/usr/bin/sandbox-exec';
const TEX_DIRS = ['/Library/TeX/texbin', '/usr/local/texlive/bin', '/opt/homebrew/bin', '/usr/local/bin'];

export const VIDEO_LIMITS = {
  code: 40_000,          // 场景代码的字数
  chapters: [2, 8],      // 章节数
  seconds: [20, 200],    // 成片时长
  bytes: 80_000_000,     // 成片大小
  renderMs: 240_000,     // 一次渲染最多这么久
  attempts: 4,           // 一次请求最多渲染几次（出错重试、看过画面后修改都算）
  says: 40,              // 旁白最多几句
  sayChars: 300,         // 一句旁白最多几个字
  voiceMs: 30_000,       // 合成一句旁白最多这么久
  voiceTries: 4,         // 一句旁白最多合成几次（联网的语音服务一忙就断开连接）
};

// 旁白用什么声音。默认没有旁白（只有字幕）。在 ~/.folo/config.json 里写 "videoVoice"，或者设环境变量 FOLO_VIDEO_VOICE：
//   system 或 system:Tingting         本机系统自带的声音（macOS 的 say）
//   edge                              微软的神经语音，按旁白的语言选：中文用 EDGE_VOICES.zh，其他用 EDGE_VOICES.en。
//                                     要先装 edge-tts；旁白文字会发给微软的服务器
//   edge:zh-CN-YunyangNeural          同上，但总用这一个声音
export const EDGE_VOICES = { zh: 'zh-CN-YunyangNeural', en: 'en-US-AndrewNeural' };
const SAY_BIN = '/usr/bin/say';
function voiceSpec(env) {
  if (env.FOLO_VIDEO_VOICE != null) return String(env.FOLO_VIDEO_VOICE);
  try { return String(JSON.parse(fs.readFileSync(env.FOLO_CONFIG || path.join(os.homedir(), '.folo', 'config.json'), 'utf8')).videoVoice || ''); } catch { return ''; }
}
/** @returns {{engine: 'off'}|{engine: 'system'|'edge', bin: string, voice: string, online: boolean}} */
export function detectNarration(env = process.env) {
  const m = /^\s*(system|edge)\s*(?::\s*([\w .()\-]{1,80}))?\s*$/i.exec(voiceSpec(env));
  if (!m) return { engine: 'off' };
  const engine = m[1].toLowerCase(), voice = (m[2] || '').trim();
  if (engine === 'system') return process.platform === 'darwin' && fs.existsSync(SAY_BIN) ? { engine, bin: SAY_BIN, voice, online: false } : { engine: 'off' };
  const bin = findBin(['edge-tts'], env);
  return bin && /^[\w-]*$/.test(voice) ? { engine, bin, voice, online: true } : { engine: 'off' };
}
/** 旁白主要是什么语言：汉字比英文单词多就算中文。只用来在没指定声音时选声音。 */
export function narrationLanguage(texts) {
  const all = texts.join(' ');
  const han = (all.match(/[\u3400-\u9fff]/g) || []).length, words = (all.match(/[A-Za-z]+/g) || []).length;
  return han > 0 && han >= words ? 'zh' : 'en';
}
const sayKey = text => crypto.createHash('sha1').update(text, 'utf8').digest('hex').slice(0, 16);   // folo_scene.py 里用同样的算法找文件
const EDGE_RATE = '-4%';
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
/** 合成好的旁白存在这里，重新渲染（改了画面、被检查退回）时同一句不用再向语音服务要一次。 */
const voiceCacheDir = env => env.FOLO_VOICE_CACHE || path.join(os.homedir(), '.folo', 'voice-cache');
const VOICE_CACHE_MS = 14 * 86_400_000;
const cacheKey = (n, text) => crypto.createHash('sha1').update([n.engine, n.bin, n.voice, n.engine === 'edge' ? EDGE_RATE : '', text].join('\n'), 'utf8').digest('hex').slice(0, 24);
const audioOk = f => { try { return fs.statSync(f).size > 500; } catch { return false; } };
/** 把一句旁白合成到 dir 里。返回 { ok, error }。文字是 Claude 写的：只作为一个参数传给命令，不经过 shell。 */
function synthOne(n, text, dir, signal) {
  const key = sayKey(text);
  const [file, args] = n.engine === 'edge'
    ? [`${key}.mp3`, ['--voice', n.voice, `--rate=${EDGE_RATE}`, `--text=${text}`, '--write-media', path.join(dir, `${key}.mp3`)]]
    : [`${key}.wav`, [...(n.voice ? ['-v', n.voice] : []), '-o', path.join(dir, `${key}.wav`), '--data-format=LEI16@24000', '--', text]];
  return new Promise(resolve => {
    const child = spawn(n.bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let done = false, err = '';
    child.stderr.on('data', d => { err = (err + d).slice(-4000); });
    // 出错时留下最后一行有字的输出（edge-tts 是异常名和原因），写进结果里，以后能查
    const why = fallback => clip(err.split('\n').map(l => l.trim()).filter(Boolean).pop() || fallback, 300);
    const finish = (ok, fallback) => {
      if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', kill);
      const good = ok && audioOk(path.join(dir, file));
      resolve(good ? { ok: true } : { ok: false, error: why(fallback || 'no audio came back') });
    };
    const kill = () => { child.kill('SIGKILL'); finish(false, signal?.aborted ? 'cancelled' : `no answer within ${VIDEO_LIMITS.voiceMs / 1000} seconds`); };
    const timer = setTimeout(kill, VIDEO_LIMITS.voiceMs);
    signal?.addEventListener('abort', kill, { once: true });
    child.on('error', e => finish(false, e.message));
    child.on('exit', code => finish(code === 0, `exit code ${code}`));
  });
}
const pause = (ms, signal) => new Promise(r => { const t = setTimeout(r, ms); signal?.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
/** 合成全部旁白（两句同时做）。返回 { ok, error }。有一句不成就整段不配音：半段有声半段没声更糟。
 *  联网的语音服务请求一密就断开连接（限流）：每句最多试 VIDEO_LIMITS.voiceTries 次，中间等得越来越久；合成好的句子放进缓存。 */
export async function synthAll(n, texts, dir, signal, env = process.env) {
  fs.mkdirSync(dir, { recursive: true });
  const cache = voiceCacheDir(env), ext = n.engine === 'edge' ? '.mp3' : '.wav';
  try {
    fs.mkdirSync(cache, { recursive: true });
    for (const f of fs.readdirSync(cache)) { const p = path.join(cache, f); if (Date.now() - fs.statSync(p).mtimeMs > VOICE_CACHE_MS) fs.rmSync(p, { force: true }); }
  } catch { /* 缓存只是省请求，用不了也照样合成 */ }
  const base = Number(env.FOLO_VOICE_BACKOFF_MS) || 1500;
  const waits = [base, base * 3, base * 6];
  const todo = [...new Set(texts)];
  let error = '';
  const one = async t => {
    const target = path.join(dir, sayKey(t) + ext), cached = path.join(cache, cacheKey(n, t) + ext);
    if (audioOk(cached)) { try { fs.copyFileSync(cached, target); const now = new Date(); fs.utimesSync(cached, now, now); return true; } catch { /* 读不了缓存就重新合成 */ } }
    for (let i = 0; i < VIDEO_LIMITS.voiceTries && !signal?.aborted && !error; i++) {
      if (i) await pause(waits[i - 1] * (0.75 + Math.random() / 2), signal);
      if (signal?.aborted) break;
      const r = await synthOne(n, t, dir, signal);
      if (r.ok) { try { fs.copyFileSync(target, cached); } catch { /* 同上 */ } return true; }
      if (i === VIDEO_LIMITS.voiceTries - 1) return r.error;
    }
    return false;
  };
  const worker = async () => { while (!error && todo.length && !signal?.aborted) { const r = await one(todo.pop()); if (r !== true && !error) error = r || 'cancelled'; } };
  await Promise.all([worker(), worker()]);
  return signal?.aborted ? { ok: false, error: 'cancelled' } : error ? { ok: false, error } : { ok: true };
}

/** manim 这个命令实际用的 Python 环境：{ venv, base }。看不出来时返回 null。 */
function pythonRoots(bin) {
  try {
    const real = fs.realpathSync(bin);
    const first = fs.readFileSync(real, 'utf8').slice(0, 400).split('\n')[0];
    const m = /^#!\s*(\/\S*python[\w.]*)\s*$/.exec(first);
    if (!m) return null;
    const venv = path.dirname(path.dirname(m[1]));
    const base = path.dirname(path.dirname(fs.realpathSync(m[1])));
    return venv.length > 1 && base.length > 1 ? { venv, base } : null;
  } catch { return null; }
}

let cache = null;
/** @returns {{available: boolean, bin?: string, tex?: boolean, sandbox?: boolean, roots?: {venv: string, base: string}|null}} */
export function detectVideo(env = process.env, { fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.v;
  let v = { available: false };
  if (!/^(off|0|false)$/i.test(env.FOLO_VIDEO || '')) {   // FOLO_VIDEO=off 关闭视频讲解
    const bin = findBin(['manim', 'manimce'], env);
    if (bin && fs.existsSync(HELPER)) {
      const tex = !!findBin(['latex'], { ...env, PATH: [env.PATH || '', ...TEX_DIRS].join(path.delimiter) });
      v = { available: true, bin, tex, sandbox: process.platform === 'darwin' && fs.existsSync(SANDBOX_EXEC), roots: pythonRoots(bin) };
    }
  }
  cache = { at: Date.now(), v };
  return v;
}

/** 沙盒规则（macOS）。后写的规则优先：先整体放行，再禁联网、禁写、禁读主目录，最后放开必须用到的几处。 */
export function sandboxProfile({ roots }) {
  return [
    '(version 1)',
    '(allow default)',
    '(deny network*)',
    '(deny file-write*)',
    '(allow file-write* (subpath (param "WORK")) (literal "/dev/null") (literal "/dev/dtracehelper"))',
    ...(roots ? [
      '(deny file-read* (subpath (param "HOME")))',
      '(allow file-read* (subpath (param "WORK")) (subpath (param "VENV")) (subpath (param "BASE")) (subpath (string-append (param "HOME") "/Library/Fonts")))',
      '(allow file-read-metadata (subpath (param "HOME")))',
    ] : []),
  ].join('\n');
}

// 场景代码里不该出现的东西。真正的隔离靠沙盒；这里只是把明显跑题的脚本早点退回去。
const BANNED = [
  [/^\s*(?:import|from)\s+(subprocess|socket|urllib|requests|http|ftplib|smtplib|ctypes|shutil|pathlib|multiprocessing|threading|asyncio|pickle|webbrowser)\b/m, m => `do not import ${m[1]}`],
  [/\bos\s*\.\s*(system|popen|exec\w*|spawn\w*|remove|unlink|rmdir|rename|environ|fork|kill)\b/, m => `do not use os.${m[1]}`],
  [/\b(eval|exec|compile|__import__|open|input|breakpoint)\s*\(/, m => `do not call ${m[1]}()`],
  [/\b(ImageMobject|SVGMobject|add_sound|convert_audio|ThreeDScene|MovingCameraScene|ZoomedScene|OpenGL\w*)\b/, m => `${m[1]} is not available here (no external files, no sound files (narration is self.say), no 3D or moving camera)`],
];
const TEX_USE = /\b(MathTex|Tex|SingleStringMathTex|Title|BulletedList|DecimalNumber|Integer|Variable|Matrix|DecimalMatrix|IntegerMatrix|MobjectMatrix|Table|MathTable|DecimalTable|IntegerTable)\s*\(|include_numbers\s*=\s*True|add_coordinates\s*\(|get_axis_labels\s*\(/;

// 统一的样子：文字只用 text() / mono() / boxed()（字体带中日韩字形），颜色只用 folo_scene 的六种。
// 不这样写的脚本出来的是 Manim 默认的衬线字和彩虹色，和其他视频不像一套。只看作为值用的颜色名（= ( , [ 后面），旁白里的词不算。
const STYLE = [
  [/(?:^|[^\w.])(Text|MarkupText|Paragraph)\s*\(/m, m => `use text() for words and mono() for code instead of ${m[1]}(...): they choose fonts with Chinese, Japanese and Korean glyphs and give every video the same look`],
  [/[=(,[]\s*((?:LIGHT_|DARK_)?(?:BLUE|TEAL|GREEN|YELLOW|GOLD|RED|MAROON|PURPLE|PINK|ORANGE|GRAY|GREY|BROWN|WHITE|BLACK)(?:_[A-E])?|PURE_(?:RED|GREEN|BLUE))\b/, m => `${m[1]} is not one of the video colours: use INK (text), DIM (secondary), ACCENT (blue), WARM (yellow), GOOD (green) or BAD (red), one colour per idea`],
];
// 先写分镜：每一拍「这句旁白 -> 出现或变化的东西 -> 动画 -> 格子」，写在脚本开头的注释里（Code2Video 里去掉规划这一步，画面分数掉了一半）
const STORYBOARD = /^\s*#\s*storyboard\b/im;
/** 去掉字符串和注释，只留代码本身：旁白和分镜里出现 "Text(" 或 "RED" 这样的字不算。 */
const codeOnly = code => code.replace(/("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*)/g, m => (m[0] === '#' ? '' : '""'));
const BEAT = /^\s*#.*(?:->|→).*(?:->|→)/gm;

/** 渲染之前先看一遍场景代码。返回要 Claude 改的地方（英文，给 Claude 看）。 */
export function checkScript(code, { tex = false } = {}) {
  const errors = [];
  if (typeof code !== 'string' || !code.trim()) return ['code: the Python script is required'];
  if (code.length > VIDEO_LIMITS.code) errors.push(`code: too long (${code.length} characters, at most ${VIDEO_LIMITS.code})`);
  if (!/^\s*from\s+folo_scene\s+import\s+\*/m.test(code)) errors.push('code: must contain the line `from folo_scene import *` (after `from manim import *`)');
  if (!/^class\s+Lesson\s*\(\s*LessonScene\s*\)\s*:/m.test(code)) errors.push('code: must define exactly `class Lesson(LessonScene):` at the top level');
  if ((code.match(/^class\s+\w+\s*\([^)]*Scene[^)]*\)\s*:/gm) || []).length > 1) errors.push('code: define only one scene class (Lesson)');
  const chapters = (code.match(/\bself\s*\.\s*chapter\s*\(/g) || []).length;
  if (chapters < VIDEO_LIMITS.chapters[0] || chapters > VIDEO_LIMITS.chapters[1]) errors.push(`code: call self.chapter("title") ${VIDEO_LIMITS.chapters[0]}-${VIDEO_LIMITS.chapters[1]} times, once at the start of each part (found ${chapters})`);
  const says = (code.match(/\bself\s*\.\s*say\s*\(/g) || []).length;
  if (says < chapters || says < 3) errors.push(`code: narrate the video with self.say("...") — at least one line per chapter, usually 2-4 (found ${says})`);
  for (const [re, msg] of BANNED) { const m = re.exec(code); if (m) errors.push(`code: ${msg(m)}`); }
  const bare = codeOnly(code);
  for (const [re, msg] of STYLE) { const m = re.exec(bare); if (m) errors.push(`code: ${msg(m)}`); }
  const beats = (code.match(BEAT) || []).length;
  if (!STORYBOARD.test(code) || beats < Math.max(3, chapters)) errors.push(`code: start the script with the storyboard as comments: a line \`# Storyboard\`, then one line per beat, \`# <narration line> -> <what appears or changes> -> <animation> -> <grid cells>\`, 2-5 beats per chapter (found ${beats} beat lines)`);
  if (!tex) { const m = TEX_USE.exec(code); if (m) errors.push(`code: LaTeX is not installed on this computer, so ${m[0].replace(/\s*\($/, '')} cannot be used. Write formulas with text() / mono() and Unicode symbols (×, ², √, →) instead`); }
  return errors;
}

const two = n => String(n).padStart(2, '0');
const vttTime = s => { const ms = Math.max(0, Math.round(s * 1000)); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}.${String(ms % 1000).padStart(3, '0')}`; };
/**
 * 字幕（WebVTT）。字幕文字是 Claude 写的：去掉会被当成标记的字符。
 * 每条字幕提前 0.05 秒结束：两条字幕首尾相接时，跳到后一条的起点，浏览器会把前一条也留在屏幕上。
 */
export function toVtt(captions = []) {
  const cues = captions.filter(c => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start && c.text)
    .map(c => `${vttTime(c.start)} --> ${vttTime(Math.max(c.start + 0.05, c.end - 0.05))}\n${String(c.text).replace(/[<>&]/g, ' ').replace(/\s*\n\s*/g, ' ').replace(/-->/g, '→').trim()}`);
  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}

/** 把 Manim 的报错整理成 Claude 看得懂的一段：去掉颜色和画框的字符，只留最后一部分。 */
export function tidyError(text, work = '') {
  let s = String(text || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/[╭╮╰╯│─┃━┏┓┗┛❱]/g, ' ');
  if (work) s = s.split(work + path.sep).join('').split(work).join('.');
  const lines = s.split('\n').map(l => l.replace(/\s+$/, '').replace(/^\s{3,}/, '  ')).filter(l => l.trim() && !/SyntaxWarning|re\.match\(|pydub/.test(l));
  // 只留从"场景代码里出错的那一行"开始的部分；Manim 自己的调用栈对改代码没有帮助
  let from = -1;
  lines.forEach((l, i) => { if (/(^|[\s/])scene\.py:\d+/.test(l)) from = i; });
  let out = (from >= 0 ? lines.slice(from).slice(0, 40) : lines.slice(-40)).join('\n');
  if (out.length > 2800) out = '…' + out.slice(-2800);
  if (/latex|LaTeX|dvisvgm/.test(out) && /not found|No such file|FileNotFoundError|failed/i.test(out)) out += '\n(LaTeX is not installed on this computer: do not use MathTex / Tex or anything that draws numbers with LaTeX.)';
  return out;
}

function cleanMeta(raw) {
  const num = v => (Number.isFinite(+v) ? Math.max(0, Math.round(+v * 100) / 100) : 0);
  const str = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const chapters = (Array.isArray(raw?.chapters) ? raw.chapters : []).slice(0, 12).map(c => ({ title: str(c?.title, 60), start: num(c?.start) })).filter(c => c.title);
  const duration = num(raw?.duration);
  const captions = (Array.isArray(raw?.captions) ? raw.captions : []).slice(0, 80).map(c => ({ start: num(c?.start), end: c?.end == null ? duration : num(c.end), text: str(c?.text, 200) })).filter(c => c.text && c.end > c.start);
  const says = (Array.isArray(raw?.says) ? raw.says : []).map(x => ({ text: String(x?.text ?? '').trim(), voiced: !!x?.voiced })).filter(x => x.text);
  const layout = (Array.isArray(raw?.layout) ? raw.layout : []).slice(0, 8).map(x => str(x, 240)).filter(Boolean);
  return { chapters, captions, duration, says, layout };
}

function findFile(dir, name) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const d of entries) {
    if (d.isDirectory()) { if (d.name === 'partial_movie_files') continue; const f = findFile(path.join(dir, d.name), name); if (f) return f; }
    else if (d.name === name) return path.join(dir, d.name);
  }
  return null;
}

/**
 * 渲染一段场景代码。成功时把成片放到 dir/<name>.mp4、画面截图放到 dir/<name>.frames/，返回 { ok: true, meta, frames }；
 * 失败返回 { ok: false, error }（error 是给 Claude 看的英文）。onChapter(n) 在渲染到第 n 章时被调用。
 */
/** allowSilent：旁白合成失败时是否还渲染一个只有字幕的版本。false 时不渲染，退回去让 Claude 再交一次。 */
export async function renderVideo({ code, dir, name, signal, onChapter, onStage, env = process.env, timeoutMs = VIDEO_LIMITS.renderMs, allowSilent = true }) {
  const v = detectVideo(env);
  if (!v.available) return { ok: false, error: 'Manim is not installed on this computer.' };
  const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folo-video-')));
  try {
    const out = path.join(work, 'out'), voiceDir = path.join(work, 'voice');
    fs.mkdirSync(out);
    fs.writeFileSync(path.join(work, 'scene.py'), code);
    fs.copyFileSync(HELPER, path.join(work, 'folo_scene.py'));
    const base = ['render', '-qm', '--fps', '30', '--format', 'mp4', '--disable_caching', '--progress_bar', 'none', '-v', 'WARNING', '--media_dir', path.join(work, 'media')];
    const readMeta = () => { try { return cleanMeta(JSON.parse(fs.readFileSync(path.join(out, 'meta.json'), 'utf8'))); } catch { return cleanMeta(null); } };   // 没写出来就按空的算，后面会报错
    /** 运行一次 Manim。plan=true 是预演：不出画面，只把要说的旁白记下来。 */
    const run = ({ plan }) => {
      const args = [...base, ...(plan ? ['--dry_run'] : []), path.join(work, 'scene.py'), 'Lesson'];
      const own = { FOLO_VIDEO_OUT: out, ...(plan ? { FOLO_SAY: 'plan' } : { FOLO_VOICE_DIR: voiceDir }), PYTHONDONTWRITEBYTECODE: '1', PYTHONWARNINGS: 'ignore', NO_COLOR: '1', TERM: 'dumb', COLUMNS: '110', PATH: [env.PATH || '/usr/bin:/bin', ...TEX_DIRS].join(path.delimiter) };
      let cmd = v.bin, argv = args, childEnv = { ...env, ...own };
      if (v.sandbox) {
        // 沙盒里：环境变量只给必需的几个，主目录和临时目录都指到这次渲染的临时文件夹
        const prof = path.join(work, 'sandbox.sb');
        fs.writeFileSync(prof, sandboxProfile(v));
        const defs = ['-D', `WORK=${work}`, '-D', `HOME=${fs.realpathSync(os.homedir())}`];
        if (v.roots) defs.push('-D', `VENV=${v.roots.venv}`, '-D', `BASE=${v.roots.base}`);
        cmd = SANDBOX_EXEC; argv = [...defs, '-f', prof, v.bin, ...args];
        childEnv = { ...own, HOME: work, TMPDIR: work, LANG: env.LANG || 'en_US.UTF-8', ...(env.FOLO_FONT ? { FOLO_FONT: env.FOLO_FONT } : {}), ...(env.FOLO_MONO ? { FOLO_MONO: env.FOLO_MONO } : {}) };
      }
      return new Promise(resolve => {
        const child = spawn(cmd, argv, { cwd: work, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
        let log = '', buf = '', done = false;
        const finish = r => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve(r); };
        const onAbort = () => { child.kill('SIGKILL'); finish({ ok: false, cancelled: true, error: 'cancelled' }); };
        const timer = setTimeout(() => { child.kill('SIGKILL'); finish({ ok: false, error: `Rendering took longer than ${Math.round(timeoutMs / 1000)} seconds and was stopped. Make the video shorter or simpler (fewer objects, fewer and shorter animations).` }); }, timeoutMs);
        if (signal?.aborted) return onAbort();
        signal?.addEventListener('abort', onAbort, { once: true });
        child.stdout.on('data', d => {
          buf += d;
          const lines = buf.split('\n'); buf = lines.pop();
          for (const l of lines) { const m = /^FOLO_CHAPTER (\d+)$/.exec(l.trim()); if (m) { try { onChapter?.(+m[1]); } catch { /* 进度回调出错不影响渲染 */ } } else log = (log + l + '\n').slice(-12_000); }
        });
        child.stderr.on('data', d => { log = (log + d).slice(-12_000); });
        child.on('error', e => finish({ ok: false, error: `Could not start Manim: ${e.message}` }));
        child.on('exit', code => finish(code === 0 ? { ok: true } : { ok: false, error: `Manim failed (exit code ${code}). The end of its output:\n${tidyError(log, work)}` }));
      });
    };
    // 旁白：先预演一遍拿到要说的每一句，在沙盒外面合成好声音，正式渲染时场景按每句的实际时长排时间
    const narration = detectNarration(env);
    let voice = null, voiceFailed = false, voiceError = '';
    if (narration.engine !== 'off') {
      const pre = await run({ plan: true });
      if (!pre.ok) return pre;
      const texts = readMeta().says.map(x => x.text);
      const bad = texts.length > VIDEO_LIMITS.says ? `the video has ${texts.length} narration lines; use at most ${VIDEO_LIMITS.says}` : texts.some(t => t.length > VIDEO_LIMITS.sayChars) ? `a narration line is longer than ${VIDEO_LIMITS.sayChars} characters; split it into shorter self.say() lines` : '';
      if (bad) return { ok: false, error: `Not rendered: ${bad}.` };
      if (texts.length) {
        try { onStage?.('voice'); } catch { /* 进度回调出错不影响渲染 */ }
        const n = narration.engine === 'edge' && !narration.voice ? { ...narration, voice: EDGE_VOICES[narrationLanguage(texts)] } : narration;
        const got = await synthAll(n, texts, voiceDir, signal, env);
        if (signal?.aborted) return { ok: false, cancelled: true, error: 'cancelled' };
        if (got.ok) voice = { engine: n.engine, name: n.voice || 'default', online: n.online };
        else {
          voiceFailed = true; voiceError = got.error;
          fs.rmSync(voiceDir, { recursive: true, force: true });
          if (!allowSilent) return { ok: false, voiceError, error: `Not rendered: the narration could not be made (${n.online ? 'the online voice service' : 'the voice'} said: ${voiceError}). Nothing was saved. Call save_video again with the same script: the lines already made are kept, so only the missing ones are asked for again.` };
        }
      }
      fs.rmSync(path.join(out, 'meta.json'), { force: true });
      try { onStage?.('render'); } catch { /* 同上 */ }
    }
    const res = await run({ plan: false });
    if (!res.ok) return res;
    const mp4 = findFile(path.join(work, 'media'), 'Lesson.mp4');
    if (!mp4) return { ok: false, error: 'Manim finished but produced no video. Make sure construct() plays at least one animation.' };
    const { says, layout, ...meta } = readMeta();
    if (voice && !says.some(x => x.voiced)) { voice = null; voiceFailed = true; voiceError = 'the scene found none of the spoken lines'; }
    const size = fs.statSync(mp4).size;
    const problems = [];
    if (meta.chapters.length < VIDEO_LIMITS.chapters[0]) problems.push(`the video has ${meta.chapters.length} chapter(s); call self.chapter("title") at the start of each part (${VIDEO_LIMITS.chapters[0]}-${VIDEO_LIMITS.chapters[1]} parts)`);
    if (meta.duration < VIDEO_LIMITS.seconds[0]) problems.push(`the video is only ${Math.round(meta.duration)} seconds long; aim for 60-120 seconds (more self.say() lines, and self.hold() after each one)`);
    if (meta.duration > VIDEO_LIMITS.seconds[1]) problems.push(`the video is ${Math.round(meta.duration)} seconds long; keep it under ${VIDEO_LIMITS.seconds[1]} seconds (aim for 60-120)`);
    if (!meta.captions.length) problems.push('the video has no narration; call self.say("...") in every chapter');
    if (layout.length) problems.push(`text collides on screen: ${layout.join('; ')}. Keep each text clear of the others (place it with next_to / arrange and a buff, split a long note into two lines, or scale_to_fit_width to the space it has), inside the screen and above the bottom strip`);
    if (size > VIDEO_LIMITS.bytes) problems.push(`the video file is too large (${Math.round(size / 1e6)} MB); make it shorter or simpler`);
    if (problems.length) return { ok: false, error: 'Rendered, but not saved: ' + problems.join('; ') + '.' };
    // 搬进学习文件夹：先写成临时名字再改名，页面不会读到写了一半的文件
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `${name}.mp4`), tmp = `${dest}.tmp-${process.pid}`;
    fs.copyFileSync(mp4, tmp);
    fs.renameSync(tmp, dest);
    fs.writeFileSync(path.join(dir, `${name}.py`), code);
    const framesDir = path.join(dir, `${name}.frames`);
    fs.rmSync(framesDir, { recursive: true, force: true });
    const frames = fs.readdirSync(out).filter(f => /^frame-\d+-chapter-\d+\.png$/.test(f)).sort();
    if (frames.length) { fs.mkdirSync(framesDir, { recursive: true }); for (const f of frames) fs.copyFileSync(path.join(out, f), path.join(framesDir, f)); }
    return { ok: true, meta, voice, voiceFailed, ...(voiceFailed ? { voiceError } : {}), bytes: size, frames: frames.map(f => path.join(framesDir, f)) };
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

/** 给 app.js 用的一组函数（app.js 不直接依赖 Node）。 */
export const video = { detect: detectVideo, narration: detectNarration, check: checkScript, render: renderVideo, toVtt, limits: VIDEO_LIMITS };
