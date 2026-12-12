// 英文界面：字典和句式能把界面文字翻译出来，内容文字保持不动。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
function load(lang) {
  const ctx = { U: { lang }, document: {}, NodeFilter: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB, 'i18n.js'), 'utf8') + ';this.trString = trString; this.EXACT = EXACT;', ctx);
  return ctx;
}

test('english: exact strings, sentence patterns and server texts', () => {
  const { trString: t } = load('en');
  assert.equal(t('今日'), 'Today');
  assert.equal(t('  提交 '), '  Submit ');                       // 保留两侧空白
  assert.equal(t('11 月 11 日 星期三 · 计划第 5 天 / 共 30 天'), 'Wed, Nov 11 · Day 5 of 30');
  assert.equal(t('11 月 11 日 星期三'), 'Wed, Nov 11');
  assert.equal(t('晚上好，继续今天的 Python 吧'), 'Good evening — keep going with Python');
  assert.equal(t('第 2 组 · 错题重练'), 'Set 2 · Redo mistakes');
  assert.equal(t('第 1 组 · 混合 · 2026-11-11-01 · 已完成'), 'Set 1 · Mixed · 2026-11-11-01 · finished');
  assert.equal(t('你选了 A、C，正确答案是 B'), 'You chose A, C — the answer is B');
  assert.equal(t('10 道题已全部生成'), 'All 10 questions are ready');
  assert.equal(t(' 补上这一天 · 10 题'), ' Make up this day · 10 questions');
  assert.equal(t(' 提前学这一天 · 5 题'), ' Practise ahead · 5 questions');
  assert.equal(t('今日练习会先补上之前落下的 2 个知识点'), "Today's practice starts with 2 topics missed earlier");
  assert.equal(t('已补上'), 'Made up');
  assert.equal(t('11 月 15 日 星期日 · 已学 10 / 22 个知识点'), 'Sun, Nov 15 · 10 of 22 topics learned');
  assert.equal(t('学习路径 · 已确认'), 'Learning path · confirmed');
  assert.equal(t(' 学下一站 · 10 题'), ' Learn the next stop · 10 questions');
  assert.equal(t('22 个知识点，按自己的节奏学'), '22 topics, at your own pace');
  assert.equal(t(' 再练这一天 · 10 题'), ' Practise this day again · 10 questions');
  assert.equal(t('正在出题 6/20'), 'Writing questions 6/20');
  assert.equal(t('· 新知识点 5 · 到期复习 3 · 薄弱点 2'), '· New topics 5 · Due review 3 · Weak spots 2');
  assert.equal(t('还有一组练习没有完成，请先完成或结束它。'), 'A set is still in progress. Finish or end it first.');
  assert.equal(t('1 天'), '1 day');
  assert.equal(t('5 天'), '5 days');
  // 单数：数字正好是 1 时不用复数
  assert.equal(t('先学再练 · 1 个新知识点'), 'Learn first, then practise · 1 new topic');
  assert.equal(t('先学再练 · 2 个新知识点'), 'Learn first, then practise · 2 new topics');
  assert.equal(t('1 个知识点'), '1 topic');
  assert.equal(t('11 个知识点'), '11 topics');
  assert.equal(t('21 道错题'), '21 mistakes');
  assert.equal(t('1 道题待重练'), '1 question to redo');
  assert.equal(t('11 月 15 日 星期日 · 已学 1 / 33 个知识点'), 'Sun, Nov 15 · 1 of 33 topics learned');
  // 被标签拆开的半句话、中文标点
  assert.equal(t('接下来：'), 'Next: ');
  assert.equal(t('」'), '”');
  assert.equal(t('「第 2 组 · 混合」会从练习记录里移除，并放进学习文件夹的 .trash 里。掌握度、每日统计和错题本不变。'), '“Set 2 · Mixed” will be removed from your history and moved to .trash in the study folder. Mastery, daily stats and the mistakes book stay as they are.');
  assert.equal(t('已反馈「答案有误」· AI 老师正在复核…'), 'Reported “Wrong answer key” · Your tutor is rechecking…');
});
test('english: content that is not interface text is left alone', () => {
  const { trString: t } = load('en');
  for (const s of ['默认参数的值在函数定义时只计算一次。', '列表切片', 'Python', 'print(a[-2:])', '']) assert.equal(t(s), s);
});
test('chinese: nothing is changed', () => {
  const { trString: t } = load('zh');
  assert.equal(t('今日'), '今日');
  assert.equal(t('第 2 组 · 错题重练'), '第 2 组 · 错题重练');
});
test('every dictionary entry has a non-Chinese translation', () => {
  const { EXACT } = load('en');
  const bad = Object.entries(EXACT).filter(([k, v]) => typeof v !== 'string' || /[㐀-鿿]/.test(v));
  assert.deepEqual(bad, []);
  assert.ok(Object.keys(EXACT).length > 250);
});
