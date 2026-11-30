#!/usr/bin/env node
// folo 命令行：
//   folo init [目录]    把一个文件夹初始化成学习工作区（写入 .mcp.json、/learn 技能等）
//   folo serve [目录]   只启动浏览器界面（不带 Agent；Claude Code 之后可以附着上来）
//   folo demo [目录]    用内置的模拟 Agent 体验完整流程（不需要 Claude）
//   folo install        安装程序和全局的 /learn 技能：之后在任何 Claude Code 会话里都能输入 /learn
//   folo where          查看学习数据存放在哪里（还没设置时，技能会先问用户）
//   folo setup <目录>   设置学习数据的存放位置
//   folo call <工具> [JSON]   通过命令行调用 Agent 工具（没有 MCP 的会话用这个；JSON 也可以从标准输入传入）
//   folo open           用默认浏览器打开学习页面，并打印网址
//   folo voice          查看语音输入是否可用，以及怎么启用
//   folo stop           停止后台运行的服务
//   folo export [文件]  把所有主题导出成一个文件（备份，或者搬到另一台电脑）
//   folo import <文件>  把导出的文件放回学习文件夹（已有的同名主题会先进回收站）
//
// 一条命令安装：npx github:ZezhongLi/folo init ~/my-studies
//   通过 npx 运行时，程序在一个随时会被清理的缓存目录里，所以 init 会先把程序复制到
//   固定位置（默认 ~/.folo/app，可用环境变量 FOLO_HOME 修改），再让学习文件夹的配置指向那里。
//   从 git clone 下来的目录直接运行时则原地使用；加 --install 可以强制复制。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_DIR = process.env.FOLO_HOME ? path.resolve(process.env.FOLO_HOME) : path.join(os.homedir(), '.folo', 'app');
const TRANSIENT = /[\\/](_npx|node_modules)[\\/]/.test(SRC);   // 在 npx 缓存或 node_modules 里运行
const [cmd, ...rest] = process.argv.slice(2);
const dirArg = rest.find(a => !a.startsWith('--'));
const WANT_INSTALL = rest.includes('--install');
const flags = rest.filter(a => a.startsWith('--') && a !== '--install');
const SHIPPED = ['bin', 'server', 'web', 'templates', 'package.json', 'README.md'];
let HOME = SRC;
let SERVER = path.join(HOME, 'server', 'index.js');

/** 把程序复制到固定位置，返回那个位置。重复执行就是升级。 */
function installApp() {
  if (SRC !== APP_DIR) {
    const tmp = `${APP_DIR}.new-${process.pid}`;
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    for (const item of SHIPPED) if (fs.existsSync(path.join(SRC, item))) fs.cpSync(path.join(SRC, item), path.join(tmp, item), { recursive: true });
    fs.rmSync(APP_DIR, { recursive: true, force: true });
    fs.renameSync(tmp, APP_DIR);
  }
  HOME = APP_DIR;
  SERVER = path.join(HOME, 'server', 'index.js');
  return APP_DIR;
}

function writeIfChanged(file, content, { keep = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) {
    if (fs.readFileSync(file, 'utf8') === content) return 'unchanged';
    if (keep) return 'kept';
  }
  fs.writeFileSync(file, content);
  return 'written';
}
function mergeJson(file, patch) {
  let cur = {};
  try { cur = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* 新文件 */ }
  const out = patch(cur);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
}

