#!/usr/bin/env node
// 入口。两种用法：
//   node server/index.js --workspace DIR            由 Claude Code 通过 .mcp.json 启动：stdio 上跑 MCP，同时开 HTTP
//   node server/index.js --workspace DIR --http-only [--demo]   只开 HTTP（--demo 时带一个内置的模拟 Agent）
// 如果端口上已经有同一个工作区的服务在跑，本进程自动变成"代理"，把 Agent 的工具调用转发过去。
import path from 'node:path';
import { App } from './core.js';
import { createHttpServer } from './http.js';
import { startMcp } from './mcp.js';
import { callLocal } from './tools.js';

const argv = process.argv.slice(2);
const flag = n => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const log = (...a) => process.stderr.write(`[folo] ${a.join(' ')}\n`);

const workspace = path.resolve(opt('workspace', process.env.FOLO_WORKSPACE || process.cwd()));
const httpOnly = flag('http-only');
const demo = flag('demo');
const agentId = process.env.FOLO_AGENT_ID || `mcp-${process.pid}`;   // 后台 Claude 启动的 MCP 进程会带上 bg- 开头的 id

async function ping(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/ping`, { signal: AbortSignal.timeout(1500) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onErr = e => { server.off('listening', onOk); reject(e); };
    const onOk = () => { server.off('error', onErr); resolve(); };
    server.once('error', onErr); server.once('listening', onOk);
    server.listen(port, '127.0.0.1');
  });
}

import { readJson } from './nodefs.js';
const basePort = Number(opt('port', process.env.FOLO_PORT || readJson(path.join(workspace, 'folo.json'), {})?.port || 4317));
let proxyUrl = null;
let app = null;

for (let port = basePort; port < basePort + 20 && !proxyUrl; port++) {
  // 先看端口上是不是已经有同一个工作区的服务：有就附着上去，不再自己读写数据文件
  const other = await ping(port);
  if (other?.app === 'folo') {
    if (path.resolve(other.workspace) === workspace) { proxyUrl = `http://127.0.0.1:${port}`; log(`attached to the running server at ${proxyUrl}`); }
    continue;
  }
  app ||= new App(workspace, { demo });
  const server = createHttpServer(app);
  try {
    await listen(server, port);
    app.url = `http://127.0.0.1:${port}`;
    log(`workspace ${workspace}`);
    log(`browser UI at ${app.url}${demo ? ' (demo agent)' : ''}`);
    break;
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    // 端口被占但刚才没探测到服务：可能是同一个学习文件夹的另一个服务正在启动。
    // 多等一会儿再确认，避免同一个文件夹同时跑两个服务。
    for (let i = 0; i < 8 && !proxyUrl; i++) {
      await new Promise(r => setTimeout(r, 250));
      const late = await ping(port);
      if (late?.app === 'folo') {
        if (path.resolve(late.workspace) === workspace) { proxyUrl = `http://127.0.0.1:${port}`; log(`attached to the running server at ${proxyUrl}`); }
        break;
      }
    }
  }
}
if (!app?.url && !proxyUrl) { log('no free port found'); process.exit(1); }

async function callRemote(tool, args, { signal } = {}) {
  const r = await fetch(`${proxyUrl}/agent/call`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tool, args, agentId }), signal });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return j.result;
}
const callTool = proxyUrl
  ? (name, args, ctx) => callRemote(name, args, ctx).catch(e => { if (e.name === 'AbortError') return { type: 'cancelled' }; throw e; })
  : (name, args, ctx) => callLocal(app, name, args, { ...ctx, agentId });

if (demo && !proxyUrl) {
  const { startDemoAgent } = await import('./demo-agent.js');
  startDemoAgent(app);
}
if (!httpOnly) {
  startMcp({
    callTool,
    onClose: async () => {
      if (proxyUrl) { try { await fetch(`${proxyUrl}/agent/release`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agentId }) }); } catch { /* 主服务可能已经退出 */ } }
      else app.releaseAgent(agentId);
      process.exit(0);
    },
  });
} else if (proxyUrl) {
  log('a server for this workspace is already running; nothing to do.');
  process.exit(0);
}
process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
