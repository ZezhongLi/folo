// 视频讲解：场景代码的检查、字幕、沙盒规则；请求 → Claude 交代码 → 渲染 → 页面状态；取消、失败、重试次数；视频接口。
// 这里的渲染器是假的（不需要装 Manim）；最后一个测试在装了 Manim 的机器上真的渲染一次。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { App, BROWSER_ACTIONS } from '../server/core.js';
import { callLocal, toolsFor } from '../server/tools.js';
import { exportBundle } from '../server/bundle.js';
import { createHttpServer } from '../server/http.js';
import { checkScript, detectNarration, narrationLanguage, EDGE_VOICES, toVtt, sandboxProfile, tidyError, detectVideo, renderVideo, synthAll, VIDEO_LIMITS } from '../server/video.js';

const tmp = t => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folo-video-test-'))); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const act = (app, name, args = {}) => BROWSER_ACTIONS[name](app, args);
const tool = (app, name, args = {}, agentId = 'terminal') => callLocal(app, name, args, { agentId });
const KP = 'lists.copy';
const GOOD = `from manim import *
from folo_scene import *

# Storyboard
# Change b, and a changes too? -> the line b = a -> Write -> B2:E2
# Assignment attaches a second name. -> the line stays -> hold -> B2:E2
# b equals a copies nothing. -> the line stays -> hold -> B2:E2

class Lesson(LessonScene):
    def construct(self):
        self.chapter("Surprise")
        self.say("Change b, and a changes too?")
        self.play(Write(mono("b = a")))
        self.wait(2)
        self.chapter("One list")
        self.say("Assignment attaches a second name.")
        self.say("b equals a copies nothing.", show="b = a copies nothing.")
        self.wait(2)
`;
const META = { duration: 64, chapters: [{ title: 'Surprise', start: 0 }, { title: 'One list', start: 30.5 }], captions: [{ start: 0, end: 30.5, text: 'Change b, and a changes too?' }, { start: 30.5, end: 64, text: 'Assignment attaches a <second> name.' }] };

/** 假渲染器：记下收到的调用，按 next 里排好的结果依次返回；成功时真的写一个小文件当成片。 */
function fakeVideo(over = {}) {
  const v = {
    info: { available: true, tex: false, sandbox: true, ...over },
    calls: [], next: [], gate: null,
    detect() { return v.info; },
    check: checkScript, toVtt, limits: VIDEO_LIMITS,
    async render({ code, dir, name, signal, onChapter, allowSilent }) {
      v.calls.push({ code, name, allowSilent });
      onChapter?.(1);
      if (v.gate) await new Promise(resolve => { v.release = resolve; signal?.addEventListener('abort', resolve, { once: true }); });
      if (signal?.aborted) return { ok: false, cancelled: true, error: 'cancelled' };
      const r = v.next.shift() || { ok: true };
      if (!r.ok) return r;
      fs.mkdirSync(path.join(dir, `${name}.frames`), { recursive: true });
      fs.writeFileSync(path.join(dir, `${name}.mp4`), 'x'.repeat(1000));
      fs.writeFileSync(path.join(dir, `${name}.py`), code);
      const frame = path.join(dir, `${name}.frames`, 'frame-01-chapter-1.png');
      fs.writeFileSync(frame, 'png');
      return { ok: true, meta: META, bytes: 1000, frames: r.noFrames ? [] : [frame], ...(r.voice ? { voice: r.voice } : {}), ...(r.voiceFailed ? { voiceFailed: true, voiceError: r.voiceError } : {}) };
    },
  };
  return v;
}
function mkApp(t, video = fakeVideo(), opts = {}) {
  const app = new App(tmp(t), { video, ...opts });
  t.after(() => clearInterval(app._ticker));
  act(app, 'createTopic', { title: 'Python', pace: 'self' });
  for (const e of app.events) app.finishEvent(e, true);
  app.toolSaveSyllabus({ chapters: [{ id: 'lists', title: 'Lists', points: [{ id: KP, title: 'Shallow and deep copies' }, { id: 'lists.slicing', title: 'Slicing' }] }] });
  app.store.writeLesson(app.topicId(), KP, { kpId: KP, title: 'Shallow and deep copies', minutes: 3, version: 2, sections: [{ kind: 'oneliner', text: 'A variable is a name.' }] });
  return { app, video };
}
const vstate = app => app.state('', KP).videos[KP];

