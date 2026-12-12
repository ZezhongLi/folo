// init 命令：原地使用、强制安装到固定位置、升级时不动学习数据。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(REPO, 'bin', 'folo.js');
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folo-install-')));
const run = (cli, args, env = {}) => execFileSync(process.execPath, [cli, ...args], { env: { ...process.env, ...env }, encoding: 'utf8' });
const mcp = ws => JSON.parse(fs.readFileSync(path.join(ws, '.mcp.json'), 'utf8')).mcpServers.folo.args;

test('init from a checkout uses the program in place', t => {
  const ws = tmp(); t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  run(CLI, ['init', ws]);
  assert.equal(mcp(ws)[0], path.join(fs.realpathSync(REPO), 'server', 'index.js'));
  assert.deepEqual(mcp(ws).slice(1), ['--workspace', ws]);
  for (const f of ['folo.json', 'CLAUDE.md', '.gitignore', '.claude/settings.json', '.claude/skills/learn/SKILL.md', 'AGENTS.md', '.agents/skills/learn/SKILL.md', '.cursor/mcp.json', '.codex/config.toml']) assert.ok(fs.existsSync(path.join(ws, f)), f);
  assert.ok(JSON.parse(fs.readFileSync(path.join(ws, '.claude/settings.json'), 'utf8')).permissions.allow.includes('mcp__folo'));
});

test('init writes the Codex settings without touching what is already there', t => {
  const ws = tmp(); t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const file = path.join(ws, '.codex', 'config.toml');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const mine = 'model = "x"\n\n[mcp_servers.other]\ncommand = "o"\n\n[mcp_servers.folo]\ncommand = "old"\n\n[mcp_servers.folo.env]\nA = "1"\n\n[[hooks]]\nname = "keep"\n';
  fs.writeFileSync(file, mine);
  run(CLI, ['init', ws]);
  const once = fs.readFileSync(file, 'utf8');
  for (const keep of ['model = "x"', '[mcp_servers.other]\ncommand = "o"', '[[hooks]]\nname = "keep"']) assert.ok(once.includes(keep), keep);
  assert.ok(!once.includes('"old"') && !once.includes('A = "1"'));
  assert.equal(once.split('[mcp_servers.folo]').length, 2);
  assert.match(once, /tool_timeout_sec = 900/);
  assert.ok(once.includes(JSON.stringify(['--workspace', ws]).slice(1, -1)));
  run(CLI, ['init', ws]);
  assert.equal(fs.readFileSync(file, 'utf8'), once);   // running it again changes nothing
});

