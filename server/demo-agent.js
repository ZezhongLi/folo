// 演示用的"假 Agent"：不需要 Claude，也能把整个流程走一遍。
// 它和真实的 Claude 走的是同一套工具（wait_for_event / add_questions / post_message ...）。
import { callLocal } from './tools.js';
import { BANK, DEMO_SYLLABUS } from './demo-bank.js';
import { demoLesson } from './demo-lesson.js';
import { BANK_EN, DEMO_SYLLABUS_EN } from './demo-bank-en.js';
import { demoLessonEn } from './demo-lesson-en.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function startDemoAgent(app, { speed = 1 } = {}) {
  const call = (name, args) => callLocal(app, name, args, { agentId: 'demo' });
  const say = text => call('post_message', { scope: 'assistant', text });
  const wait = ms => sleep(ms * speed);
  let stopped = false;
  // 界面是英文时，回复、知识点树、题库和讲义都用英文那一份
  const en = () => app.store.config().uiLanguage === 'en';
  const T = (zh, english) => (en() ? english : zh);
  const bank = () => (en() ? BANK_EN : BANK), syllabus = () => (en() ? DEMO_SYLLABUS_EN : DEMO_SYLLABUS);
  const list = a => a.join(en() ? ', ' : '、');
  const paceOf = t => {
    const m = String(t || '').match(/(\d+)\s*(?:天|days?)/i), d = String(t || '').match(/每天\s*(\d+)\s*(?:道|题)|(\d+)\s*questions?\s*(?:a|per|each)\s*day/i);
    return { days: m ? +m[1] : 0, daily: d ? +(d[1] || d[2]) : 0 };
  };
  const levelName = level => (level > 0.7 ? T('比较熟练', 'fairly fluent') : level > 0.35 ? T('有一定基础', 'some experience') : T('入门', 'beginner'));

  const handlers = {
    async 'topic.create'(p) {
      await wait(900);
      if (p.placement) {
        await call('save_syllabus', { chapters: syllabus() });
        return say(T(`好的，我们先用**摸底测试**看看你对「${p.title}」掌握到什么程度。\n\n测试已经可以开始：到「今日」页点 **开始摸底测试**（约 10 道客观题，不会的可以直接选"我不会"）。\n\n另外告诉我两件事：学习目标是什么？想多少天学完，或者每天做多少题？\n\n（当前是演示模式：回复由内置的模拟 Agent 生成，题库只有 Python。）`, `OK, let's start with a **placement quiz** to see how much of "${p.title}" you already know.\n\nIt is ready: open the **Today** page and press **Start the placement quiz** (about 10 objective questions; pick "I don't know" whenever you are not sure).\n\nTwo more things: what is your goal? And how many days do you have, or how many questions a day do you want?\n\n(This is demo mode: replies come from a built-in mock agent, and the question bank only covers Python.)`));
      }
      await say(T(`你好！我们来为「${p.title}」制定学习计划。先回答我几个问题（一条消息里回答就行）：\n\n1. 你现在的基础怎么样？（零基础 / 学过一点 / 比较熟）\n2. 学习目标是什么？（工作、数据分析、面试、兴趣……）\n3. 想**多少天内学完**，还是**每天做多少题**？\n4. 每天大约能学多长时间？\n\n（当前是演示模式：回复由内置的模拟 Agent 生成，题库只有 Python。）`, `Hi! Let's make a study plan for "${p.title}". A few questions first (one message is fine):\n\n1. How much do you know already? (new to it / some experience / fairly fluent)\n2. What is your goal? (work, data analysis, interviews, interest...)\n3. Do you want to finish **within a number of days**, or do **a number of questions a day**?\n4. About how long can you study each day?\n\n(This is demo mode: replies come from a built-in mock agent, and the question bank only covers Python.)`));
    },
    async 'sources.plan'(p) {
      await wait(800);
      const names = list((p.sources || []).map(x => x.title));
      return say(T(`（演示模式）真实使用时，Claude 会读「${names}」，保留现有的知识点，把资料挂到讲到它的知识点上，并为还没覆盖的内容补充新的知识点。`, `(Demo mode) In real use, Claude reads "${names}", keeps the existing points, links the material to the points it covers, and adds new points for what is not covered yet.`));
    },
    async 'lesson.generate'(p) {
      await wait(1400);
      const r = await call('save_lesson', (en() ? demoLessonEn : demoLesson)(p.kpId, p.point?.title || p.kpId));
      if (!r.saved) throw new Error((r.errors || []).join('; '));
    },
    async 'chat.message'(p) {
      await wait(1100);
      if (p.scope === 'question') return this.questionChat(p);
      const ctx = await call('get_context', {});
      if (ctx.topic?.placement === 'pending') { this.profile = p.text; return say(T('收到。做完摸底测试之后，我会结合结果和你的节奏来排计划。', 'Got it. After the placement quiz I will plan around your result and your pace.')); }
      if (!ctx.syllabus) {
        this.profile = p.text;
        await call('save_syllabus', { chapters: syllabus() });
        return say(T('收到。我根据你的情况生成了一份**知识点树草稿**（6 章 22 个知识点）。\n\n请到左侧「知识点」页看一下：没问题就点「确认知识点树」；想增删改，直接在这里告诉我。', 'Got it. I drafted a **topics map** for you (6 chapters, 22 points).\n\nHave a look on the **Topics map** page on the left. If it looks right, press **Confirm the topics map**; to add, drop or change something, tell me here.'));
      }
      if (ctx.syllabus.status === 'draft') return say(T('好的，我记下了。（演示模式不会真的修改知识点树）确认之后我就开始排计划。', 'Noted. (Demo mode does not actually change the topics map.) Once you confirm it, I will draft the plan.'));
      if (/薄弱|总结|weak|summar/i.test(p.text)) {
        const weak = ctx.focus.weak;
        return say(weak.length ? T('目前的薄弱点：', 'Your weak spots right now:') + '\n\n' + weak.slice(0, 5).map(k => `- **${k.title}** ${T('掌握度', 'mastery')} ${Math.round(k.mastery * 100)}%${k.notes[0] ? T('：', ': ') + k.notes[0] : ''}`).join('\n') : T('还没有明显的薄弱点，继续保持。', 'No clear weak spots yet. Keep going.'));
      }
      if (/今天|先学|today|first/i.test(p.text)) {
        const n = list(ctx.focus.newToday.map(k => k.title)) || T('（没有新的）', '(nothing new)');
        return say(T(`今天的新知识点：**${n}**。\n\n到期复习 ${ctx.focus.dueReview.length} 个知识点，今日已完成 ${ctx.progress.todayDone}/${ctx.progress.todayTarget} 题。点「开始今日练习」即可。`, `New today: **${n}**.\n\n${ctx.focus.dueReview.length} point(s) are due for review, and you have done ${ctx.progress.todayDone}/${ctx.progress.todayTarget} questions today. Press **Start today's practice** to begin.`));
      }
      if (/计划|调整|落后|plan|adjust|behind/i.test(p.text)) return say(T('可以的。真实的 Claude 会根据你的进度重新生成计划草稿，放到「计划」页让你确认。（演示模式不修改计划）', 'Sure. The real Claude would draft a new plan from your progress and put it on the **Plan** page for you to confirm. (Demo mode does not change the plan.)'));
      return say(T('（演示模式）真实使用时，Claude 会读取你的计划、掌握度和笔记来回答这个问题。', '(Demo mode) In real use, Claude reads your plan, mastery and notes to answer this.'));
    },
    async questionChat(p) {
      const q = p.question, ex = q.explanation || {};
      const reply = text => call('post_message', { scope: 'question', setId: p.setId, qid: p.qid, text });
      if (!p.revealed) return reply(T('**提示：** ', '**Hint:** ') + (q.hint || T('先回忆这个知识点的定义，再逐个排除选项。', 'Recall the definition first, then rule the options out one by one.')));
      const a = p.userAnswer;
      if (/错|wrong/i.test(p.text) && a && !a.correct) {
        const mine = Array.isArray(a.response) ? a.response.find(k => !q.answer.includes(k)) : null;
        const why = mine && ex.options?.[mine] ? T(`你选了 **${mine}**。`, `You chose **${mine}**. `) + ex.options[mine] : ex.summary;
        if (q.kpIds[0]) await call('append_note', { kpId: q.kpIds[0], kind: '误区', text: (mine && ex.options?.[mine]) || T(`「${q.stem.slice(0, 30)}」答错`, `Got "${q.stem.slice(0, 40)}" wrong`) });
        return reply(why + (ex.tip ? `\n\n${T('**记住一句话：**', '**One line to remember:**')} ${ex.tip}` : ''));
      }
      if (/例子|example/i.test(p.text)) return reply(ex.example ? T('再看几个例子：', 'A few more examples:') + '\n\n' + ex.example : ex.summary);
      if (/类似|变式|再来|similar/i.test(p.text)) return reply(T('好的，下一组题里我会放 2 道同类的变式题，换个角度考同一个知识点。', 'OK. The next set will include 2 variations that test the same point from another angle.'));
      return reply(ex.summary + (ex.tip ? '\n\n' + ex.tip : ''));
    },
    async 'syllabus.confirm'(p) {
      await wait(1000);
      if (p.planStatus !== 'missing') return;
      const { days, daily } = paceOf(this.profile);
      await call('save_plan', { mode: days || !daily ? 'deadline' : 'daily', days: days || 30, dailyCount: daily || 20, profile: { answers: this.profile || '' } });
      await say(T('知识点树已确认。我排了一份**学习计划草稿**，请到「计划」页查看：没问题就点「确认计划」。', 'Topics map confirmed. I drafted a **study plan**. Check it on the **Plan** page and press **Confirm plan** if it looks right.'));
    },
    async 'plan.confirm'() {
      await wait(700);
      await say(T('计划已确认，随时可以开始。回到「今日」页点 **开始今日练习** 吧。', "Plan confirmed. Go back to the **Today** page and press **Start today's practice** whenever you are ready."));
    },
    async 'set.generate'(p, ev) {
      const want = p.count, types = new Set(p.types);
      const valid = new Set(p.allocation.flatMap(g => g.points.map(k => k.id)));
      const pool = shuffle(bank().filter(q => types.has(q.type)));
      const picked = [];
      for (const g of p.allocation) {
        const ids = new Set(g.points.map(k => k.id));
        for (const q of pool) if (picked.length < want && !picked.includes(q) && q.kpIds.some(k => ids.has(k)) && picked.filter(x => x._g === g.kind).length < g.count) { q._g = g.kind; picked.push(q); }
      }
      for (const q of pool) if (picked.length < want && !picked.includes(q)) picked.push(q);
      const ctx = await call('get_context', {});
      const all = new Set((ctx.syllabus?.chapters || []).flatMap(c => c.points.map(x => x.id)));
      const fallback = [...valid][0];
      const out = picked.map(({ _g, _keywords, ...q }) => ({ ...q, kpIds: q.kpIds.filter(k => all.has(k)).length ? q.kpIds.filter(k => all.has(k)) : [fallback] }));
      for (let i = 0; i < out.length; i += 5) {
        await wait(i === 0 ? 1500 : 2200);
        if (stopped) return;
        try { await call('add_questions', { setId: p.setId, questions: out.slice(i, i + 5) }); }
        catch { return; } // 题组已经被用户结束
      }
      if (out.length < want) await call('complete_event', { eventId: ev.eventId, ok: true });
    },
    async 'answer.grade'(p) {
      await wait(1800);
      const src = [...BANK, ...BANK_EN].find(q => q.stem === p.stem);
      const text = p.response.toLowerCase();
      const hits = p.rubric.map((r, i) => (src?._keywords?.[i] || [r.slice(0, 2)]).some(w => text.includes(String(w).toLowerCase())));
      const score = hits.filter(Boolean).length / hits.length;
      const missing = p.rubric.filter((_, i) => !hits[i]);
      await call('save_grading', { setId: p.setId, qid: p.qid, score, rubricHits: hits, comment: missing.length ? T(`方向是对的，但还缺少：${missing.map(m => '「' + m + '」').join('、')}。`, `Right direction, but still missing: ${missing.join('; ')}.`) : T('要点都覆盖到了，表达清楚。', 'All the key points are covered, and clearly put.') });
    },
    async 'answer.explain'(p) {
      await wait(1600);
      const q = p.question, ex = q.explanation || {}, k = p.points[0];
      const r = p.userAnswer.response;
      const mine = Array.isArray(r) ? (r.find(x => !q.answer.includes(x)) || q.answer.find(x => !r.includes(x))) : null;
      const text = (mine && ex.options?.[mine] ? T(`你选了 **${r.join('、')}**，背后的思路很可能是：`, `You chose **${r.join(', ')}**. The thinking behind it was probably this: `) + ex.options[mine] : T('你的回答没有覆盖全部要点。', 'Your answer did not cover every key point.'))
        + (k ? '\n\n' + T(`结合你在「${k.title}」上的记录（作答 ${k.attempts} 次，掌握度 ${Math.round(k.mastery * 100)}%），这不是偶然失误，而是这个概念的模型还没建立好。`, `Given your record on "${k.title}" (${k.attempts} attempt(s), mastery ${Math.round(k.mastery * 100)}%), this is not a slip: the idea itself has not settled yet.`) : '')
        + (ex.tip ? '\n\n' + T(`**建议：** ${ex.tip} 明天的复习里我会放一道变式题来确认。`, `**Suggestion:** ${ex.tip} I will put a variation in tomorrow's review to check.`) : '');
      await call('save_feedback', { setId: p.setId, qid: p.qid, text });
      if (k) await call('append_note', { kpId: k.id, kind: '误区', text: (mine && ex.options?.[mine]) || T('简答要点不全', 'Short answer missed key points') });
    },
    async 'question.dispute'(p) {
      await wait(1800);
      const q = p.question;
      const ans = list(q.answer || []);
      const note = q.code
        ? T(`已用 python3 重新运行这段代码，结果与答案 **${ans}** 一致，题目无误。感谢反馈！`, `I ran the code again with python3 and the result matches the answer **${ans}**, so the question stands. Thanks for flagging it!`)
        : T(`已复核：答案 **${ans || '见参考答案'}** 正确。你反馈的「${p.reason}」有道理，之后出题我会把题干写得更明确。`, `Checked again: the answer **${ans || 'in the reference answer'}** is correct. Your point ("${p.reason}") is fair, and I will word later questions more clearly.`);
      await call('fix_question', { setId: p.setId, qid: p.qid, note });
    },
    async 'set.finished'(p) {
      await wait(1200);
      if (p.placement) {
        const ok = p.results.filter(r => r.result === 'correct'), level = ok.length / p.total;
        const known = new Set(ok.flatMap(r => r.kpIds));
        // 按水平调整知识点树：答对的基础知识点去掉，其余保留
        const chapters = syllabus().map(c => ({ ...c, points: c.points.filter(pt => !known.has(pt.id)) })).filter(c => c.points.length);
        await call('save_syllabus', { chapters });
        const { days, daily } = paceOf(this.profile);
        if (p.planStatus === 'missing') await call('save_plan', { mode: days || !daily ? 'deadline' : 'daily', days: days || (level > 0.6 ? 14 : 30), dailyCount: daily || 20, profile: { level: levelName(level), placement: `${ok.length}/${p.total}` } });
        return say(T(`摸底测试完成：答对 **${ok.length}/${p.total}**，水平大约是**${levelName(level)}**。\n\n我根据结果调整了知识点树（去掉了你已经会的 ${known.size} 个知识点），并从你还不会的地方开始排了计划。请到「知识点」和「计划」页确认。`, `Placement quiz done: **${ok.length}/${p.total}** correct, so your level is roughly **${levelName(level)}**.\n\nI adjusted the topics map (dropped ${known.size} point(s) you already know) and planned from what you do not know yet. Please confirm both on the **Topics map** and **Plan** pages.`));
      }
      const weak = p.points.filter(k => k.mastery < 0.6).slice(0, 3);
      const names = list(weak.map(k => '**' + k.title + '**'));
      await say(T(`${p.title} 完成：答对 **${p.correct}/${p.total}**，得分 ${p.score}。`, `${p.title} done: **${p.correct}/${p.total}** correct, score ${p.score}.`) + '\n\n' + (weak.length
        ? T(`还需要巩固：${names}。错题已进入错题本，明天的复习会优先安排这几个点。`, `Still to firm up: ${names}. The mistakes are in your mistakes book, and tomorrow's review starts with these points.`)
        : T('这组掌握得很好，可以继续下一组。', 'You have this set down. On to the next one.')));
    },
  };

  (async () => {
    while (!stopped) {
      const ev = await call('wait_for_event', { timeoutSec: 3600 });
      if (!ev.eventId) continue;
      try { await (handlers[ev.type]?.call(handlers, ev.payload, ev)); }
      catch (e) { process.stderr.write(`[demo-agent] ${ev.type}: ${e.message}\n`); try { await call('complete_event', { eventId: ev.eventId, ok: false, error: e.message }); } catch { /* ignore */ } }
    }
  })();
  return { stop() { stopped = true; } };
}