test('script check: the shape, the banned calls and LaTeX when it is not installed', () => {
  assert.deepEqual(checkScript(GOOD), []);
  assert.match(checkScript('').join('\n'), /required/);
  const bad = checkScript('from manim import *\nimport subprocess\nclass X(Scene):\n  def construct(self):\n    open("/etc/passwd")\n    self.add(MathTex("x^2"))\n').join('\n');
  for (const re of [/from folo_scene import \*/, /class Lesson\(LessonScene\)/, /self\.chapter/, /self\.say/, /do not import subprocess/, /do not call open\(\)/, /LaTeX is not installed.*MathTex/]) assert.match(bad, re);
  assert.deepEqual(checkScript(GOOD.replace('mono("b = a")', 'MathTex("x^2")'), { tex: true }), []);
  assert.match(checkScript(GOOD + 'class Other(Scene):\n    pass\n').join('\n'), /only one scene class/);
  assert.match(checkScript(GOOD + '#'.repeat(VIDEO_LIMITS.code)).join('\n'), /too long/);
  assert.match(checkScript(GOOD.replace('self.wait(2)', 'os.system("ls")')).join('\n'), /os\.system/);
});

test('script check: the house style (text() / mono(), the six colours) and a storyboard come first', () => {
  const errs = code => checkScript(code).join('\n');
  assert.match(errs(GOOD.replace('mono("b = a")', 'Text("b = a")')), /use text\(\) for words and mono\(\) for code instead of Text/);
  assert.match(errs(GOOD.replace('mono("b = a")', 'MarkupText("b = a")')), /instead of MarkupText/);
  assert.match(errs(GOOD.replace('mono("b = a")', 'mono("b = a", color=BLUE)')), /BLUE is not one of the video colours/);
  assert.match(errs(GOOD.replace('mono("b = a")', 'mono("b = a").set_color(YELLOW_C)')), /YELLOW_C is not one/);
  // 旁白、字符串和注释里的字不算：只看代码本身
  assert.deepEqual(checkScript(GOOD.replace('"Change b, and a changes too?"', '"Is the RED branch, BLUE branch or Text( still there?"').replace('# Storyboard', '# Storyboard (GREEN = done)')), []);
  assert.deepEqual(checkScript(GOOD.replace('mono("b = a")', 'mono("b = a", color=ACCENT)')), []);
  assert.match(errs(GOOD.replace('# Storyboard\n', '')), /start the script with the storyboard/);
  assert.match(errs(GOOD.replace(/^# Assignment.*\n/m, '').replace(/^# b equals.*\n/m, '')), /found 1 beat lines/);
});

test('the example script in the skill passes the script check (it is the house style Claude copies)', () => {
  const skill = fs.readFileSync(new URL('../templates/skill/SKILL.md', import.meta.url), 'utf8');
  const code = /always has this shape[\s\S]*?```python\n([\s\S]*?)```/.exec(skill)[1];
  assert.deepEqual(checkScript(code), []);
  assert.match(code, /place\(/);
  assert.match(code, /fit\(/);
});

test('captions become WebVTT without markup; errors are trimmed to the part about the script', () => {
  const vtt = toVtt(META.captions);
  assert.match(vtt, /^WEBVTT\n\n00:00:00\.000 --> 00:00:30\.450\nChange b, and a changes too\?\n\n00:00:30\.500 --> 00:01:03\.950\nAssignment attaches a  second  name\.\n$/);
  assert.equal(toVtt([{ start: 3, end: 2, text: 'backwards' }, { start: 0, end: 1, text: '' }]), 'WEBVTT\n\n\n');
  const err = tidyError('\x1b[31m╭── Traceback ──╮\x1b[0m\n│ /site-packages/manim/scene.py:320 in render │\n│   320 return self.render() │\n│ /tmp/w/scene.py:13 in construct │\n│   13 a = boxd("a") │\nNameError: name \'boxd\' is not defined\n', '/tmp/w');
  assert.match(err, /^\s*scene\.py:13 in construct/);
  assert.match(err, /NameError: name 'boxd' is not defined$/);
  assert.doesNotMatch(err, /site-packages|╭|\x1b/);
});

test('sandbox rules: no network, writes only in the work folder, the home folder is closed when the Python location is known', () => {
  const open = sandboxProfile({ roots: null }), tight = sandboxProfile({ roots: { venv: '/v', base: '/b' } });
  for (const p of [open, tight]) { assert.match(p, /\(deny network\*\)/); assert.match(p, /\(deny file-write\*\)\n\(allow file-write\* \(subpath \(param "WORK"\)\)/); }
  assert.doesNotMatch(open, /deny file-read/);
  assert.match(tight, /\(deny file-read\* \(subpath \(param "HOME"\)\)\)\n\(allow file-read\* \(subpath \(param "WORK"\)\) \(subpath \(param "VENV"\)\) \(subpath \(param "BASE"\)\)/);
  assert.equal(detectVideo({ PATH: '', FOLO_VIDEO: 'off' }, { fresh: true }).available, false);
  detectVideo(process.env, { fresh: true });
});

test('request → script → render → check the frames → ready; the page sees every step', async t => {
  const { app, video } = mkApp(t);
  assert.deepEqual(app.state('', KP).video, { available: true, tex: false, sandbox: true, voice: null });
  assert.deepEqual(app.state('', KP).videos, {});
  assert.throws(() => act(app, 'requestVideo', { kpId: 'lists.slicing' }), /先让 AI 老师写好这份讲义/);
  assert.throws(() => act(app, 'requestVideo', { kpId: 'nope' }), /知识点不存在/);

  act(app, 'requestVideo', { kpId: KP });
  act(app, 'requestVideo', { kpId: KP });   // 再点一次不会排第二个
  assert.equal(app.events.filter(e => e.type === 'video.generate').length, 1);
  assert.deepEqual(vstate(app), { status: 'generating', stage: 'script', chapter: 0, total: 0, attempts: 0 });
  const ev = await tool(app, 'wait_for_event', { timeoutSec: 1 });
  assert.equal(ev.type, 'video.generate');
  assert.equal(ev.payload.kpId, KP);
  assert.deepEqual(ev.payload.video, { latex: false, seconds: '60-120', chapters: '4-6', narration: 'subtitles only' });
  assert.match(ev.payload.instructions, /save_video\(\{kpId:"lists\.copy"/);
  assert.match(ev.payload.instructions, /LaTeX is NOT installed/);
  assert.equal(app.state('', KP).agent.task, '正在做视频');

  // 代码不合格：不渲染，不算次数
  let r = await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: 'print(1)' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.length >= 3);
  assert.equal(video.calls.length, 0);
  assert.equal(vstate(app).attempts, 0);

  // 渲染出错：退回给 Claude，页面显示第几次
  video.next.push({ ok: false, error: 'Manim failed (exit code 1). The end of its output:\nscene.py:8\nNameError: name \'boxd\' is not defined' });
  r = await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD });
  assert.deepEqual([r.ok, r.rendersLeft], [false, 3]);
  assert.match(r.errors[0], /NameError/);
  assert.deepEqual(vstate(app), { status: 'generating', stage: 'script', chapter: 0, total: 2, attempts: 1 });

  // 渲染成功：成片存好，终端会话先看画面（"检查画面"），回到 wait_for_event 才算完成
  video.gate = true;
  const pending = tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD });
  await new Promise(s => setTimeout(s, 20));
  assert.deepEqual(vstate(app), { status: 'generating', stage: 'render', chapter: 1, total: 2, attempts: 2 });
  assert.match((await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD })).errors[0], /Another video is being rendered/);
  video.gate = false; video.release();
  r = await pending;
  assert.equal(r.ok, true);
  assert.deepEqual([r.version, r.seconds, r.chapters], [1, 64, ['Surprise @0s', 'One list @31s']]);
  assert.equal(r.frames.length, 1);
  assert.ok(fs.existsSync(r.frames[0]));
  assert.equal(vstate(app).stage, 'check');
  assert.equal(vstate(app).has, true);

  await tool(app, 'wait_for_event', { timeoutSec: 0.05 });
  assert.deepEqual(vstate(app), { status: 'ready', has: true, version: 1, title: 'Copies', duration: 64, chapters: META.chapters, lessonVersion: 2, voice: null });
  assert.deepEqual(fs.readdirSync(app.store.videoDir(app.topicId())).sort(), ['_state.json', 'lists.copy.frames', 'lists.copy.json', 'lists.copy.mp4', 'lists.copy.py']);
  assert.equal((await tool(app, 'get_detail', { ref: `video:${KP}` })).code, GOOD);
  assert.equal((await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD })).final, true);   // 没有请求时不能再交

  // 重新生成：版本加一；后台进程看不了画面，交了就完成
  act(app, 'requestVideo', { kpId: KP });
  assert.equal(vstate(app).status, 'generating');
  const ev2 = await tool(app, 'wait_for_event', { timeoutSec: 1 });
  assert.deepEqual(ev2.payload.video.previous, { version: 1, ref: `video:${KP}` });
  r = await tool(app, 'save_video', { kpId: KP, title: 'Copies again', code: GOOD }, 'bg-1');
  assert.deepEqual([r.ok, r.version, r.frames], [true, 2, undefined]);
  assert.deepEqual([vstate(app).status, vstate(app).version, vstate(app).title], ['ready', 2, 'Copies again']);
});

