// HTTP 服务：静态页面、浏览器 API、SSE 推送，以及给 Agent 用的 HTTP 入口（/agent/call）。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BROWSER_ACTIONS } from './core.js';
import { callLocal } from './tools.js';
import { detectVoice, transcribe } from './voice.js';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function json(res, code, body) {
  const data = JSON.stringify(body);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(data);
}
function readBody(req, limit = 4_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('请求过大')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('请求不是合法的 JSON')); } });
    req.on('error', reject);
  });
}
function readRaw(req, limit = 30_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('录音太长了')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
/** 把请求体边收边写进一个新文件（不覆盖已有文件），超过 limit 字节就停下并删掉。 */
function saveBody(req, file, limit) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const out = fs.createWriteStream(file, { flags: 'wx' });
    let size = 0, failed = false;
    const fail = e => { if (failed) return; failed = true; req.unpipe(out); out.destroy(); req.resume(); fs.rm(file, { force: true }, () => reject(e)); };
    req.on('data', c => { size += c.length; if (size > limit) fail(new Error(`文件太大了（最大 ${Math.round(limit / 1e6)} MB）`)); });
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => { if (!failed) resolve(size); });
    req.pipe(out);
  });
}
/** 本机地址（127.0.0.1 / localhost / [::1]）的端口；不是本机地址返回 null。三种写法算同一台机器，所以只比端口。 */
const localPort = h => { const m = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::(\d+))?$/.exec(h || ''); return m ? (m[1] || '80') : null; };
const isJson = req => /^application\/json\b/i.test(req.headers['content-type'] || '');

