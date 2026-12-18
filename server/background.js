// 后台运行：页面上有请求在排队、又没有终端里的 /learn 会话时，由服务自己在后台启动一个 AI 工具
// （Claude Code 或 Codex，无界面；见 agents.js）把队列处理掉，空闲一会儿之后让它退出。
//
// 几条规矩：
//   - 同一时间只有一个后台进程；
//   - 终端里的 /learn 会话永远优先：它一出现，后台进程做完手上的事件就退出；
//   - 只用那个 AI 工具自己的订阅登录，启动子进程前把会切到 API Key 计费的环境变量都去掉；
//   - 启动失败（没装、没登录、额度用完、中途退出）时事件放回队列，在页面上说明原因，并且退避重试，不会连续重启。
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toolsFor } from './tools.js';
import { nowIso, isBg } from './util.js';
import { AGENTS, agentMessage, childEnv, cleanModel, hasCommand } from './agents.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export { isBg, childEnv };

const OUT_MAX = 20_000;   // 子进程输出留最后这么多字，出错时拿来判断原因

/** 把一路输出切成整行交给 onLine。超长的一行（多半是工具结果）整行丢掉，免得半截内容被当成一行。 */
function lineReader(onLine) {
  let part = '', over = false;
  const read = d => {
    part += d;
    for (let i; (i = part.indexOf('\n')) >= 0;) {
      const line = part.slice(0, i);
      part = part.slice(i + 1);
      if (!over) onLine(line);
      over = false;
    }
    if (part.length > OUT_MAX) { part = ''; over = true; }
  };
  read.flush = () => { if (part && !over) onLine(part); part = ''; };
  return read;
}

const num = (name, d) => { const v = Number(process.env[name]); return Number.isFinite(v) && process.env[name] !== undefined && process.env[name] !== '' ? v : d; };