test('narration that could not be made: not saved over a voiced version, sent back to call again, only the last render may save subtitles only', async t => {
  const { app, video } = mkApp(t);
  const req = async () => { act(app, 'requestVideo', { kpId: KP }); await tool(app, 'wait_for_event', { timeoutSec: 1 }); };
  // 先有一个带声音的版本
  await req();
  video.next.push({ ok: true, voice: { engine: 'edge', name: 'en-US-AndrewNeural', online: true } });
  let r = await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD }, 'bg-1');
  assert.equal(r.narration, 'spoken (en-US-AndrewNeural)');
  assert.equal(video.calls.at(-1).allowSilent, false);

  // 重新生成时语音服务一直不回：每次都退回、说清楚原因、要求原样再交；带声音的那版一直留着，最后一次也不拿只有字幕的版本换掉它
  await req();
  const busy = 'edge_tts.exceptions.ConnectionClosedBeforeAudio: The service closed the connection before sending any audio';
  for (let i = 1; i <= VIDEO_LIMITS.attempts; i++) {
    video.next.push({ ok: false, voiceError: busy, error: `Not rendered: the narration could not be made (the online voice service said: ${busy}). Nothing was saved.` });
    r = await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD }, 'bg-1');
    assert.equal(r.saved, false);
    assert.equal(video.calls.at(-1).allowSilent, false);
    if (i < VIDEO_LIMITS.attempts) assert.match(r.hint, /same script/);
  }
  assert.equal(app.store.readVideo(app.topicId(), KP).version, 1);
  assert.deepEqual(app.store.readVideo(app.topicId(), KP).voice, { engine: 'edge', name: 'en-US-AndrewNeural', online: true });
  assert.equal((await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD }, 'bg-1')).final, true);
  assert.match(vstate(app).error, /ConnectionClosedBeforeAudio/);
  act(app, 'dismissVideoError', { kpId: KP });

  // 别的知识点从来没有带声音的版本：最后一次可以存只有字幕的，结果里写明，原因记下来
  fs.rmSync(app.store.videoFile(app.topicId(), KP, 'json'));
  await req();
  for (let i = 1; i < VIDEO_LIMITS.attempts; i++) {
    video.next.push({ ok: false, voiceError: busy, error: 'Not rendered: the narration could not be made.' });
    await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD }, 'bg-1');
    assert.equal(video.calls.at(-1).allowSilent, false);
  }
  video.next.push({ ok: true, voiceFailed: true, voiceError: busy });
  r = await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD }, 'bg-1');
  assert.equal(video.calls.at(-1).allowSilent, true);
  assert.equal(r.saved, true);
  assert.match(r.narration, /^subtitles only: the voice could not be made \(edge_tts.exceptions.ConnectionClosedBeforeAudio/);
  const meta = app.store.readVideo(app.topicId(), KP);
  assert.deepEqual([meta.voice, meta.voiceFailed], [null, true]);
  assert.match(meta.voiceError, /closed the connection/);
});

