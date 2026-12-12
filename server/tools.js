// Agent 工具定义：MCP 和 HTTP（/agent/call）共用。
const S = (properties, required = []) => ({ type: 'object', properties, required });
const str = d => ({ type: 'string', description: d });

const QUESTION = {
  type: 'object',
  description: 'One question. For single/multiple: options (array of strings, 2-8) + answer (option letter(s) by position: "A" or ["A","C"]). For truefalse: answer true|false. For short: reference + rubric.',
  properties: {
    type: { type: 'string', enum: ['single', 'multiple', 'truefalse', 'short'] },
    stem: str('Question text (Markdown allowed). Put code in `code`, not in a fenced block here.'),
    code: str('Optional code snippet shown under the stem (plain code, no fences).'),
    options: { type: 'array', items: { type: 'string' } },
    answer: { description: 'single: "B"; multiple: ["A","C"]; truefalse: true/false.' },
    reference: str('short only: model answer.'),
    rubric: { type: 'array', items: { type: 'string' }, description: 'short only: 2-4 key points used for grading.' },
    kpIds: { type: 'array', items: { type: 'string' }, description: 'Knowledge point ids from the syllabus (1-2).' },
    difficulty: { type: 'integer', minimum: 1, maximum: 5 },
    explanation: {
      type: 'object',
      properties: {
        summary: str('Core explanation: why the right answer is right (2-4 sentences).'),
        options: { type: 'object', description: 'Per option letter: why it is right / what misconception leads to it. e.g. {"A":"...","B":"..."}', additionalProperties: { type: 'string' } },
        example: str('Optional extra example (Markdown, may include a fenced code block).'),
        tip: str('Optional one-line rule to remember.'),
      },
      required: ['summary'],
    },
    hint: str('Optional hint that does not give away the answer.'),
    verified: { type: 'boolean', description: 'true if you actually ran the code to confirm the answer.' },
  },
  required: ['type', 'stem', 'kpIds', 'explanation'],
};