// 页面和静态文件的安全响应头。页面只加载自己的脚本和样式，不联网到别处，也不能被别的网页嵌进去。
const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
// /widget.html 是讲义里交互小组件的外壳：放在隔离框架里运行内嵌脚本，不能联网，也拿不到页面的身份。
const WIDGET_CSP = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'";
/** 某个静态路径该带的安全响应头。 */
export function staticHeaders(pathname) {
  if (pathname === '/widget.html') return { 'content-security-policy': WIDGET_CSP, 'x-content-type-options': 'nosniff' };
  return { 'content-security-policy': PAGE_CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
}
/** 静态目录里不对外的东西：点开头的文件。 */
export const hiddenStatic = rel => rel.split(/[\\/]/).some(s => s.startsWith('.'));

/** opts.web：静态文件目录（默认是仓库里的 web/；测试时可以换成临时目录）。 */
export function createHttpServer(app, opts = {}) {
  const WEB = path.resolve(opts.web || WEB_DIR);
  let uploading = false;   // 同一时间只收一个上传
  return http.createServer(async (req, res) => {
    try {
      // 只接受本机访问，挡掉 DNS rebinding 和别的网页发来的跨站请求
      const own = localPort(req.headers.host);
      if (!own) return json(res, 403, { ok: false, error: 'forbidden host' });
      // 会改数据的请求如果带了 Origin（浏览器发的），必须来自这个服务自己的页面：本机别的端口上的网页也不行。
      // 命令行和 MCP 进程发的请求不带 Origin，照常放行。
      const origin = req.headers.origin;
      if (req.method !== 'GET' && origin !== undefined && localPort((/^http:\/\/([^/]+)$/.exec(origin) || [])[1]) !== own) return json(res, 403, { ok: false, error: 'forbidden origin' });
      const url = new URL(req.url, 'http://127.0.0.1');
      const p = url.pathname;

      if (req.method === 'GET' && p === '/api/ping') return json(res, 200, { app: 'folo', workspace: app.store.root, pid: process.pid, demo: !!app.opts.demo });
      if (req.method === 'GET' && p === '/api/state') return json(res, 200, app.state(url.searchParams.get('set') || '', url.searchParams.get('lesson') || ''));
      if (req.method === 'GET' && p === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write(`data: ${JSON.stringify({ rev: app.rev })}\n\n`);
        const off = app.subscribe(rev => res.write(`data: ${JSON.stringify({ rev })}\n\n`));
        const beat = setInterval(() => res.write(': ping\n\n'), 20000);
        req.on('close', () => { off(); clearInterval(beat); });
        return;
      }
      if (req.method === 'POST' && p === '/api/action') {
        if (!isJson(req)) return json(res, 415, { ok: false, error: 'content-type must be application/json' });
        let body = await readBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
        // 只认 BROWSER_ACTIONS 自己的名字；constructor、toString 这些从 Object 继承来的不算
        const fn = typeof body.action === 'string' && Object.hasOwn(BROWSER_ACTIONS, body.action) ? BROWSER_ACTIONS[body.action] : null;
        if (!fn) return json(res, 400, { ok: false, error: `未知操作：${String(body.action).slice(0, 60)}` });
        let result;
        try { result = await fn(app, body.args && typeof body.args === 'object' && !Array.isArray(body.args) ? body.args : {}); }
        catch (e) { return json(res, 200, { ok: false, error: e.message, state: app.state(body.set || '', body.lesson || '') }); }
        return json(res, 200, { ok: true, result: result ?? null, state: app.state(result?.setId || body.set || '', result?.kpId || body.lesson || '') });
      }
      // 视频讲解：成片（支持按范围读取，播放器拖动进度时用）、字幕、场景代码
      if (req.method === 'GET' && p === '/api/video') {
        let a = null;
        try { a = app.videoAsset(url.searchParams.get('kp') || '', url.searchParams.get('f') || 'mp4'); } catch { /* 没有主题：按找不到算 */ }
        const head = { 'content-type': a?.type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
        if (a?.text != null) { res.writeHead(200, head); return res.end(a.text); }
        let size = -1;
        try { const s = fs.statSync(a.file); if (s.isFile()) size = s.size; } catch { /* 找不到 */ }
        if (size < 0) { res.writeHead(404, { 'x-content-type-options': 'nosniff' }); return res.end('not found'); }
        const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
        if (m && (m[1] || m[2])) {
          let start = m[1] ? +m[1] : Math.max(0, size - +m[2]), end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
          if (start >= size || start > end) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
          res.writeHead(206, { ...head, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
          return fs.createReadStream(a.file, { start, end }).pipe(res);
        }
        res.writeHead(200, { ...head, 'accept-ranges': 'bytes', 'content-length': size });
        return fs.createReadStream(a.file).pipe(res);
      }
      // 导出：所有主题打成一个 JSON 文件下载（和 folo export 一样）
      if (req.method === 'GET' && p === '/api/export') {
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="folo-export-${new Date().toISOString().slice(0, 10)}.json"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        return res.end(JSON.stringify(app.exportData()));
      }
      // 导入：把导出的文件放回学习文件夹；已有的同名主题先进 .trash/
      if (req.method === 'POST' && p === '/api/import') {
        if (!isJson(req)) return json(res, 415, { ok: false, error: 'content-type must be application/json' });
        let bundle;
        try { bundle = await readBody(req, 200_000_000); } catch (e) { return json(res, 200, { ok: false, error: e.message === '请求过大' ? '导出文件太大' : '这不是随学的导出文件' }); }
        try { return json(res, 200, { ok: true, result: app.importData(bundle, { fileBytes: 50_000_000 }), state: app.state('', '') }); }
        catch (e) { return json(res, 200, { ok: false, error: e.message }); }
      }
      // 上传资料文件（PDF、Markdown、文本）。只收 application/octet-stream：别的网页发不了这种请求而不先被浏览器拦下问一遍。
      if (req.method === 'POST' && p === '/api/sources/upload') {
        if ((req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/octet-stream') return json(res, 415, { ok: false, error: 'content-type must be application/octet-stream' });
        if (!app.sources) return json(res, 200, { ok: false, error: '资料功能只在本机版里有' });
        if (uploading) return json(res, 200, { ok: false, error: '上一个文件还在上传，等它完成再试' });
        uploading = true;
        const tmp = app.store.p('.folo', 'uploads', `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        try {
          await saveBody(req, tmp, 200_000_000);
          const result = app.addUploadedSource(url.searchParams.get('name') || '', tmp);
          return json(res, 200, { ok: true, result, state: app.state('', '') });
        } catch (e) { fs.rmSync(tmp, { force: true }); return json(res, 200, { ok: false, error: e.message }); }
        finally { uploading = false; }
      }
      if (req.method === 'POST' && p === '/api/transcribe') {
        // 浏览器录的音（16kHz 单声道 WAV）→ 本机 Whisper → 文字。音频只在本机处理，转完即删。
        try {
          const text = await transcribe(await readRaw(req), { language: url.searchParams.get('lang') || 'auto' });
          return json(res, 200, { ok: true, text });
        } catch (e) { return json(res, 200, { ok: false, error: e.message }); }
      }
      if (req.method === 'POST' && p === '/agent/call') {
        const body = await readBody(req);
        const ac = new AbortController();
        res.on('close', () => { if (!res.writableEnded) ac.abort(); });
        try {
          const out = await callLocal(app, body.tool, body.args || {}, { signal: ac.signal, agentId: body.agentId || 'http', agentName: typeof body.agentName === 'string' ? body.agentName : '' });
          if (!res.destroyed) json(res, 200, { ok: true, result: out });
        } catch (e) { if (!res.destroyed) json(res, 200, { ok: false, error: e.message }); }
        return;
      }
      if (req.method === 'POST' && p === '/agent/release') {
        const body = await readBody(req);
        app.releaseAgent(body.agentId || 'http');
        return json(res, 200, { ok: true });
      }
      if (req.method === 'GET') {
        const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
        const file = path.join(WEB, path.normalize(rel));
        if (hiddenStatic(rel) || !file.startsWith(WEB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'x-content-type-options': 'nosniff' }); return res.end('not found'); }
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store', ...staticHeaders(p === '/' ? '/index.html' : '/' + rel) });
        return fs.createReadStream(file).pipe(res);
      }
      res.writeHead(405); res.end();
    } catch (e) {
      if (!res.headersSent) json(res, 500, { ok: false, error: e.message });
      else res.end();
    }
  });
}