/** 假的 edge-tts：每句话前 fails 次像真的服务限流那样断开（退出码 1，stderr 是 edge-tts 的异常），之后写一段音频。每次调用记一行。 */
function fakeEdge(dir, fails) {
  const bin = path.join(dir, 'edge-tts'), log = path.join(dir, 'calls.log');
  fs.writeFileSync(bin, `#!/usr/bin/env node
const fs = require('fs'), crypto = require('crypto');
const a = process.argv.slice(2), text = (a.find(x => x.startsWith('--text=')) || '').slice(7), out = a[a.indexOf('--write-media') + 1];
const key = crypto.createHash('sha1').update(text).digest('hex');
fs.appendFileSync(${JSON.stringify(log)}, a[a.indexOf('--voice') + 1] + ' ' + key + '\\n');
const n = fs.readFileSync(${JSON.stringify(log)}, 'utf8').split('\\n').filter(l => l.endsWith(key)).length;
if (n <= ${fails}) { console.error('Traceback (most recent call last):\\n  ...\\nedge_tts.exceptions.ConnectionClosedBeforeAudio: The service closed the connection before sending any audio (close code 1006)'); process.exit(1); }
fs.writeFileSync(out, Buffer.alloc(2000, 7));
`, { mode: 0o755 });
  return { n: { engine: 'edge', bin, voice: 'en-US-AndrewNeural', online: true }, calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).length : 0) };
}
const LINES = ['Your build fails.', 'The first instinct is bazel clean.', 'Every build problem is a question about one action.', 'Name the question first.', 'Then reach for its one flag.'];