test('install puts the skill where Claude Code and where the other tools look', t => {
  const home = tmp(); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const env = { HOME: home, FOLO_HOME: path.join(home, '.folo', 'app') };
  delete env.CLAUDE_CONFIG_DIR;
  const out = execFileSync(process.execPath, [CLI, 'install', '--install'], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  const [a, b] = ['.claude', '.agents'].map(d => fs.readFileSync(path.join(home, d, 'skills', 'learn', 'SKILL.md'), 'utf8'));
  assert.equal(a, b);
  assert.match(out, /\$learn/);
});

test('init --install copies the program to FOLO_HOME and points the workspace there', t => {
  const home = path.join(tmp(), 'app'), ws = tmp();
  t.after(() => { fs.rmSync(path.dirname(home), { recursive: true, force: true }); fs.rmSync(ws, { recursive: true, force: true }); });
  const out = run(CLI, ['init', ws, '--install'], { FOLO_HOME: home });
  assert.match(out, /Folo installed to/);
  assert.equal(mcp(ws)[0], path.join(home, 'server', 'index.js'));
  for (const f of ['bin/folo.js', 'server/index.js', 'server/core.js', 'web/app.js', 'web/style.css', 'templates/skill/SKILL.md', 'package.json']) assert.ok(fs.existsSync(path.join(home, f)), f);
  assert.ok(!fs.existsSync(path.join(home, 'tests')), '测试文件不需要安装');

  // 安装好的那份程序能独立工作：用它再初始化一个文件夹
  const ws2 = tmp(); t.after(() => fs.rmSync(ws2, { recursive: true, force: true }));
  run(path.join(home, 'bin', 'folo.js'), ['init', ws2], { FOLO_HOME: home });
  assert.equal(mcp(ws2)[0], path.join(home, 'server', 'index.js'));

  // 升级：再装一次，旧文件被替换，学习数据原样保留
  fs.writeFileSync(path.join(home, 'stale.txt'), 'old');
  fs.mkdirSync(path.join(ws, 'topics', 'python'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'topics', 'python', 'topic.json'), '{"id":"python"}');
  fs.writeFileSync(path.join(ws, 'CLAUDE.md'), '我自己改过的说明');
  run(CLI, ['init', ws, '--install'], { FOLO_HOME: home });
  assert.ok(!fs.existsSync(path.join(home, 'stale.txt')));
  assert.equal(fs.readFileSync(path.join(ws, 'topics', 'python', 'topic.json'), 'utf8'), '{"id":"python"}');
  assert.equal(fs.readFileSync(path.join(ws, 'CLAUDE.md'), 'utf8'), '我自己改过的说明');
});

test('the installed copy starts and serves the UI', async t => {
  const home = path.join(tmp(), 'app'), ws = tmp();
  t.after(() => { fs.rmSync(path.dirname(home), { recursive: true, force: true }); fs.rmSync(ws, { recursive: true, force: true }); });
  run(CLI, ['init', ws, '--install'], { FOLO_HOME: home });
  const { spawn } = await import('node:child_process');
  const port = 48000 + Math.floor(Math.random() * 500);
  const child = spawn(process.execPath, [mcp(ws)[0], '--workspace', ws, '--http-only', '--port', String(port)], { stdio: 'ignore' });
  t.after(() => child.kill());
  let ping = null;
  for (let i = 0; i < 50 && !ping; i++) { try { ping = await (await fetch(`http://127.0.0.1:${port}/api/ping`)).json(); } catch { await new Promise(r => setTimeout(r, 100)); } }
  assert.equal(ping?.app, 'folo');
  assert.equal(ping.workspace, ws);
  const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
  assert.match(html, /Folo/);
});

test('global skill: install, first-run question data, setup, and tool calls over the CLI', async t => {
  const base = tmp();
  // 可选功能关掉，结果不受这台电脑装了什么影响（问不问可选功能另有测试）
  const env = { FOLO_HOME: path.join(base, 'app'), FOLO_CONFIG: path.join(base, 'config.json'), FOLO_SKILLS_DIR: path.join(base, 'skills'), FOLO_VIDEO: 'off', FOLO_VOICE: 'off' };
  const ws = path.join(base, '我的 学习');   // 路径里有中文和空格
  let pid = null;
  t.after(() => { try { if (pid) process.kill(pid); } catch { /* 已退出 */ } fs.rmSync(base, { recursive: true, force: true }); });

  const outText = run(CLI, ['install', '--install'], env);
  assert.match(outText, /Type \/learn/);
  const skill = fs.readFileSync(path.join(env.FOLO_SKILLS_DIR, 'learn', 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: learn\n/);
  assert.ok(!skill.includes('{{FOLO}}'), '占位符应被替换成真实命令');
  const installed = path.join(env.FOLO_HOME, 'bin', 'folo.js');
  assert.ok(skill.includes(`node "${installed}" where`));

  // 第一次使用：还没设置 → 技能据此向用户提问
  const cwd = base;   // 不在任何学习文件夹里
  const cli = args => JSON.parse(execFileSync(process.execPath, [installed, ...args], { env: { ...process.env, ...env }, cwd, encoding: 'utf8' }));
  const w0 = cli(['where']);
  assert.equal(w0.configured, false);
  assert.ok(w0.suggested.endsWith(path.join('Documents', 'Folo')));
  assert.throws(() => cli(['call', 'get_context']), e => /not_configured/.test(e.stdout));

  // 用户选定位置
  const s = cli(['setup', ws]);
  assert.equal(s.workspace, ws);
  assert.deepEqual(cli(['where']), { configured: true, workspace: ws });
  assert.ok(fs.existsSync(path.join(ws, 'folo.json')));

  // 通过命令行调用工具：自动在后台启动服务
  const ctx = cli(['call', 'get_context']);
  assert.equal(ctx.topic, null);
  assert.match(ctx.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  pid = (await (await fetch(ctx.url + '/api/ping')).json()).pid;
  assert.equal(cli(['call', 'create_topic', '{"title":"Python"}']).topicId, 'python');
  // JSON 从标准输入传入（heredoc 的方式）
  const viaStdin = JSON.parse(execFileSync(process.execPath, [installed, 'call', 'post_message'], { env: { ...process.env, ...env }, cwd, encoding: 'utf8', input: '{"scope":"assistant","text":"你好，\\"引号\\" 和 $符号 都没问题"}' }));
  assert.equal(viaStdin.ok, true);
  const st = await (await fetch(ctx.url + '/api/state')).json();
  assert.equal(st.assistant.at(-1).text, '你好，"引号" 和 $符号 都没问题');
  // 浏览器里发消息 → 命令行的 wait_for_event 收到
  await fetch(ctx.url + '/api/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'chat', args: { scope: 'assistant', text: '在吗' } }) });
  const ev = cli(['call', 'wait_for_event', '{"timeoutSec":5}']);
  assert.equal(ev.type, 'chat.message');
  assert.equal(ev.payload.text, '在吗');
  assert.equal(cli(['call', 'wait_for_event', '{"timeoutSec":1}']).type, 'idle');

  // folo open：返回网址（测试里不真的打开浏览器）
  const o = JSON.parse(execFileSync(process.execPath, [installed, 'open'], { env: { ...process.env, ...env, FOLO_NO_OPEN: '1' }, cwd, encoding: 'utf8' }));
  assert.equal(o.url, ctx.url);
  assert.match(skill, /folo\.js" open/);
  assert.match(skill, /clickable Markdown link/);

  // 停止后台服务
  assert.match(execFileSync(process.execPath, [installed, 'stop'], { env: { ...process.env, ...env }, cwd, encoding: 'utf8' }), /Stopped/);
  pid = null;
});