function init(dir, { quiet = false } = {}) {
  const ws = path.resolve(expand(dir || '.'));
  const installed = TRANSIENT || WANT_INSTALL ? installApp() : null;
  fs.mkdirSync(ws, { recursive: true });
  const OLD = 'learn' + 'loop';   // 改名之前的名字，初始化时顺手清理掉
  for (const [from, to] of [[OLD + '.json', 'folo.json'], ['.' + OLD, '.folo']]) {
    if (fs.existsSync(path.join(ws, from)) && !fs.existsSync(path.join(ws, to))) fs.renameSync(path.join(ws, from), path.join(ws, to));
  }
  mergeJson(path.join(ws, '.mcp.json'), c => { const { [OLD]: _old, ...servers } = c.mcpServers || {}; return ({ ...c, mcpServers: { ...servers, folo: { command: 'node', args: [SERVER, '--workspace', ws] } } }); });
  mergeJson(path.join(ws, '.claude', 'settings.json'), c => {
    const allow = new Set([...(c.permissions?.allow || []).filter(x => x !== 'mcp__' + OLD), 'mcp__folo', 'Bash(open http://127.0.0.1:*)', 'Bash(python3:*)']);
    return { ...c, enableAllProjectMcpServers: true, permissions: { ...(c.permissions || {}), allow: [...allow] }, env: { ...(c.env || {}), MCP_TOOL_TIMEOUT: '900000' } };
  });
  writeIfChanged(path.join(ws, '.claude', 'skills', 'learn', 'SKILL.md'), fs.readFileSync(path.join(HOME, 'templates', 'skill', 'SKILL.md'), 'utf8').replaceAll('{{FOLO}}', `node "${path.join(HOME, 'bin', 'folo.js')}"`));
  writeIfChanged(path.join(ws, 'CLAUDE.md'), fs.readFileSync(path.join(HOME, 'templates', 'CLAUDE.md'), 'utf8'), { keep: true });
  if (fs.existsSync(path.join(ws, '.gitignore')) && fs.readFileSync(path.join(ws, '.gitignore'), 'utf8') === '.' + OLD + '/\n') fs.rmSync(path.join(ws, '.gitignore'));
  writeIfChanged(path.join(ws, '.gitignore'), '.folo/\n', { keep: true });
  if (!fs.existsSync(path.join(ws, 'folo.json'))) fs.writeFileSync(path.join(ws, 'folo.json'), JSON.stringify({ version: 1, currentTopic: null, port: 4317, uiLanguage: 'zh' }, null, 2) + '\n');
  if (quiet) return ws;
  if (installed) console.log(`Folo installed to: ${installed}`);
  console.log(`Study folder ready: ${ws}\n\nTo start:\n  cd "${ws}"\n  claude\n  then type /learn\n\nTo upgrade, or after moving this folder: run the same init command again. Study data is not touched.`);
}
function run(dir, extra) {
  const ws = path.resolve(expand(dir || '.'));
  const child = spawn(process.execPath, [SERVER, '--workspace', ws, '--http-only', ...extra, ...flags], { stdio: 'inherit' });
  child.on('exit', code => process.exit(code ?? 0));
}

// ---------- 全局技能：安装、首次设置、命令行调用工具 ----------
function expand(p) { return p === '~' || p.startsWith('~/') ? path.join(os.homedir(), p.slice(1)) : p; }
const CONFIG = process.env.FOLO_CONFIG ? path.resolve(process.env.FOLO_CONFIG) : path.join(os.homedir(), '.folo', 'config.json');
const SKILLS_DIR = process.env.FOLO_SKILLS_DIR ? path.resolve(process.env.FOLO_SKILLS_DIR) : path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'skills');
const readConfig = () => { try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { return {}; } };
const isWorkspace = d => fs.existsSync(path.join(d, 'folo.json'));
const out = obj => console.log(JSON.stringify(obj, null, 2));

/** 这次调用用哪个学习文件夹：--workspace 参数 > 当前目录本身就是学习文件夹 > 全局设置 */
function resolveWorkspace() {
  const i = rest.indexOf('--workspace');
  if (i >= 0 && rest[i + 1]) return path.resolve(expand(rest[i + 1]));
  if (isWorkspace(process.cwd())) return process.cwd();
  const w = readConfig().workspace;
  return w && fs.existsSync(w) ? w : null;
}
/** 在常见位置找找有没有已经存在的学习文件夹，首次设置时可以直接选 */
function findExisting() {
  // 「随学」是早期版本的默认文件夹名，仍然要找得到
  const roots = ['Folo', 'folo', '随学'].flatMap(n => [path.join(os.homedir(), 'Documents', n), path.join(os.homedir(), n)]);
  const found = [], seen = new Set();
  for (const r of roots) {
    if (!fs.existsSync(r)) continue;
    const st = fs.statSync(r), id = `${st.dev}:${st.ino}`;   // 不区分大小写的磁盘上 Folo 和 folo 是同一个文件夹
    if (seen.has(id)) continue;
    seen.add(id);
    if (isWorkspace(r)) found.push(r);
    try { for (const d of fs.readdirSync(r, { withFileTypes: true })) if (d.isDirectory() && !d.name.startsWith('.') && isWorkspace(path.join(r, d.name))) found.push(path.join(r, d.name)); } catch { /* 读不了就跳过 */ }
  }
  return found.filter(d => fs.existsSync(path.join(d, 'topics')) || true).filter(d => !/demo/i.test(path.basename(d)));
}
function where() {
  const ws = resolveWorkspace();
  if (ws) return out({ configured: true, workspace: ws });
  out({ configured: false, existing: findExisting(), suggested: path.join(os.homedir(), 'Documents', 'Folo'), next: 'Ask the learner where to keep their study data, then run: folo setup <folder>' });
}
function setup(dir) {
  if (!dir) { console.error('Usage: folo setup <folder>'); process.exit(1); }
  const ws = init(dir, { quiet: true });
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true });
  fs.writeFileSync(CONFIG, JSON.stringify({ ...readConfig(), workspace: ws }, null, 2) + '\n');
  out({ configured: true, workspace: ws, hasData: fs.existsSync(path.join(ws, 'topics')) });
}
function installGlobal() {
  const app = TRANSIENT || WANT_INSTALL || SRC !== APP_DIR && !fs.existsSync(path.join(SRC, '.git')) ? installApp() : SRC;
  let skill = fs.readFileSync(path.join(HOME, 'templates', 'skill', 'SKILL.md'), 'utf8').replaceAll('{{FOLO}}', `node "${path.join(HOME, 'bin', 'folo.js')}"`);
  const dest = path.join(SKILLS_DIR, 'learn', 'SKILL.md');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, skill);
  console.log(`Folo is installed.\n  Program: ${app}\n  Skill: ${dest}\n\nType /learn in any Claude Code session (the command line or the Code tab of the desktop app) to start.\nThe first time, Claude asks where to keep your study data.\n\nTo upgrade: run the same install command again.`);
}