test('narration: a busy voice service is asked again after a pause, and lines already made are not asked for again', { skip: process.platform === 'win32' && 'needs a shebang script' }, async t => {
  const dir = tmp(t), env = { FOLO_VOICE_CACHE: path.join(dir, 'cache'), FOLO_VOICE_BACKOFF_MS: '10' };
  // 每句前两次都被断开：以前只马上再试一次，整段旁白就没了
  const flaky = fakeEdge(dir, 2);
  const out = path.join(dir, 'v1');
  assert.deepEqual(await synthAll(flaky.n, LINES, out, null, env), { ok: true });
  assert.equal(fs.readdirSync(out).length, LINES.length);
  assert.equal(flaky.calls(), LINES.length * 3);
  // 改了画面再渲染一次：同样的句子从缓存拿，不再请求语音服务
  const again = path.join(dir, 'v2');
  assert.deepEqual(await synthAll(flaky.n, [...LINES, LINES[0]], again, null, env), { ok: true });
  assert.equal(flaky.calls(), LINES.length * 3);
  assert.deepEqual(fs.readdirSync(again).sort(), fs.readdirSync(out).sort());
  // 换了声音就不能用缓存里别的声音
  await synthAll({ ...flaky.n, voice: 'zh-CN-YunyangNeural' }, LINES.slice(0, 1), path.join(dir, 'v3'), null, env);
  assert.equal(flaky.calls(), LINES.length * 3 + 1);
});

test('narration: a voice service that never answers fails after a few tries, says why, and stops asking', { skip: process.platform === 'win32' && 'needs a shebang script' }, async t => {
  const dir = tmp(t), env = { FOLO_VOICE_CACHE: path.join(dir, 'cache'), FOLO_VOICE_BACKOFF_MS: '10' };
  const down = fakeEdge(dir, 1e9);
  const r = await synthAll(down.n, LINES, path.join(dir, 'v'), null, env);
  assert.equal(r.ok, false);
  assert.match(r.error, /^edge_tts\.exceptions\.ConnectionClosedBeforeAudio: The service closed the connection/);
  assert.ok(down.calls() <= 2 * VIDEO_LIMITS.voiceTries, `${down.calls()} calls`);   // 两句同时做，一句彻底失败就不再开始新的
  assert.ok(down.calls() >= VIDEO_LIMITS.voiceTries);
  // 取消时马上停
  const ac = new AbortController(); ac.abort();
  assert.deepEqual(await synthAll(down.n, LINES, path.join(dir, 'w'), ac.signal, env), { ok: false, error: 'cancelled' });
});

test('cancel stops the render and the request; a failed request says why and can be dismissed; renders are limited', async t => {
  const { app, video } = mkApp(t);
  act(app, 'requestVideo', { kpId: KP });
  await tool(app, 'wait_for_event', { timeoutSec: 1 });
  video.gate = true;
  const pending = tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD });
  await new Promise(s => setTimeout(s, 20));
  act(app, 'cancelVideo', { kpId: KP });
  const r = await pending;
  assert.deepEqual([r.ok, r.final], [false, true]);
  assert.equal(vstate(app), undefined);
  assert.equal(app.events.find(e => e.type === 'video.generate').status, 'failed');
  assert.equal(fs.existsSync(app.store.videoFile(app.topicId(), KP, 'mp4')), false);
  video.gate = false;

  // 每次都渲染失败：用完次数后放弃，页面上有原因
  act(app, 'requestVideo', { kpId: KP });
  await tool(app, 'wait_for_event', { timeoutSec: 1 });
  for (let i = 1; i <= VIDEO_LIMITS.attempts; i++) {
    video.next.push({ ok: false, error: 'Manim failed\nValueError: bad' });
    assert.equal((await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD })).rendersLeft, VIDEO_LIMITS.attempts - i);
  }
  const last = await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD });
  assert.equal(last.final, true);
  assert.equal(video.calls.length, 1 + VIDEO_LIMITS.attempts);
  assert.equal(vstate(app).status, 'failed');
  assert.match(vstate(app).error, /渲染了 4 次都没有成功：ValueError: bad/);
  act(app, 'dismissVideoError', { kpId: KP });
  assert.equal(vstate(app), undefined);

  // Claude 没交就结束了这个请求：算失败
  act(app, 'requestVideo', { kpId: KP });
  const ev = await tool(app, 'wait_for_event', { timeoutSec: 1 });
  await tool(app, 'complete_event', { eventId: ev.eventId, ok: false, error: 'Could not make it.' });
  assert.deepEqual(vstate(app), { status: 'failed', error: 'Could not make it.' });
});