export const TOOLS = [
  { name: 'get_context', fn: 'toolGetContext',
    description: 'Start here. Returns the browser URL, current topic, syllabus with mastery, plan, today\'s progress and what to focus on.',
    inputSchema: S({}) },
  { name: 'wait_for_event', fn: 'waitForEvent', wait: true,
    description: 'Block until the learner does something in the browser (asks to generate a set, sends a chat message, submits a short answer, ...). Returns {eventId, type, payload} — payload.instructions says what to do. Returns {type:"idle"} on timeout: just call it again. Calling it again also marks the previous event as done.',
    inputSchema: S({ timeoutSec: { type: 'number', description: 'Max seconds to block (default 240).' } }) },
  { name: 'report_progress', fn: 'toolReportProgress',
    description: 'Show a short progress line in the browser while working on an event.',
    inputSchema: S({ eventId: str('eventId'), text: str('e.g. "正在出题 6/20"') }, ['eventId', 'text']) },
  { name: 'complete_event', fn: 'toolCompleteEvent',
    description: 'Mark an event finished. Only needed to report a failure (ok:false, error) — otherwise calling wait_for_event again is enough.',
    inputSchema: S({ eventId: str('eventId'), ok: { type: 'boolean' }, error: str('Shown to the learner when ok is false.') }, ['eventId']) },
  { name: 'create_topic', fn: 'toolCreateTopic',
    description: 'Create a learning topic (only when the learner asked for it in the terminal; in the browser they create it themselves).',
    inputSchema: S({ title: str('e.g. "Python"'), goal: str('What the learner wants to achieve.'), language: str('Language code for question text, e.g. "zh" or "en".'), explainLanguage: str('Language code for explanations and chat, e.g. "zh".'), placement: { type: 'boolean', description: 'true if the learner wants a placement quiz before planning.' } }, ['title']) },
  { name: 'save_syllabus', fn: 'toolSaveSyllabus',
    description: 'Save the knowledge tree (draft until the learner confirms it in the browser). Keep existing point ids when revising. Returns the generated ids.',
    inputSchema: S({
      chapters: { type: 'array', items: S({ id: str('optional short ascii id'), title: str('chapter title'), points: { type: 'array', items: S({ id: str('optional, e.g. "collections.list-slicing"'), title: str('point title'), summary: str('optional one line') }, ['title']) } }, ['title', 'points']) },
    }, ['chapters']) },
  { name: 'save_plan', fn: 'toolSavePlan',
    description: 'Save the study plan (draft until confirmed). Follow payload.pace of the event you are handling. pace "self" (self-paced): no dates — just call save_plan({pace:"self", profile}); the server builds the path of stops from the knowledge tree, or pass `schedule` as the ordered stops. pace "scheduled": mode "deadline" (finish in `days` days) or mode "daily" (`dailyCount` questions per day); the server builds the day-by-day schedule unless you pass `schedule`. If the learner chose a pace themselves and you omit `pace`, their choice is kept.',
    inputSchema: S({
      pace: { type: 'string', enum: ['self', 'scheduled'], description: 'self = self-paced, no dates; scheduled = calendar.' },
      mode: { type: 'string', enum: ['deadline', 'daily'] }, days: { type: 'integer' }, dailyCount: { type: 'integer' }, startDate: str('YYYY-MM-DD, default today'),
      schedule: { type: 'array', description: 'Optional explicit order: one item per day (scheduled) or per stop (self-paced, 1-3 points each).', items: S({ newPoints: { type: 'array', items: { type: 'string' } }, count: { type: 'integer' }, note: str('optional') }) },
      profile: { type: 'object', description: 'What you learned about the learner: {level, goal, minutesPerDay, ...}' },
    }) },
  { name: 'add_questions', fn: 'toolAddQuestions',
    description: 'Add a batch of questions to a set that is being generated. Send batches of ~5. Invalid questions are rejected with reasons; valid ones in the same call are kept.',
    inputSchema: S({ setId: str('from the set.generate event'), questions: { type: 'array', items: QUESTION } }, ['setId', 'questions']) },
  { name: 'save_grading', fn: 'toolSaveGrading',
    description: 'Grade a short-answer response.',
    inputSchema: S({ setId: str('setId'), qid: str('qid'), score: { type: 'number', description: '0..1' }, rubricHits: { type: 'array', items: { type: 'boolean' }, description: 'One boolean per rubric item.' }, comment: str('1-2 sentences for the learner.') }, ['setId', 'qid', 'score']) },
  { name: 'save_feedback', fn: 'toolSaveFeedback',
    description: 'Save a personalised analysis of the learner\'s answer to one question (Markdown).',
    inputSchema: S({ setId: str('setId'), qid: str('qid'), text: str('Markdown') }, ['setId', 'qid', 'text']) },
  { name: 'post_message', fn: 'toolPostMessage',
    description: 'Send a chat message to the browser: scope "assistant" (topic-level chat) or "question" (sidebar of one question; needs setId and qid). Markdown allowed.',
    inputSchema: S({ scope: { type: 'string', enum: ['assistant', 'question'] }, setId: str('for scope question'), qid: str('for scope question'), text: str('Markdown') }, ['text']) },
  { name: 'fix_question', fn: 'toolFixQuestion',
    description: 'Resolve a reported question. `note` tells the learner the verdict. Pass `patch` (any question fields) only if the question must change; the server regrades the learner\'s answer.',
    inputSchema: S({ setId: str('setId'), qid: str('qid'), note: str('Verdict for the learner.'), patch: { type: 'object', description: 'Fields to change, same shape as a question.' } }, ['setId', 'qid', 'note']) },
  { name: 'append_note', fn: 'toolAppendNote',
    description: 'Append a one-line note to a knowledge point (stored in notes/<kpId>.md and used for future question generation).',
    inputSchema: S({ kpId: str('knowledge point id'), kind: { type: 'string', enum: ['误区', '要点', '例子'] }, text: str('One line.') }, ['kpId', 'text']) },
  { name: 'save_lesson', fn: 'toolSaveLesson',
    description: 'Save the lesson (tutorial) for ONE knowledge point, in answer to a lesson.generate event. Send the whole lesson each time. The server validates it and returns {ok:false, errors:[...]} without saving if anything is off — fix those and call again. See the "Writing a lesson" section of the skill for the format and the diagram rules.',
    inputSchema: S({
      kpId: str('knowledge point id from the event'),
      title: str('Lesson title, usually the point title.'),
      minutes: { type: 'integer', description: 'Estimated reading time, 2-6.' },
      sections: { type: 'array', description: 'Ordered sections; kinds in this fixed order, each at most once: oneliner → concept → walkthrough → foryou → pitfalls → cheatsheet → check. oneliner and concept are required. Shapes: {kind:"oneliner", text, why?} · {kind:"concept"|"foryou", blocks:[block]} · {kind:"walkthrough", code, lang?, steps:[{lines:[1-based line numbers], text, svg?: drawing of the state after this step — same viewBox and positions in every step}], verified?, output?, predict?: hide the output until the last step} · {kind:"pitfalls", items:[{think, actually, yours?}]} · {kind:"cheatsheet", rows:[[when, what]]} · {kind:"check", items:[{q, options:[2-4 strings], answer: 0-based index, why}]}. A block is one of: {type:"text", text} · {type:"code", code, lang?, caption?} · {type:"callout", tone:"key"|"tip"|"warn", text} · {type:"table", head?, rows} · {type:"diagram", svg, caption} · {type:"diagram", compare:{left:{title, code?|points?, lang?}, right:{...}}, caption} · {type:"widget", html, caption, fallback} (one small self-contained interactive, see the skill).', items: { type: 'object' } },
    }, ['kpId', 'title', 'sections']) },
  { name: 'get_detail', fn: 'toolGetDetail',
    description: 'Read details on demand. ref: syllabus | plan | assistant | wrongbook | set:<setId> | question:<setId>/<qid> | thread:<setId>/<qid> | kp:<kpId> | lesson:<kpId> | video:<kpId>',
    inputSchema: S({ ref: str('see description') }, ['ref']) },
];

