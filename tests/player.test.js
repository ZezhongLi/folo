// 讲义页的视频播放器：字幕默认关着、点了才开并记住；章节是进度条上的分段；不用浏览器自带的控制条。
// 在 Node 里加载真正的 web/app.js（假的 DOM），不启动浏览器。
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, leftovers } from './fixtures/page-harness.mjs';

const VIDEO = { duration: 90, chapters: [{ title: 'Two', start: 30 }, { title: 'One <b>', start: 0 }] };
const player = (page, v = VIDEO) => page.run(`D = { topic: { language: 'en' } }; vplayer('/api/video?kp=a&v=2', ${JSON.stringify(v)})`);

test('player: no browser controls, the subtitle track is not on by default, chapters become parts of the progress bar', () => {
  const page = loadPage('zh');
  const html = player(page);
  assert.doesNotMatch(html, /<video[^>]*\scontrols\b/);
  assert.match(html, /<track kind="captions" srclang="en" label="CC" src="\/api\/video\?kp=a&v=2&f=vtt">/);
  assert.doesNotMatch(html, /<track[^>]*\bdefault\b/);
  assert.match(html, /data-vp="cc" aria-pressed="false"/);
  const segs = h => [...h.matchAll(/class="vpseg" data-from="([\d.]+)" data-to="([\d.]+)" data-title="([^"]*)" style="flex:([\d.]+) 1 0"/g)].map(m => m.slice(1));
  assert.deepEqual(segs(html), [['0', '30', 'One &lt;b&gt;', '30.00'], ['30', '90', 'Two', '60.00']]);
  // 第一章不从 0 开始、或者没有章节：前面补一段没有标题的
  assert.deepEqual(segs(player(page, { duration: 50, chapters: [{ title: 'Late', start: 10 }] })), [['0', '10', '', '10.00'], ['10', '50', 'Late', '40.00']]);
  assert.deepEqual(segs(player(page, { duration: 50 })), [['0', '50', '', '50.00']]);
});

test('player: every control is translated in the English interface', () => {
  const page = loadPage('en');
  const left = leftovers(player(page), s => page.run(`trString(${JSON.stringify(s)})`));
  assert.deepEqual(left, []);
});

/** 一个够 vpSetup / vpDo 用的假播放器：记下字幕轨的模式、画出来的字幕和存下的设置。 */
function fakePlayer(page) {
  page.run(`
    var __el = () => ({ textContent: '', hidden: true, value: 0, style: { setProperty() {}, left: '' }, dataset: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, classList: { toggle() {} }, getBoundingClientRect: () => ({ left: 0, right: 100, width: 100 }) });
    var __track = { mode: 'showing', activeCues: [{ text: 'Change b, and a changes too?' }] };
    var __video = { textTracks: [__track], currentTime: 3, duration: 90, paused: true, muted: false, volume: 1, playbackRate: 1, buffered: { length: 0 } };
    var __parts = { '.vpcap': __el(), '[data-vp=cc]': __el(), '.vpcur': __el(), '.vpbar': __el(), '.vpknob': __el(), '.vpch': __el(), '[data-vp=speed] b': __el(), '.vpvol': __el(), '.vpmenu': __el() };
    var __cls = new Set(['vp', 'paused', 'fresh']);
    var __vp = { dataset: { dur: '90' }, classList: { contains: c => __cls.has(c), toggle: (c, on) => (on ?? !__cls.has(c)) ? __cls.add(c) : __cls.delete(c), add: c => __cls.add(c), remove: c => __cls.delete(c) },
      querySelector: q => (q === 'video' ? __video : __parts[q] || null), querySelectorAll: () => [] };
  `);
  return {
    setup: () => page.run('vpSetup(__vp)'),
    press: what => page.run(`vpDo(__vp, ${JSON.stringify(what)})`),
    state: () => page.run(`({ mode: __track.mode, cc: __cls.has('cc'), shown: __parts['.vpcap'].hidden ? '' : __parts['.vpcap'].textContent, pressed: __parts['[data-vp=cc]'].attrs['aria-pressed'], saved: localStorage.getItem('folo-player') })`),
  };
}

test('player: subtitles start off; the CC button (or c) turns them on above the controls, and the choice is remembered', () => {
  const page = loadPage('zh');
  let p = fakePlayer(page);
  p.setup();
  assert.deepEqual({ ...p.state() }, { mode: 'disabled', cc: false, shown: '', pressed: 'false', saved: null });
  p.press('cc');
  assert.deepEqual({ ...p.state(), saved: JSON.parse(p.state().saved) }, { mode: 'hidden', cc: true, shown: 'Change b, and a changes too?', pressed: 'true', saved: { cc: true } });
  // 下一个视频（同一个浏览器）：照着记住的打开
  p = fakePlayer(page);
  p.setup();
  assert.equal(p.state().mode, 'hidden');
  p.press('cc');
  assert.deepEqual([p.state().mode, p.state().shown, JSON.parse(p.state().saved).cc], ['disabled', '', false]);
  // 倍速也记住
  page.run(`vpDo(__vp, 'rate', '1.5')`);
  assert.equal(page.run('__video.playbackRate'), 1.5);
  assert.equal(JSON.parse(p.state().saved).rate, 1.5);
});

test('player: while it has focus, keys control the video and the page shortcuts (n, /, ?) do not fire', () => {
  const page = loadPage('zh');
  fakePlayer(page);
  const key = k => page.run(`(() => { const e = { key: ${JSON.stringify(k)}, stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } }; return { what: vpKey(__vp, e), stopped: e.stopped, prevented: e.prevented }; })()`);
  assert.deepEqual({ ...key('c') }, { what: 'cc', stopped: true, prevented: true });
  assert.equal(page.run("__track.mode"), 'hidden');
  assert.deepEqual({ ...key('L') }, { what: 'fwd', stopped: true, prevented: true });
  assert.equal(page.run('__video.currentTime'), 13);
  for (const k of ['n', '/', '?']) assert.deepEqual({ ...key(k) }, { what: '', stopped: true, prevented: false });
  assert.deepEqual({ ...key('Tab') }, { what: '', stopped: false, prevented: false });   // Tab 照常移开焦点
});