test('without a sandbox only a terminal session may render; without Manim nothing is offered; demo mode has no video', async t => {
  const { app, video } = mkApp(t, fakeVideo({ sandbox: false }));
  assert.equal(toolsFor(app).some(x => x.name === 'save_video'), true);
  assert.equal(toolsFor(app, { background: true }).some(x => x.name === 'save_video'), false);
  act(app, 'requestVideo', { kpId: KP });
  await tool(app, 'wait_for_event', { timeoutSec: 1 }, 'bg-1');
  const r = await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD }, 'bg-1');
  assert.equal(r.final, true);
  assert.equal(video.calls.length, 0);
  assert.match(vstate(app).error, /没有沙盒/);
  act(app, 'dismissVideoError', { kpId: KP });
  act(app, 'requestVideo', { kpId: KP });
  assert.equal((await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD }, 'terminal')).ok, true);

  const none = mkApp(t, fakeVideo({ available: false })).app;
  assert.equal(none.state('', KP).video.available, false);
  assert.throws(() => act(none, 'requestVideo', { kpId: KP }), /本机没有装 Manim/);
  assert.equal(toolsFor(none, { background: true }).some(x => x.name === 'save_video'), false);

  const demo = new App(tmp(t), { demo: true, video: fakeVideo() });
  t.after(() => clearInterval(demo._ticker));
  assert.equal(demo.state('', '').video, null);
});

test('videos are served with ranges, stay out of exports, survive a progress reset and go with a restart', async t => {
  const { app } = mkApp(t);
  act(app, 'requestVideo', { kpId: KP });
  await tool(app, 'save_video', { kpId: KP, title: 'Copies', code: GOOD }, 'bg-1');
  const server = createHttpServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/video?kp=${encodeURIComponent(KP)}`;
  const whole = await fetch(base);
  assert.deepEqual([whole.status, whole.headers.get('content-type'), whole.headers.get('accept-ranges'), (await whole.text()).length], [200, 'video/mp4', 'bytes', 1000]);
  const part = await fetch(base, { headers: { range: 'bytes=100-199' } });
  assert.deepEqual([part.status, part.headers.get('content-range'), (await part.text()).length], [206, 'bytes 100-199/1000', 100]);
  const tail = await fetch(base, { headers: { range: 'bytes=-50' } });
  assert.deepEqual([tail.status, tail.headers.get('content-range')], [206, 'bytes 950-999/1000']);
  await tail.arrayBuffer();
  assert.equal((await fetch(base, { headers: { range: 'bytes=5000-' } })).status, 416);
  const vtt = await fetch(base + '&f=vtt');
  assert.equal(vtt.headers.get('content-type'), 'text/vtt; charset=utf-8');
  assert.match(await vtt.text(), /^WEBVTT\n\n00:00:00\.000 --> /);
  assert.equal(await (await fetch(base + '&f=py')).text(), GOOD);
  for (const kp of ['lists.slicing', '..', '../../folo', '']) assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/video?kp=${encodeURIComponent(kp)}`)).status, 404);

  assert.equal(Object.keys(exportBundle(app.store).files).some(f => f.includes('/videos/')), false);
  const tid = app.topicId();
  const trash1 = act(app, 'resetTopic', { mode: 'progress' }).trash;
  assert.equal(fs.existsSync(app.store.videoFile(tid, KP, 'mp4')), true);
  assert.equal(fs.existsSync(app.store.p(trash1, 'videos')), false);
  const trash2 = act(app, 'resetTopic', { mode: 'all' }).trash;
  assert.equal(fs.existsSync(app.store.videoDir(tid)), false);
  assert.equal(fs.existsSync(app.store.p(trash2, 'videos', 'lists.copy.mp4')), true);
});

test('a real render with Manim, when it is installed: chapters, captions, frames and a playable file', { skip: !detectVideo(process.env, { fresh: true }).available && 'Manim is not installed' }, async t => {
  const dir = tmp(t);
  const code = GOOD.replace(/self\.wait\(2\)/g, 'self.wait(11)');
  const seen = [];
  const env = { ...process.env, FOLO_VIDEO_VOICE: 'off' };
  const r = await renderVideo({ code, dir, name: 'kp', env, onChapter: n => seen.push(n) });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(r.meta.chapters.map(c => c.title), ['Surprise', 'One list']);
  assert.deepEqual(r.meta.captions.map(c => c.text), ['Change b, and a changes too?', 'Assignment attaches a second name.', 'b = a copies nothing.']);
  assert.equal(r.voice, null);
  assert.ok(r.meta.duration > 20 && r.meta.duration < 30);
  assert.equal(fs.readFileSync(path.join(dir, 'kp.mp4')).subarray(4, 8).toString('ascii'), 'ftyp');
  assert.ok(r.frames.length >= 1);
  const bad = await renderVideo({ code: code.replace('mono("b = a")', 'nope("b = a")'), dir, name: 'bad', env });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /NameError: name 'nope' is not defined/);
  assert.equal(fs.existsSync(path.join(dir, 'bad.mp4')), false);
});