// 读学习者自己的资料（见 sources.js）。单独列出来：没有资料功能时只用上面的 TOOLS。
const SID = str('sourceId from get_context / payload.sources');
export const SOURCE_TOOLS = [
  { name: 'source_map', fn: 'toolSourceMap', local: true,
    description: 'Map of one learner source: for a PDF its bookmarks (or the first line of each page); for a folder its files with line counts, titles and top-level symbols. Use `under` to look inside one folder of a big source, `pages:[a,b]` for a page range, `file` for one PDF inside a folder. Start here before reading.',
    inputSchema: S({ sourceId: SID, under: str('optional folder path inside the source'), pages: { type: 'array', items: { type: 'integer' }, description: 'optional [first, last] PDF page numbers' }, file: str('optional file inside the source') }, ['sourceId']) },
  { name: 'read_source', fn: 'toolReadSource', local: true,
    description: 'Read the original text of a learner source: PDF pages (pages:[a,b] or page) or lines of a text/code file (file + lines:[a,b]). Each line of a text/code file starts with its line number and a tab — never copy those numbers into a quote. Returns at most ~12k characters; continue with `next`.',
    inputSchema: S({ sourceId: SID, file: str('file path inside the source (see source_map); optional when the source is one file'), pages: { type: 'array', items: { type: 'integer' } }, page: { type: 'integer' }, lines: { type: 'array', items: { type: 'integer' } } }, ['sourceId']) },
  { name: 'search_source', fn: 'toolSearchSource', local: true,
    description: 'Keyword search over the learner\'s sources (all of them, or one with sourceId). Matches words, not meaning. Returns the 10 best passages with their place (file, page or lines) and a snippet; then read_source around them.',
    inputSchema: S({ query: str('words to look for'), sourceId: str('optional: only this source') }, ['query']) },
  { name: 'add_source', fn: 'toolAddSource', local: true, terminalOnly: true, ctx: true,
    description: 'Propose a file or folder on this computer as learning material for the current topic (only when the learner asked for it in the terminal). It is NOT read until the learner confirms it on the Sources page.',
    inputSchema: S({ path: str('absolute path (or ~/...) of a PDF, a notes folder or a code repository'), title: str('optional display name') }, ['path']) },
];
// 视频讲解（见 video.js）。本机装了 Manim 才有用；渲染要等，所以和 wait_for_event 一样是异步的。
export const VIDEO_TOOLS = [
  { name: 'save_video', fn: 'toolSaveVideo', video: true, ctx: true,
    description: 'Render and save the short animated explainer for ONE knowledge point, in answer to a video.generate event. `code` is one complete Manim (Community edition) Python script as described in the "Making a lesson video" section of the skill. The call blocks while the video renders (up to about 4 minutes). Returns {ok:false, errors:[...]} when the script is rejected or fails to render — fix those and call again with the whole script; {final:true} means stop trying.',
    inputSchema: S({ kpId: str('knowledge point id from the event'), title: str('Video title, usually the lesson title.'), code: str('The whole Python script: `from manim import *`, `from folo_scene import *`, then `class Lesson(LessonScene):` with construct().') }, ['kpId', 'title', 'code']) },
];
export const ALL_TOOLS = [...TOOLS, ...SOURCE_TOOLS, ...VIDEO_TOOLS];
/** 后台进程能不能渲染视频：本机装了 Manim，而且有沙盒（场景代码是 Python，后台进程不能不加隔离地运行它）。 */
const bgVideo = app => { const v = app?.videoInfo?.(); return !!(v?.available && v.sandbox); };
/** 某个 App 能用的工具：没有资料功能时不列资料工具；后台进程不列只给终端会话的工具，不能渲染视频时也不列视频工具。 */
export const toolsFor = (app, { background = false } = {}) => ALL_TOOLS.filter(t => (!t.local || app?.sources) && (!t.video || (app?.opts?.video && (!background || bgVideo(app)))) && !(background && t.terminalOnly));

const BY_NAME = Object.fromEntries(ALL_TOOLS.map(t => [t.name, t]));

/** 直接在本进程里调用工具。 */
export async function callLocal(app, name, args = {}, ctx = {}) {
  const t = BY_NAME[name];
  if (!t) throw new Error(`unknown tool: ${name}`);
  if ((t.local && !app.sources) || (t.video && !app.opts?.video)) throw new Error(`${name} is only available in the local version`);
  app.touch(ctx.agentId, ctx.agentName);
  const out = t.wait || t.ctx ? await app[t.fn](args || {}, ctx) : app[t.fn](args || {});
  app.touch(ctx.agentId);
  return out ?? { ok: true };
}
