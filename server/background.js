// 后台 Claude：页面上有请求在排队、又没有终端里的 /learn 会话时，由服务自己在后台启动 Claude Code
// （`claude -p`，无界面）把队列处理掉，空闲一会儿之后让它退出。
//
// 几条规矩：
//   - 同一时间只有一个后台进程；
//   - 终端里的 /learn 会话永远优先：它一出现，后台进程做完手上的事件就退出；
//   - 只用 Claude Code 的登录（订阅），启动子进程前把会切到 API Key 计费的环境变量都去掉；
//   - 启动失败（没装、没登录、额度用完、中途退出）时事件放回队列，在页面上说明原因，并且退避重试，不会连续重启。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toolsFor } from './tools.js';
import { nowIso, isBg } from './util.js';
import { readJson } from './nodefs.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export { isBg };

// Claude Code 文档里的认证优先级：云厂商开关 > ANTHROPIC_AUTH_TOKEN > ANTHROPIC_API_KEY > apiKeyHelper
// > CLAUDE_CODE_OAUTH_TOKEN > profile / federation > /login 的订阅登录。
// -p 模式下只要有 ANTHROPIC_API_KEY 就一定会用它，所以这些都要从子进程的环境里拿掉。
// CLAUDE_CODE_OAUTH_TOKEN 是订阅凭据（claude setup-token），保留。
const BILLING_VARS = [
  'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL',
  'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY',
  'ANTHROPIC_PROFILE', 'ANTHROPIC_FEDERATION_RULE_ID', 'ANTHROPIC_ORGANIZATION_ID',
];
/** 给后台 Claude 用的环境：去掉会改变计费方式的变量，也去掉"我是在另一个 Claude 会话里被启动的"那一类变量。 */
export function childEnv(base = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (BILLING_VARS.includes(k)) continue;
    // 服务如果是从某个 Claude Code 会话里启动的，会继承那个会话的内部变量；后台进程应该像在终端里新开的一样
    if (k !== 'CLAUDE_CODE_OAUTH_TOKEN' && (/^CLAUDE_CODE_/.test(k) || /^CLAUDE_AGENT_SDK_/.test(k) || ['CLAUDECODE', 'CLAUDE_PID', 'CLAUDE_EFFORT', 'AI_AGENT'].includes(k))) continue;
    env[k] = v;
  }
  env.MCP_TOOL_TIMEOUT = '900000';   // wait_for_event 会阻塞几分钟
  return env;
}

export const MSG = {
  missing: '找不到 claude 命令。请先安装 Claude Code，或者在终端里运行 /learn。',
  login: '后台 Claude 没有登录。请在终端里运行 claude，用 /login 登录一次。',
  limit: 'Claude 的用量额度用完了，额度恢复后会自动重试。',
  apikey: 'Claude Code 配置了 API Key，后台运行会按 API 计费，所以没有启动。',
  crash: '后台 Claude 没有处理完就退出了，稍后会自动重试。',
  timeout: '后台 Claude 启动后一直没有响应，稍后会自动重试。',
};
// 这两组文字来自 Claude Code 的错误信息；-p 模式下出错时它会把错误作为结果打印出来
const LOGIN_RE = /not logged in|please run \/login|login expired|authentication_failed|invalid api key|oauth token (has )?expired/i;
const LIMIT_RE = /hit your [a-z ]*limit|usage limit|rate_limit|billing_error|credit balance is too low/i;

const num = (name, d) => { const v = Number(process.env[name]); return Number.isFinite(v) && process.env[name] !== undefined && process.env[name] !== '' ? v : d; };