test('a real render refuses a film whose texts overlap or sit in the subtitle strip, and says which texts', { skip: !detectVideo(process.env, { fresh: true }).available && 'Manim is not installed' }, async t => {
  const dir = tmp(t), env = { ...process.env, FOLO_VIDEO_VOICE: 'off' };
  const code = GOOD.replace(/self\.wait\(2\)/g, 'self.wait(11)').replace('self.play(Write(mono("b = a")))',
    'self.play(Write(mono("b = a  # one list", size=32).move_to(LEFT * 1)), Write(text("two names for it", size=32).move_to(RIGHT * 1)))\n        self.play(FadeIn(text("down here", size=30).to_edge(DOWN, buff=0.3)))');
  const r = await renderVideo({ code, dir, name: 'kp', env });
  assert.equal(r.ok, false);
  assert.match(r.error, /text collides on screen: chapter 1 "Surprise": text "b = a # one list" overlaps text "two names for it"/);
  assert.match(r.error, /text "down here" reaches into the bottom strip/);
  assert.equal(fs.existsSync(path.join(dir, 'kp.mp4')), false);
});

test('a real render of the skill\'s example: the grid helpers work and the layout check passes', { skip: !detectVideo(process.env, { fresh: true }).available && 'Manim is not installed' }, async t => {
  const skill = fs.readFileSync(new URL('../templates/skill/SKILL.md', import.meta.url), 'utf8');
  const code = /always has this shape[\s\S]*?```python\n([\s\S]*?)```/.exec(skill)[1];
  const r = await renderVideo({ code, dir: tmp(t), name: 'kp', env: { ...process.env, FOLO_VIDEO_VOICE: 'off' } });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.meta.chapters.length, 4);
  const bad = await renderVideo({ code: code.replace('place(boxed("a"), "B2")', 'place(boxed("a"), "G9")'), dir: tmp(t), name: 'bad', env: { ...process.env, FOLO_VIDEO_VOICE: 'off' } });
  assert.match(bad.error, /grid cell 'G9': use a column A-F and a row 1-6/);
});

test('narration: the voice setting is read strictly, and a spoken video is as long as its lines', { skip: (process.platform !== 'darwin' || !detectVideo(process.env, { fresh: true }).available) && 'needs macOS and Manim' }, async t => {
  assert.equal(detectNarration({ FOLO_VIDEO_VOICE: '' }).engine, 'off');
  assert.equal(detectNarration({ FOLO_VIDEO_VOICE: 'edge:zh-CN-X; rm -rf /' }).engine, 'off');
  assert.deepEqual(detectNarration({ FOLO_VIDEO_VOICE: 'system' }), { engine: 'system', bin: '/usr/bin/say', voice: '', online: false });
  const dir = tmp(t), stages = [], seen = [];
  const code = GOOD.replace(/self\.wait\(2\)/g, 'self.wait(9)');
  const r = await renderVideo({ code, dir, name: 'kp', env: { ...process.env, FOLO_VIDEO_VOICE: 'system' }, onStage: s => stages.push(s), onChapter: n => seen.push(n) });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(stages, ['voice', 'render']);
  assert.deepEqual(seen, [1, 2]);   // 预演那一遍不报章节进度
  assert.deepEqual(r.voice, { engine: 'system', name: 'default', online: false });
  assert.ok(fs.readFileSync(path.join(dir, 'kp.mp4')).includes(Buffer.from('mp4a')), 'the film has an audio track');
});

