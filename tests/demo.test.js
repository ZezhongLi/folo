// 演示模式：界面是英文时，模拟 Agent 的回复、知识点树、题目和讲义都是英文；界面是中文时还是中文。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { App, BROWSER_ACTIONS } from '../server/core.js';
import { startDemoAgent } from '../server/demo-agent.js';
import { BANK, DEMO_SYLLABUS } from '../server/demo-bank.js';
import { BANK_EN, DEMO_SYLLABUS_EN } from '../server/demo-bank-en.js';

const CJK = /[　-〿一-鿿＀-￯]/;
const act = (app, name, args = {}) => BROWSER_ACTIONS[name](app, args);
async function until(fn, what) {
  for (let i = 0; i < 400; i++) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 10)); }
  assert.fail('timed out waiting for ' + what);
}
function demo(t, language) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folo-demo-')));
  const app = new App(dir, { demo: true });
  const agent = startDemoAgent(app, { speed: 0 });
  t.after(() => { agent.stop(); for (const w of app.waiters) clearTimeout(w.timer); clearInterval(app._ticker); fs.rmSync(dir, { recursive: true, force: true }); });
  act(app, 'setUiLanguage', { language });
  return app;
}
/** 把演示流程走一遍：建主题、回答问题、确认知识点树和计划、出一组题、打开一份讲义。返回学习者会看到的全部文字。 */
async function walk(app, language) {
  const said = () => app.state().assistant.filter(m => m.role !== 'user');
  act(app, 'createTopic', { title: 'Python', language, explainLanguage: language, pace: 'scheduled' });
  await until(() => said().length >= 1, 'the first question');
  act(app, 'chat', { scope: 'assistant', text: language === 'en' ? 'Some experience. 14 days.' : '学过一点，14 天学完。' });
  await until(() => app.state().syllabus, 'the topics map');
  act(app, 'confirmSyllabus');
  await until(() => app.state().plan, 'the plan');
  assert.equal(app.state().plan.days, 14, 'the number of days is read from the answer');
  act(app, 'confirmPlan');
  await until(() => said().length >= 4, 'the plan confirmation');
  const { setId } = act(app, 'createSet', { count: 10, mode: 'mixed', scope: 'plan', picks: [] });
  const set = await until(() => { const s = app.state(setId).set; return s?.questions.length >= 10 && s; }, 'the questions');
  const kp = app.state().syllabus.chapters[0].points[0].id;
  act(app, 'requestLesson', { kpId: kp });
  const lesson = await until(() => app.state('', kp).lesson?.sections && app.state('', kp).lesson, 'the lesson');
  return { chat: said().map(m => m.text), syllabus: app.state().syllabus.chapters, questions: set.questions, lesson };
}

test('demo in English: replies, topics map, questions and lesson contain no Chinese', async t => {
  const seen = await walk(demo(t, 'en'), 'en');
  for (const [name, v] of Object.entries(seen)) assert.ok(!CJK.test(JSON.stringify(v)), `${name}: ${JSON.stringify(v).match(new RegExp('.{0,30}' + CJK.source + '.{0,30}'))?.[0]}`);
  assert.match(seen.chat[0], /demo mode/i);
});

test('demo in Chinese is unchanged', async t => {
  const seen = await walk(demo(t, 'zh'), 'zh');
  for (const [name, v] of Object.entries(seen)) assert.ok(CJK.test(JSON.stringify(v)), name);
});

test('the English demo bank mirrors the Chinese one and its code answers are what Python prints', t => {
  const ids = s => s.flatMap(c => c.points.map(p => p.id));
  assert.deepEqual(ids(DEMO_SYLLABUS_EN), ids(DEMO_SYLLABUS));
  const shape = b => b.map(q => `${q.type}:${q.kpIds.join('+')}`).sort();
  assert.deepEqual(shape(BANK_EN), shape(BANK));
  let python = true;
  try { execFileSync('python3', ['--version'], { stdio: 'ignore' }); } catch { python = false; }
  if (!python) return t.diagnostic('python3 not found: code answers not checked');
  for (const q of BANK_EN.filter(q => q.code)) {
    let out;
    try { out = execFileSync('python3', ['-c', q.code], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
    catch (e) { out = String(e.stderr).trim().split('\n').pop().split(':')[0]; }   // 报错的题：答案是异常的名字
    assert.equal(out, q.options['ABCDE'.indexOf(q.answer)], q.code);
  }
});