async function ping(port) {
  try { const r = await fetch(`http://127.0.0.1:${port}/api/ping`, { signal: AbortSignal.timeout(1200) }); return r.ok ? await r.json() : null; } catch { return null; }
}
async function findServer(ws) {
  let base = 4317;
  try { base = Number(JSON.parse(fs.readFileSync(path.join(ws, 'folo.json'), 'utf8')).port) || 4317; } catch { /* 用默认端口 */ }
  for (let port = base; port < base + 20; port++) {
    const p = await ping(port);
    if (p?.app === 'folo' && path.resolve(p.workspace) === ws) return { url: `http://127.0.0.1:${port}`, pid: p.pid };
  }
  return null;
}
async function ensureServer(ws) {
  let s = await findServer(ws);
  if (s) return s;
  const child = spawn(process.execPath, [SERVER, '--workspace', ws, '--http-only'], { detached: true, stdio: 'ignore' });
  child.unref();
  for (let i = 0; i < 60 && !s; i++) { await new Promise(r => setTimeout(r, 150)); s = await findServer(ws); }
  if (!s) throw new Error('Could not start the Folo service');
  return s;
}
async function readStdin() {
  if (process.stdin.isTTY) return '';
  let text = ''; for await (const c of process.stdin) text += c;
  return text;
}
async function call() {
  const positional = rest.filter((a, i) => !a.startsWith('--') && rest[i - 1] !== '--workspace');
  const tool = positional[0];
  if (!tool) { console.error('Usage: folo call <tool> [JSON arguments]'); process.exit(1); }
  const ws = resolveWorkspace();
  if (!ws) { out({ error: 'not_configured', next: 'Run "folo where", ask the learner where to keep their study data, then "folo setup <folder>".' }); process.exit(2); }
  const raw = (positional[1] ?? await readStdin()).trim();
  let args = {};
  if (raw) { try { args = JSON.parse(raw); } catch (e) { out({ error: 'invalid_json', message: e.message }); process.exit(1); } }
  const server = await ensureServer(ws);
  const ac = new AbortController();
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { ac.abort(); process.exit(130); });
  const r = await fetch(`${server.url}/agent/call`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tool, args, agentId: 'cli' }), signal: ac.signal });
  const j = await r.json();
  if (!j.ok) { out({ error: j.error }); process.exit(1); }
  out(j.result);
}
/** 打开学习页面：确保服务在运行，用系统默认浏览器打开，并把网址打印出来。 */
async function openUi() {
  const ws = resolveWorkspace();
  if (!ws) { out({ error: 'not_configured', next: 'Run "folo where", ask the learner where to keep their study data, then "folo setup <folder>".' }); process.exit(2); }
  const server = await ensureServer(ws);
  let opened = false;
  if (!process.env.FOLO_NO_OPEN) {
    const [bin, args] = process.platform === 'darwin' ? ['open', [server.url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', server.url]] : ['xdg-open', [server.url]];
    opened = await new Promise(resolve => {
      const c = spawn(bin, args, { stdio: 'ignore', detached: true });
      c.on('error', () => resolve(false));
      c.on('exit', code => resolve(code === 0));
      setTimeout(() => resolve(true), 1500);
      c.unref();
    });
  }
  out({ url: server.url, opened, tell_user: `Study page: ${server.url}` });
}
/** 语音输入的状态：有没有找到本地 Whisper 和模型；没有的话告诉用户怎么装。 */
async function voiceStatus() {
  const { detectVoice } = await import(path.join(HOME, 'server', 'voice.js'));
  const v = detectVoice(process.env, { fresh: true });
  if (v.available) {
    console.log(`Voice input: available\n  Engine: ${v.engine}\n  Program: ${v.bin}\n  Model: ${v.model}\n\nA microphone button appears in the input boxes of the study page. If the page is already open, restart the service (folo stop, then /learn again) and refresh the page.`);
    return;
  }
  const off = /^(off|0|false)$/i.test(process.env.FOLO_VOICE || '');
  console.log(off ? 'Voice input: switched off (environment variable FOLO_VOICE=off).' : `Voice input: not available. No local Whisper command-line tool with a downloaded model was found.

To enable it on macOS (whisper.cpp is recommended):
  1. Install the command-line tool:
       brew install whisper-cpp
  2. Put a model in ~/.folo/models/ (any one; skip this if another dictation app already downloaded a ggml model):
       mkdir -p ~/.folo/models
       curl -L -o ~/.folo/models/ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
     (about 550 MB. For something smaller and faster use ggml-small.bin, about 470 MB, or ggml-base.bin, about 140 MB.)
  3. Run folo voice again to confirm, then restart the service and refresh the study page.

See "Voice input" in the README for details.`);
}
async function stop() {
  const ws = resolveWorkspace();
  const s = ws && await findServer(ws);
  if (!s) return console.log('No Folo service is running.');
  try { process.kill(s.pid); console.log(`Stopped (${s.url}).`); } catch (e) { console.error('Could not stop it: ' + e.message); process.exit(1); }
}

// ---------- 导出和导入 ----------
const positionals = () => rest.filter((a, i) => !a.startsWith('--') && rest[i - 1] !== '--workspace');
async function openStore() {
  const ws = resolveWorkspace();
  if (!ws) { console.error('No study folder is set. Run folo setup <folder> first, or add --workspace <folder>.'); process.exit(1); }
  const { Store } = await import(path.join(HOME, 'server', 'store.js'));
  return { ws, store: new Store(ws, fs), bundle: await import(path.join(HOME, 'server', 'bundle.js')) };
}
async function exportData() {
  const { ws, store, bundle } = await openStore();
  const b = bundle.exportBundle(store);
  if (!b.topics.length) { console.error(`There are no topics in the study folder yet: ${ws}`); process.exit(1); }
  const file = path.resolve(expand(positionals()[0] || `folo-export-${new Date().toISOString().slice(0, 10)}.json`));
  fs.writeFileSync(file, JSON.stringify(b));
  console.log(`Exported ${b.topics.length} topic(s), ${Object.keys(b.files).length} file(s): ${file}\n${b.topics.map(t => `  - ${t.title}`).join('\n')}`);
}
async function importData() {
  const file = positionals()[0];
  if (!file) { console.error('Usage: folo import <exported file>'); process.exit(1); }
  const { ws, store, bundle } = await openStore();
  let data;
  try { data = JSON.parse(fs.readFileSync(path.resolve(expand(file)), 'utf8')); } catch (e) { console.error(`Cannot read this file: ${e.message}`); process.exit(1); }
  let r;
  try { r = bundle.importBundle(store, data, { fileBytes: 50_000_000 }); } catch (e) { console.error(e.message); process.exit(1); }
  console.log(`Imported into ${ws}:\n${r.imported.map(t => `  - ${t.title}${t.replaced ? ' (the existing topic with the same name was moved to .trash/)' : ''}`).join('\n')}`);
  if (r.skipped.length) console.log(`\nSkipped ${r.skipped.length} file(s):\n${r.skipped.slice(0, 20).map(x => `  - ${x.path}: ${x.reason}`).join('\n')}`);
  console.log('\nIf the page is open, refresh it to see them.');
}

if (cmd === 'init') init(dirArg);
else if (cmd === 'serve') run(dirArg, []);
else if (cmd === 'demo') run(dirArg || (TRANSIENT ? path.join(os.homedir(), '.folo', 'demo-workspace') : path.join(HOME, '.demo-workspace')), ['--demo']);
else if (cmd === 'install') installGlobal();
else if (cmd === 'where') where();
else if (cmd === 'setup') setup(dirArg);
else if (cmd === 'call') await call();
else if (cmd === 'open') await openUi();
else if (cmd === 'voice') await voiceStatus();
else if (cmd === 'stop') await stop();
else if (cmd === 'export') await exportData();
else if (cmd === 'import') await importData();
else {
  console.log('Usage:\n  folo install             install the global /learn skill (recommended)\n  folo init [folder]       turn a folder into a study folder\n  folo where               show where your study data is\n  folo setup <folder>      set where your study data is kept\n  folo serve [folder]      start only the browser page\n  folo demo [folder]       try the whole flow with a mock agent (no Claude needed)\n  folo open                open the study page\n  folo voice               check whether voice input is available and how to enable it\n  folo stop                stop the service running in the background\n  folo export [file]       export all topics into one file\n  folo import <file>       put an exported file back into the study folder');
  process.exit(cmd ? 1 : 0);
}