export class Background {
  constructor(app) {
    this.app = app;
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
    this.plain = new Set();   // 学习者自己设的默认模型用不了的 AI 工具：改用它自带的默认模型
    this.used = new Map();    // 「AI 工具 + 选单上选的」→ 上次实际用的模型 id
    this.catalogs = {};       // AI 工具 → { list, at, loading }：后台取到的模型列表
    this.probing = false;     // 正在问 AI 工具它的「默认」是哪个模型
    this.probed = new Map();  // AI 工具 → 问到的「默认」模型 id（只是问到的，不算用过）
    this.probeAfter = 0;
    this.seq = 0;
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { this.log(`tick error: ${e.message}`); } }, Math.max(50, Math.min(1000, this.graceMs / 2)));
    this.timer.unref?.();
    process.on('exit', () => { try { this.run?.child.kill(); } catch { /* 已经退出 */ } });
  }
  /** 设置里选的 AI 工具；没选过就用这台电脑上装了的第一个。 */
  agent() {
    const id = this.app.store.config().background?.agent;
    return (Object.hasOwn(AGENTS, id || '') && AGENTS[id]) || Object.values(AGENTS).find(a => this.installed(a)) || AGENTS.claude;
  }
  /** 设置里给这个 AI 工具选的模型，空字符串是默认。 */
  model(agent = this.agent()) { return cleanModel(this.app.store.config().background?.models?.[agent.id]) || ''; }
  command(agent) {
    const own = agent.id === 'claude' ? this.app.store.config().background?.command : '';   // 老设置：claude 命令的位置
    return process.env[agent.cmdEnv] || own || agent.cmd;
  }
  /** 装没装。页面状态每次都会问到，所以记一分钟。 */
  installed(agent) {
    const cmd = this.command(agent), c = (this._found ||= {})[cmd];
    if (c && Date.now() - c.at < 60_000) return c.ok;
    const ok = hasCommand(cmd);
    this._found[cmd] = { ok, at: Date.now() };
    return ok;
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
  /** 模型选单的选项（不含「默认」和「自定义…」）。有 catalog 的工具，在后台隔一阵取一次最新的。 */
  models(agent) {
    const c = (this.catalogs[agent.id] ||= { list: null, at: 0, loading: false });
    if (agent.catalog && this.enabled && !c.loading && Date.now() - c.at > 10 * 60_000 && this.installed(agent)) this.fetchCatalog(agent, c);
    if (c.list) return c.list;
    try { return agent.models?.({ env: childEnv() }) || []; } catch { return []; }
  }
  fetchCatalog(agent, c) {
    c.loading = true;
    c.at = Date.now();
    execFile(this.command(agent), agent.catalog.args, { env: childEnv(), timeout: 15_000, maxBuffer: 16 << 20 }, (err, stdout) => {
      c.loading = false;
      let list = null;
      if (!err) { try { list = agent.catalog.parse(stdout); } catch { /* 输出格式变了：用 models() 的 */ } }
      if (!list) return this.log(`${agent.id}: could not list models (${err ? err.message.split('\n')[0] : 'unreadable output'})`);
      if (JSON.stringify(list) !== JSON.stringify(c.list)) { c.list = list; this.app.changed(); }
    });
  }
  /** 「默认」是哪个模型还不知道、而这个 AI 工具能问（probe）：启动它一下，读到模型就停。没问到的话半小时内不再问。 */
  probeDefault(agent) {
    const key = `${agent.id}\n`;
    if (!agent.probe || this.used.has(key) || this.probed.has(agent.id) || this.probing || this.run || !this.enabled || Date.now() < this.probeAfter || !this.installed(agent)) return;
    const cmd = this.command(agent), env = childEnv(), root = this.app.store.root;
    if (agent.precheck({ root, cmd, env, model: '' })) return;   // 会按 API 计费、没登录等：真启动时再报
    this.probing = true;
    this.probeAfter = Date.now() + 30 * 60_000;
    let child = null, timer = null;
    const done = () => {
      if (!this.probing) return;
      this.probing = false;
      clearTimeout(timer);
      try { child?.kill('SIGKILL'); } catch { /* 已经退出 */ }
    };
    const read = lineReader(line => {
      const m = agent.reported?.(line);
      if (!m || !cleanModel(m)) return;
      if (!this.probed.has(agent.id)) { this.probed.set(agent.id, m); this.log(`${agent.id}: the default model is ${m}`); this.app.changed(); }
      done();
    });
    try { child = spawn(cmd, agent.probe().args, { cwd: root, env, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { this.probing = false; return; }
    child.stdout.on('data', read);
    child.on('error', done);
    child.on('exit', done);
    timer = setTimeout(done, 20_000);
    timer.unref?.();
  }
  /** 模型 id 在页面上叫什么：列表里有就用列表的名字，没有就让 AI 工具起一个好读的。 */
  label(agent, id) {
    const hit = this.models(agent).find(m => m.id.toLowerCase() === id.toLowerCase());
    return hit ? hit.label : agent.pretty?.(id) || id;
  }
  /** 选单上的这一项（空字符串是「默认」）实际用的是哪个模型 id：正在跑的进程报的，或者上次记下的；还没跑过就是空。 */
  usedModel(agent, choice) {
    const r = this.run;
    return (r && r.agent === agent && r.model === choice && r.actual) || this.used.get(`${agent.id}\n${choice}`) || '';
  }
  info() {
    const agent = this.agent(), model = this.model(agent), actualId = this.usedModel(agent, model);
    const label = id => (id ? this.label(agent, id) : '');
    this.probeDefault(agent);
    return {
      agent: agent.id, model,
      models: this.models(agent),
      defaultModel: label(this.usedModel(agent, '') || this.probed.get(agent.id) || agent.defaultModel?.({ env: childEnv() }) || ''),   // 「默认」是哪个：跑过就用跑出来的，没跑过看它自己的设置；都不知道就是空
      actual: actualId ? { id: actualId, label: label(actualId) } : null,   // 选的这一项真正跑起来用的是哪个模型
      agents: Object.values(AGENTS).map(a => ({ id: a.id, label: a.label, installed: this.installed(a) })),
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
    if (this.switched(r)) return 'switched';
    if (this.app.terminalAttached()) return 'terminal';
    if (r.handled >= this.maxEvents) return 'recycle';
    return null;
  }
  /** 正在跑的进程，是不是已经不是设置里选的那个 AI 工具和模型了。 */
  switched(r) { const a = this.agent(); return r.agent !== a || r.model !== this.model(a); }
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
  reset() { this.plain.clear(); this.failures = 0; this.retryAt = 0; this.error = null; this.app.changed(); }

  /** 学习者在页面上换 AI 工具或模型：返回要写进设置的部分，不合法就返回 null。 */
  choose(cfg, { agent, model }) {
    const id = agent ?? this.agent().id, m = model === undefined ? undefined : cleanModel(model);
    if (!Object.hasOwn(AGENTS, id) || m === null) return null;
    return { agent: id, ...(m === undefined ? {} : { models: { ...(cfg.models || {}), [id]: m } }) };
  }

  // ----- 定时检查 -----
  tick() {
    const app = this.app, now = Date.now(), r = this.run;
    if (r) {
      const holds = app.events.some(e => e.status === 'processing' && e.agentId === r.id);
      if (r.shutdownAt && now - r.shutdownAt > this.killAfterMs && !holds) this.kill(r);            // 让它停了却不走
      else if (!r.connected && now - r.startedAt > this.startTimeoutMs) { r.fail = 'timeout'; this.kill(r); }
      else if (holds && now - Math.max(app.seen[r.id] || 0, r.startedAt) > this.stallMs) { r.fail = 'crash'; this.kill(r); }
      else if (!r.shutdownAt && (!this.enabled || this.switched(r) || app.terminalAttached())) app.yieldBackground(!this.enabled ? 'disabled' : this.switched(r) ? 'switched' : 'terminal');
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
  // 先用这份程序自带的技能：学习文件夹和主目录里的副本是 init / install 时复制的，程序升级后可能还是旧的
  // （旧副本里可能根本没有做视频那一节，后台进程就会照着空白去写）。自带的那份读不到时才用副本。
  skillText() {
    const dirs = [this.app.store.root, os.homedir()].flatMap(d => [path.join(d, '.claude'), path.join(d, '.agents')]);
    const candidates = [path.join(HERE, '..', 'templates', 'skill', 'SKILL.md'), ...dirs.map(d => path.join(d, 'skills', 'learn', 'SKILL.md'))];
    for (const f of candidates) {
      try { return fs.readFileSync(f, 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '').replaceAll('{{FOLO}}', 'folo'); } catch { /* 试下一个 */ }
    }
    return '';
  }
  prompt() {
    return [
      'You are Folo\'s BACKGROUND agent. The study service started you automatically because the learner did something in the study page while no terminal session was attached. Nobody is watching this terminal and nobody can answer questions here.',
      'Follow the /learn skill below, with the changes described in its "Running in the background" section. In short: skip the whole start-up part (do not ask where data is stored, do not open or start anything, do not write a greeting), use only the folo MCP tools (they may be listed as mcp__folo__*, folo_*, or just under their own names), and go straight into the event loop: wait_for_event → handle the event → wait_for_event. Whenever wait_for_event returns {"type":"shutdown"}, stop at once: no more tool calls, reply with the single word "done". wait_for_event can block for several minutes; that is normal, so keep waiting for its result instead of ending your turn or calling it a second time.',
      '<skill>', this.skillText(), '</skill>',
    ].join('\n\n');
  }
  start() {
    const app = this.app;
    const agent = this.agent(), model = this.model(agent), cmd = this.command(agent), env = childEnv(), root = app.store.root;
    const no = agent.precheck({ root, cmd, env, model });
    if (no) { this.log(`not starting ${agent.id}: ${no.why}`); return this.failed(no.kind, [], agent, model); }
    const id = `bg-${++this.seq}-${Date.now().toString(36)}`;
    const port = Number(new URL(app.url).port);
    const mcp = { command: process.execPath, args: [path.join(HERE, 'index.js'), '--workspace', root, '--port', String(port)], env: { FOLO_AGENT_ID: id } };
    const tools = toolsFor(app, { background: true }).map(t => t.name);
    const { args, stdin, model: passed } = agent.launch({ prompt: this.prompt(), mcp, tools, model, env, root, plain: this.plain.has(agent.id), runtimeDir: app.store.p('.folo') });
    const r = this.run = { id, agent, model, actual: passed || '', startedAt: Date.now(), connected: false, handled: 0, out: [], outLen: 0 };
    if (passed) this.used.set(`${agent.id}\n${model}`, passed);
    this.log(`${id} starting: ${cmd}${model ? ` (model ${model})` : ''}`);
    try {
      r.child = spawn(cmd, args, { cwd: root, env: { ...env, FOLO_AGENT_ID: id }, stdio: [stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    } catch (e) { r.spawnError = e; r.child = { kill() {} }; setImmediate(() => this.onExit(r, null, null)); app.changed(); return; }
    const keep = line => {
      r.out.push(line);
      r.outLen += line.length + 1;
      while (r.outLen > OUT_MAX && r.out.length > 1) r.outLen -= r.out.shift().length + 1;
    };
    const fromOut = line => {
      keep(line);
      const m = !r.reported && agent.reported?.(line);
      if (m && cleanModel(m)) {
        r.reported = true;
        r.actual = m;
        this.used.set(`${agent.id}\n${model}`, m);
        this.log(`${id} model: ${m}`);
        app.changed();
      }
    };
    r.readers = [lineReader(fromOut), lineReader(keep)];
    if (stdin) { r.child.stdin.on('error', () => { /* 进程没起来：下面的 error / exit 会处理 */ }); r.child.stdin.end(stdin); }
    r.child.stdout.on('data', r.readers[0]);
    r.child.stderr.on('data', r.readers[1]);
    r.child.on('error', e => { r.spawnError = e; this.onExit(r, null, null); });   // 命令不存在时只有 error，没有 exit
    r.child.on('exit', (code, sig) => this.onExit(r, code, sig));
    app.changed();
  }
  onExit(r, code, sig) {
    if (r.done) return;
    r.done = true;
    if (this.run === r) this.run = null;
    const held = [...(r.dropped || []), ...this.app.releaseBackground(r.id)];
    for (const read of r.readers || []) read.flush();
    const said = r.agent.errorText(r.out.join('\n'));
    this.log(`${r.id} exited code=${code} signal=${sig} handled=${r.handled} held=${held.length}${r.spawnError ? ` error=${r.spawnError.message}` : ''}${said ? `\n  output: ${said.slice(-600).replace(/\s+/g, ' ')}` : ''}`);
    let kind = r.fail || null;
    if (r.spawnError) kind = r.spawnError.code === 'ENOENT' ? 'missing' : 'crash';
    else if (!kind && (!r.shutdownAt || held.length)) {
      // 不是我们让它停的，或者停的时候手上还有没做完的事件
      if (r.agent.loginRe.test(said)) kind = 'login';
      else if (r.agent.limitRe.test(said)) kind = 'limit';
      else if (r.agent.modelRe.test(said)) kind = 'model';
      else if (code !== 0 || held.length || !r.handled) kind = 'crash';
    }
    if (kind === 'model' && !r.model && !this.plain.has(r.agent.id)) {
      this.plain.add(r.agent.id);   // 马上再试一次（下一次 tick），不算失败
      this.log(`${r.agent.id}: the default model in its own settings does not work; using the built-in default`);
      this.app.changed();
    } else if (kind) this.failed(kind, held, r.agent, r.model);
    else this.app.changed();
  }
  failed(kind, held, agent, model) {
    this.failures++;
    let wait = Math.min(30 * 60_000, this.backoffMs * 2 ** (this.failures - 1));
    if (kind !== 'crash' && kind !== 'timeout') wait = Math.max(wait, this.backoffMs * 20);   // 这几种要等学习者处理或额度恢复，重试得更慢
    this.retryAt = Date.now() + wait;
    this.error = { kind, message: agentMessage(agent, kind, { model }), at: nowIso() };
    this.log(`failure #${this.failures} (${kind}); next try in ${Math.round(wait / 1000)}s`);
    // 同一个事件让后台进程连着失败三次，就不再重试它，免得整个队列被它卡住
    for (const e of held) {
      e.bgFails = (e.bgFails || 0) + 1;
      if (e.bgFails >= 3 && e.status === 'pending') this.app.finishEvent(e, false, '后台连续三次没能完成这个请求');
    }
    this.app.saveEvents();
    this.app.changed();
  }
}
