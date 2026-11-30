// 语音输入：检测本地 Whisper、转写接口。用一个假的 whisper-cli 脚本代替真正的 Whisper。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectVoice, cleanTranscript } from '../server/voice.js';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'index.js');
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folo-voice-test-')));

function fakeWhisper(dir) {
  const bin = path.join(dir, 'bin'); fs.mkdirSync(bin);
  const model = path.join(dir, 'ggml-base.bin'); fs.writeFileSync(model, 'x');
  const argsFile = path.join(dir, 'args.txt');
  fs.writeFileSync(path.join(bin, 'whisper-cli'), `#!/bin/sh\nprintf '%s\\n' "$@" > "${argsFile}"\nprintf '[BLANK_AUDIO]\\n 你好，\\n世界 \\n'\n`, { mode: 0o755 });
  return { bin, model, argsFile };
}
function wav(seconds = 0.5) {
  const n = Math.floor(16000 * seconds), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}

test('detectVoice: needs both a CLI and a model that is already on disk', t => {
  const dir = tmp(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = fakeWhisper(dir);
  const env = { PATH: f.bin, FOLO_WHISPER_MODEL: f.model, FOLO_CONFIG: path.join(dir, 'none.json') };
  const v = detectVoice(env, { fresh: true });
  assert.deepEqual(v, { available: true, engine: 'whisper.cpp', bin: path.join(f.bin, 'whisper-cli'), model: f.model });
  assert.equal(detectVoice({ ...env, FOLO_VOICE: 'off' }, { fresh: true }).available, false);
});
test('cleanTranscript strips Whisper artefacts', () => {
  assert.equal(cleanTranscript('[BLANK_AUDIO]\n 你好，\n世界 \n'), '你好， 世界');
  assert.equal(cleanTranscript('[00:00:00.000 --> 00:00:02.000]  Hello there\n(music)\n'), 'Hello there');
  assert.equal(cleanTranscript('  '), '');
});
test('the page gets a mic only when Whisper is available; audio is transcribed locally', async t => {
  const dir = tmp(), ws = tmp();
  const f = fakeWhisper(dir);
  const port = 48600 + Math.floor(Math.random() * 300);
  const start = (p, extra) => spawn(process.execPath, [SERVER, '--workspace', ws, '--http-only', '--port', String(p)], { stdio: 'ignore', env: { ...process.env, PATH: f.bin, FOLO_WHISPER_MODEL: f.model, FOLO_CONFIG: path.join(dir, 'none.json'), ...extra } });
  const up = async p => { for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${p}/api/ping`)).ok) return; } catch { /* retry */ } await new Promise(r => setTimeout(r, 100)); } throw new Error('server did not start'); };
  const on = start(port, {});
  t.after(() => { on.kill(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(ws, { recursive: true, force: true }); });
  await up(port);
  const base = `http://127.0.0.1:${port}`;
  assert.deepEqual((await (await fetch(base + '/api/state')).json()).voice, { available: true, engine: 'whisper.cpp' });

  const r = await (await fetch(base + '/api/transcribe?lang=zh', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav() })).json();
  assert.deepEqual(r, { ok: true, text: '你好， 世界' });
  const args = fs.readFileSync(f.argsFile, 'utf8').trim().split('\n');
  assert.deepEqual(args.slice(0, 2), ['-m', f.model]);
  assert.equal(args[args.indexOf('-l') + 1], 'zh');
  assert.ok(args.includes('--prompt'), '中文要带简体提示');
  assert.match(args[args.indexOf('-f') + 1], /audio\.wav$/);
  assert.ok(!fs.existsSync(path.dirname(args[args.indexOf('-f') + 1])), '临时音频文件转完要删掉');

  const bad = await (await fetch(base + '/api/transcribe', { method: 'POST', body: Buffer.from('not audio') })).json();
  assert.equal(bad.ok, false);
  // 别的网页不能偷偷调用
  assert.equal((await fetch(base + '/api/transcribe', { method: 'POST', headers: { origin: 'https://evil.example' }, body: wav() })).status, 403);

  on.kill();
  await new Promise(r => on.on('exit', r));
  const off = start(port, { FOLO_VOICE: 'off' });
  t.after(() => off.kill());
  await up(port);
  assert.deepEqual((await (await fetch(base + '/api/state')).json()).voice, { available: false, engine: null });
  assert.equal((await (await fetch(base + '/api/transcribe', { method: 'POST', body: wav() })).json()).ok, false);
});

test('folo voice: reports what it found, or how to set it up', t => {
  const dir = tmp(); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = fakeWhisper(dir);
  const CLI = path.join(path.dirname(SERVER), '..', 'bin', 'folo.js');
  const runCli = env => spawnSync(process.execPath, [CLI, 'voice'], { env: { ...process.env, FOLO_CONFIG: path.join(dir, 'none.json'), ...env }, encoding: 'utf8' }).stdout;
  const ok = runCli({ PATH: f.bin, FOLO_WHISPER_MODEL: f.model });
  assert.match(ok, /Voice input: available/); assert.ok(ok.includes(f.model));
  const off = runCli({ FOLO_VOICE: 'off' });
  assert.match(off, /switched off/);
});