export class Background {
  constructor(app) {
    this.app = app;
    this.cmd = process.env.FOLO_CLAUDE_CMD || '';
    this.graceMs = num('FOLO_BG_GRACE_MS', 4000);          // 请求排队多久还没人接，才启动后台进程
    // 空闲多久退出。一次启动要几秒；空闲时进程只是阻塞在一次 wait_for_event 上，不花额度。
    // 取 5 分钟：超过 5 分钟提示缓存已经过期，留着旧进程只会让下一个请求带着更长的上下文重新计费，不如重新启动。
    this.idleSec = num('FOLO_BG_IDLE_SEC', 300);
    this.backoffMs = num('FOLO_BG_BACKOFF_MS', 30_000);    // 第一次失败后等多久；之后每次翻倍，最多 30 分钟
    this.startTimeoutMs = num('FOLO_BG_START_TIMEOUT_MS', 120_000);
    this.stallMs = num('FOLO_BG_STALL_MS', 15 * 60_000);   // 拿着一个事件这么久没有任何动静，视为卡死
    this.killAfterMs = num('FOLO_BG_KILL_AFTER_MS', 20_000);
    this.maxEvents = num('FOLO_BG_MAX_EVENTS', 40);        // 一个进程处理这么多事件后换新的，避免上下文越来越长
    this.run = null;
    this.failures = 0;
    this.retryAt = 0;
    this.error = null;
    this.seq = 0;
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { this.log(`tick error: ${e.message}`); } }, Math.max(50, Math.min(1000, this.graceMs / 2)));
    this.timer.unref?.();
    process.on('exit', () => { try { this.run?.child.kill(); } catch { /* 已经退出 */ } });
  }
  get enabled() { return !this.app.opts.demo && !!this.app.store.config().background?.enabled; }
  log(line) {
    try {
      const f = this.app.store.p('.folo', 'background.log');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      if (fs.existsSync(f) && fs.statSync(f).size > 400_000) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').slice(-200_000));
      fs.appendFileSync(f, `${nowIso()} ${line}\n`);
    } catch { /* 写日志失败不影响主流程 */ }
  }

  // ----- 给 App 用的查询 -----
  /** 页面上的状态：没有终端会话时，后台这边算什么。 */
  status(waiting) {
    if (this.run) return waiting ? 'online' : 'busy';
    return this.enabled && !this.error ? 'standby' : 'offline';
  }
  info() {
    return {
      enabled: this.enabled, running: !!this.run, starting: !!this.run && !this.run.connected,
      error: this.error ? { kind: this.error.kind, message: this.error.message } : null,
      retryInSec: this.error && this.retryAt > Date.now() ? Math.ceil((this.retryAt - Date.now()) / 1000) : 0,
    };
  }
  /** 后台进程调 wait_for_event 时：现在是不是该让它停下来。返回原因，或者 null。 */
  stopReason(agentId) {
    const r = this.run;
    if (!r || r.id !== agentId) return 'superseded';
    r.connected = true;
    if (r.shutdownAt) return r.shutdownWhy;
    if (!this.enabled) return 'disabled';
    if (this.app.terminalAttached()) return 'terminal';
    if (r.handled >= this.maxEvents) return 'recycle';
    return null;
  }
  /** 记下"已经让它停"，并返回发给后台进程的结果。 */
  shutdown(agentId, why) {
    const r = this.run;
    if (r && r.id === agentId && !r.shutdownAt) { r.shutdownAt = Date.now(); r.shutdownWhy = why; this.log(`${r.id} told to stop (${why})`); this.app.changed(); }
    return { type: 'shutdown', reason: why, hint: 'Stop now. Do not call wait_for_event or any other tool again; end your turn with the single word "done".' };
  }
  onEventDone(e, ok) {
    const r = this.run;
    if (!r || r.id !== e.agentId) return;
    r.handled++;
    if (ok) { this.failures = 0; if (this.error) { this.error = null; this.retryAt = 0; } }
  }
  /** 后台进程的 MCP 连接先断开了：记下它当时手上的事件，进程退出时一起算。 */
  released(agentId, held) { const r = this.run; if (r && r.id === agentId) r.dropped = [...(r.dropped || []), ...held]; }
  /** 设置改了，或者学习者点了"现在重试"：清掉退避。 */
  reset() { this.failures = 0; this.retryAt = 0; this.error = null; this.app.changed(); }

  // ----- 定时检查 -----
  tick() {
    const app = this.app, now = Date.now(), r = this.run;
    if (r) {
      const holds = app.events.some(e => e.status === 'processing' && e.agentId === r.id);
      if (r.shutdownAt && now - r.shutdownAt > this.killAfterMs && !holds) this.kill(r);            // 让它停了却不走
      else if (!r.connected && now - r.startedAt > this.startTimeoutMs) { r.fail = 'timeout'; this.kill(r); }
      else if (holds && now - Math.max(app.seen[r.id] || 0, r.startedAt) > this.stallMs) { r.fail = 'crash'; this.kill(r); }
      else if (!r.shutdownAt && (!this.enabled || app.terminalAttached())) app.yieldBackground(this.enabled ? 'terminal' : 'disabled');
      return;
    }
    if (!this.enabled) return;
    app.requeueStale(this.stallMs);
    if (now < this.retryAt) return;
    if (app.terminalAttached()) return;
    const first = app.events.find(e => e.status === 'pending');
    if (!first || now - Date.parse(first.createdAt) < this.graceMs) return;
    this.start();
  }
  kill(r) {
    if (r.killed) return;
    r.killed = true;
    this.log(`${r.id} killed${r.fail ? ` (${r.fail})` : ''}`);
    try { r.child.kill('SIGTERM'); } catch { /* 已经退出 */ }
    setTimeout(() => { if (!r.done) { try { r.child.kill('SIGKILL'); } catch { /* 已经退出 */ } } }, 5000).unref?.();
  }

  // ----- 启动 -----
  /** 设置文件里如果配了 API Key，环境变量再干净也会按 API 计费——这种情况不启动。 */
  apiKeyConfigured() {
    const files = [path.join(os.homedir(), '.claude', 'settings.json'), this.app.store.p('.claude', 'settings.json'), this.app.store.p('.claude', 'settings.local.json')];
    for (const f of files) {
      const s = readJson(f, null);
      if (!s || typeof s !== 'object') continue;
      if (s.apiKeyHelper) return `${f}: apiKeyHelper`;
      const bad = Object.keys(s.env || {}).find(k => BILLING_VARS.includes(k));
      if (bad) return `${f}: env.${bad}`;
    }
    return null;
  }
  skillText() {
    const candidates = [this.app.store.p('.claude', 'skills', 'learn', 'SKILL.md'), path.join(os.homedir(), '.claude', 'skills', 'learn', 'SKILL.md'), path.join(HERE, '..', 'templates', 'skill', 'SKILL.md')];
    for (const f of candidates) {
      try { return fs.readFileSync(f, 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '').replaceAll('{{FOLO}}', 'folo'); } catch { /* 试下一个 */ }
    }
    return '';
  }
  prompt() {
    return [
      'You are Folo\'s BACKGROUND agent. The study service started you automatically because the learner did something in the study page while no terminal session was attached. Nobody is watching this terminal and nobody can answer questions here.',
      'Follow the /learn skill below, with the changes described in its "后台运行" section. In short: skip the whole start-up part (do not ask where data is stored, do not open or start anything, do not write a greeting), use only the folo MCP tools (mcp__folo__*), and go straight into the event loop: wait_for_event → handle the event → wait_for_event. Whenever wait_for_event returns {"type":"shutdown"}, stop at once: no more tool calls, reply with the single word "done".',
      '<skill>', this.skillText(), '</skill>',
    ].join('\n\n');
  }
  start() {
    const app = this.app;
    const key = this.apiKeyConfigured();
    if (key) { this.log(`not starting: ${key}`); return this.failed('apikey', []); }
    const id = `bg-${++this.seq}-${Date.now().toString(36)}`;
    const port = Number(new URL(app.url).port);
    const cfg = app.store.p('.folo', 'background-mcp.json');
    fs.mkdirSync(path.dirname(cfg), { recursive: true });
    fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { folo: { command: process.execPath, args: [path.join(HERE, 'index.js'), '--workspace', app.store.root, '--port', String(port)], env: { FOLO_AGENT_ID: id } } } }, null, 2));
    const args = ['-p', this.prompt(), '--mcp-config', cfg, '--strict-mcp-config', '--allowedTools', ...toolsFor(app, { background: true }).map(t => `mcp__folo__${t.name}`), '--output-format', 'json', '--no-session-persistence'];
    const cmd = this.cmd || app.store.config().background?.command || 'claude';
    const r = this.run = { id, startedAt: Date.now(), connected: false, handled: 0, out: '' };
    this.log(`${id} starting: ${cmd}`);
    try {
      r.child = spawn(cmd, args, { cwd: app.store.root, env: { ...childEnv(), FOLO_AGENT_ID: id }, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { r.spawnError = e; r.child = { kill() {} }; setImmediate(() => this.onExit(r, null, null)); app.changed(); return; }
    const keep = d => { r.out = (r.out + d).slice(-8000); };
    r.child.stdout.on('data', keep);
    r.child.stderr.on('data', keep);
    r.child.on('error', e => { r.spawnError = e; this.onExit(r, null, null); });   // 命令不存在时只有 error，没有 exit
    r.child.on('exit', (code, sig) => this.onExit(r, code, sig));
    app.changed();
  }
  onExit(r, code, sig) {
    if (r.done) return;
    r.done = true;
    if (this.run === r) this.run = null;
    const held = [...(r.dropped || []), ...this.app.releaseBackground(r.id)];
    this.log(`${r.id} exited code=${code} signal=${sig} handled=${r.handled} held=${held.length}${r.spawnError ? ` error=${r.spawnError.message}` : ''}${r.out ? `\n  output: ${r.out.slice(-600).replace(/\s+/g, ' ')}` : ''}`);
    let kind = r.fail || null;
    if (r.spawnError) kind = r.spawnError.code === 'ENOENT' ? 'missing' : 'crash';
    else if (!kind && (!r.shutdownAt || held.length)) {
      // 不是我们让它停的，或者停的时候手上还有没做完的事件
      if (LOGIN_RE.test(r.out)) kind = 'login';
      else if (LIMIT_RE.test(r.out)) kind = 'limit';
      else if (code !== 0 || held.length || !r.handled) kind = 'crash';
    }
    if (kind) this.failed(kind, held);
    else this.app.changed();
  }
  failed(kind, held) {
    this.failures++;
    let wait = Math.min(30 * 60_000, this.backoffMs * 2 ** (this.failures - 1));
    if (kind !== 'crash' && kind !== 'timeout') wait = Math.max(wait, this.backoffMs * 20);   // 这几种要等学习者处理或额度恢复，重试得更慢
    this.retryAt = Date.now() + wait;
    this.error = { kind, message: MSG[kind] || MSG.crash, at: nowIso() };
    this.log(`failure #${this.failures} (${kind}); next try in ${Math.round(wait / 1000)}s`);
    // 同一个事件让后台进程连着失败三次，就不再重试它，免得整个队列被它卡住
    for (const e of held) {
      e.bgFails = (e.bgFails || 0) + 1;
      if (e.bgFails >= 3 && e.status === 'pending') this.app.finishEvent(e, false, '后台 Claude 连续三次没能完成这个请求');
    }
    this.app.saveEvents();
    this.app.changed();
  }
}
