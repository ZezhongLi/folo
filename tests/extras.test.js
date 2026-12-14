// 可选功能（视频讲解、语音输入）：第一次使用时问不问、列出的安装步骤、记下已经问过、设置旁白声音。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extrasStatus, parseNarration } from '../server/extras.js';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'folo.js');
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folo-extras-')));

test('parseNarration accepts the known voices and rejects anything else', () => {
  assert.equal(parseNarration('system'), 'system');
  assert.equal(parseNarration('system:Tingting'), 'system:Tingting');
  assert.equal(parseNarration('edge:zh-CN-YunyangNeural'), 'edge:zh-CN-YunyangNeural');
  assert.equal(parseNarration('edge'), 'edge');
  assert.equal(parseNarration('off'), 'off');
  assert.equal(parseNarration('none'), 'off');
  for (const bad of ['', 'edge:a b', 'edge:x;rm -rf ~', 'google:x', 'system:$(id)']) assert.equal(parseNarration(bad), null, bad);
});

test('nothing is asked once the user has been asked, or when both features are switched off', () => {
  const folo = 'node "/x/folo.js"';
  assert.equal(extrasStatus({ folo, config: { extrasAsked: true } }).ask, false);
  const off = extrasStatus({ folo, env: { PATH: process.env.PATH, FOLO_VIDEO: 'off', FOLO_VOICE: 'off' }, config: {} });
  assert.deepEqual(off.missing, []);
  assert.equal(off.ask, false);
  assert.equal(off.video.steps, undefined);
  assert.equal(off.voice.steps, undefined);
});

test('every listed step says what it installs, and a missing feature has steps or a manual note', () => {
  for (const platform of ['darwin', 'linux']) {
    const s = extrasStatus({ folo: 'node "/x/folo.js"', platform, config: {} });
    for (const f of s.missing) {
      assert.ok(s[f].what, `${platform} ${f}: what`);
      assert.ok(s[f].steps?.length || s[f].manual, `${platform} ${f}: steps or manual`);
      for (const st of s[f].steps || []) assert.ok(st.run && st.what, JSON.stringify(st));
    }
    assert.equal(s.ask, s.missing.length > 0);
    for (const o of s.video.narrationOptions || []) for (const st of o.steps) assert.ok(!/\bsudo\b/.test(st.run));
    if (platform === 'linux') assert.ok(!(s.video.narrationOptions || []).some(o => o.id === 'system'), 'the macOS voice only on macOS');
  }
});

test('CLI: where hints at the question until "extras asked"; narration is saved to the config', t => {
  const base = tmp(); t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const config = path.join(base, 'config.json');
  const env = { ...process.env, FOLO_CONFIG: config, FOLO_VOICE: 'off' };
  const cli = (args, extra = {}) => JSON.parse(execFileSync(process.execPath, [CLI, ...args], { env: { ...env, ...extra }, cwd: base, encoding: 'utf8' }));
  const ws = path.join(base, 'study');
  const s = cli(['setup', ws]);
  const ex = cli(['extras']);
  assert.equal(!!s.askAboutExtras, ex.ask);
  assert.equal(!!cli(['where']).askAboutExtras, ex.ask);

  assert.deepEqual(cli(['extras', 'asked']), { ok: true, asked: true });
  assert.equal(cli(['extras']).ask, false);
  assert.deepEqual(cli(['where']), { configured: true, workspace: ws });

  assert.equal(cli(['extras', 'narration', 'system:Tingting']).videoVoice, 'system:Tingting');
  let c = JSON.parse(fs.readFileSync(config, 'utf8'));
  assert.equal(c.videoVoice, 'system:Tingting');
  assert.equal(c.workspace, ws);
  assert.equal(c.extrasAsked, true);
  cli(['extras', 'narration', 'off']);
  c = JSON.parse(fs.readFileSync(config, 'utf8'));
  assert.ok(!('videoVoice' in c));
  assert.throws(() => execFileSync(process.execPath, [CLI, 'extras', 'narration', 'edge:a b'], { env, stdio: 'pipe' }));
});