test('narration: with "edge" and no voice named, the voice follows the language of the lines', t => {
  assert.equal(narrationLanguage(['构建工具会记住哪些文件变了。', '这就叫增量构建。']), 'zh');
  assert.equal(narrationLanguage(['Bazel 的 remote cache 和 remote execution 有什么区别？']), 'zh');
  assert.equal(narrationLanguage(['Change b, and a changes too?', 'So b = a copies nothing.']), 'en');
  assert.equal(narrationLanguage(['We call this 缓存 in Chinese, but the idea is the same everywhere.']), 'en');
  const dir = tmp(t), bin = path.join(dir, 'edge-tts');
  fs.writeFileSync(bin, '#!/bin/sh\n', { mode: 0o755 });
  const env = { PATH: dir, FOLO_CONFIG: path.join(dir, 'none.json') };
  assert.deepEqual(detectNarration({ ...env, FOLO_VIDEO_VOICE: 'edge' }), { engine: 'edge', bin, voice: '', online: true });
  assert.deepEqual(detectNarration({ ...env, FOLO_VIDEO_VOICE: 'edge:zh-CN-XiaoxiaoNeural' }), { engine: 'edge', bin, voice: 'zh-CN-XiaoxiaoNeural', online: true });
  assert.deepEqual(EDGE_VOICES, { zh: 'zh-CN-YunyangNeural', en: 'en-US-AndrewNeural' });
});

test('narration: each film gets the voice for its language, and its sound is mastered like the walkthrough video', { skip: (process.platform !== 'darwin' || !detectVideo(process.env, { fresh: true }).roots) && 'needs macOS and Manim' }, async t => {
  const { execFileSync } = await import('node:child_process');
  const py = path.join(detectVideo(process.env).roots.venv, 'bin', 'python');
  const dir = tmp(t), bins = path.join(dir, 'bin'), log = path.join(dir, 'voices.log');
  fs.mkdirSync(bins);
  // 假的 edge-tts：记下用了哪个声音，用 macOS 的 say 合成一段很小声的音频（真实的语音服务声音也偏小）
  fs.writeFileSync(path.join(bins, 'edge-tts'), `#!/bin/sh
for a in "$@"; do case "$a" in --text=*) text="\${a#--text=}";; esac; done
while [ $# -gt 0 ]; do case "$1" in --voice) echo "$2" >> ${JSON.stringify(log)};; --write-media) out="$2";; esac; shift; done
/usr/bin/say -o "$out.aiff" -- "$text" && /usr/bin/afconvert -f WAVE -d LEI16@24000 "$out.aiff" "$out.wav" && rm "$out.aiff" || exit 1
${JSON.stringify(py)} -W ignore -c 'import sys, wave, array
w = wave.open(sys.argv[1]); p = w.getparams(); a = array.array("h", w.readframes(p.nframes)); w.close()
a = array.array("h", (x // 4 for x in a))
o = wave.open(sys.argv[2], "wb"); o.setparams(p); o.writeframes(a.tobytes()); o.close()' "$out.wav" "$out" && rm "$out.wav"
`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${bins}${path.delimiter}${process.env.PATH}`, FOLO_VIDEO_VOICE: 'edge' };
  const zh = GOOD.replace(/self\.wait\(2\)/g, 'self.wait(9)').replace('"Change b, and a changes too?"', '"改了 b，a 怎么也跟着变了？"')
    .replace('"Assignment attaches a second name."', '"赋值只是多贴了一个名字。"').replace('"b equals a copies nothing."', '"b 等于 a，什么也没有复制。"');
  const probe = file => JSON.parse(execFileSync(py, ['-W', 'ignore', '-c', `import sys, json, av
sys.path.insert(0, sys.argv[1]); import folo_scene
with av.open(sys.argv[2]) as c:
    a, v = c.streams.audio[0], c.streams.video[0]
    print(json.dumps({"codec": a.codec_context.name, "rate": a.rate, "channels": a.channels, "kbps": round((a.bit_rate or 0) / 1000), "video": v.codec_context.name, "lufs": folo_scene._loudness(sys.argv[2])}))`, path.resolve('server'), file], { encoding: 'utf8' }));
  for (const [code, want] of [[zh, 'zh-CN-YunyangNeural'], [GOOD.replace(/self\.wait\(2\)/g, 'self.wait(9)'), 'en-US-AndrewNeural']]) {
    fs.rmSync(log, { force: true });
    const r = await renderVideo({ code, dir, name: 'kp', env });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(r.voice, { engine: 'edge', name: want, online: true });
    assert.deepEqual([...new Set(fs.readFileSync(log, 'utf8').trim().split('\n'))], [want]);
    const a = probe(path.join(dir, 'kp.mp4'));
    assert.equal(a.codec, 'aac'); assert.equal(a.rate, 48000); assert.equal(a.channels, 1); assert.equal(a.video, 'h264');
    assert.ok(a.kbps >= 64, `audio at ${a.kbps} kb/s`);   // 按 192k 编码；人声和停顿多，实际平均码率低一些（宣传片也是）
    assert.ok(Math.abs(a.lufs + 16) < 1.5, `film at ${a.lufs} LUFS, want about -16`);
  }
});
