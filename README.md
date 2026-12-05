# Folo

English · [中文](README.zh-CN.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo/folo-lockup-en-dark.svg">
  <img src="docs/logo/folo-lockup-en.svg" alt="Folo" width="150">
</picture>

**Learn anything with Claude Code as your tutor.** Type `/learn` in Claude Code and a study page opens in your browser. Claude plans the topic with you, writes short lessons and practice questions, explains your mistakes and answers follow-ups. You study in the browser, and all your data stays in a folder on your own computer.

![A practice question in Folo: the answer is marked, and Claude explains the mistake in the side panel](docs/screenshots/practice.png)

- No API key: it uses your Claude Code subscription.
- No `npm install`: zero dependencies, Node 20 or later.
- The page is in Chinese or English, and each topic can have its own question and explanation language.

> Looking for the RSS reader called Folo? That is [RSSNext/Folo](https://github.com/RSSNext/Folo), a different project.

## Install

You need Node.js 20 or later and Claude Code (the command line or the Code tab of the desktop app).

```bash
npx github:ZezhongLi/folo install
```

This installs the program to `~/.folo/app` and adds a global `/learn` skill. After that, type `/learn` in any Claude Code session.

The first time, Claude asks where to keep your study data (default `~/Documents/Folo`). To move it later: `node ~/.folo/app/bin/folo.js setup <new folder>`.

- **Upgrade**: run the same `install` command again. Study data is not touched.
- **Install somewhere else**: set the `FOLO_HOME` environment variable.

### Alternative: turn one folder into a study folder

```bash
npx github:ZezhongLi/folo init ~/my-studies
cd ~/my-studies && claude      # accept the trust prompt, then type /learn
```

Here Claude calls Folo's tools directly over MCP, and the study data lives in that folder.

`init` writes a `.mcp.json` and a `.claude/settings.json` into the folder. The settings file pre-approves Folo's own tools, opening `http://127.0.0.1:*`, and `python3` commands (Claude runs code to check the questions it writes). Edit that file if you would rather be asked each time.

### Look around without Claude

```bash
npx github:ZezhongLi/folo demo
```

This starts the page with a built-in mock agent and 12 Python questions. The demo content is in English or Chinese, following the page language. Open the address printed in the terminal (default http://127.0.0.1:4317).

### Run from source

```bash
git clone https://github.com/ZezhongLi/folo.git
node folo/bin/folo.js init ~/my-studies
npm test                                  # inside folo/
```

## Starting and stopping the page service

The study page is served by a local service (default http://127.0.0.1:4317). `/learn` starts it, and it keeps running after the session ends. It does not start by itself after a reboot; type `/learn` again, or:

```bash
node ~/.folo/app/bin/folo.js open      # start the service if needed, then open the page
node ~/.folo/app/bin/folo.js stop      # stop the service
node ~/.folo/app/bin/folo.js where     # show where your study data is
```

`folo serve <folder>` runs the service in the foreground. The service only listens on `127.0.0.1` and rejects requests from other sites.

## What you can do

**Topics, plans and pace.** Create a topic and Claude drafts a map of what to learn and a plan. Each topic is either *Self-paced* (an ordered path with no dates and no "behind") or *Scheduled* (a calendar with daily targets, where you can catch up on a missed day or study ahead). You can switch at any time without losing anything. Reviews follow real spacing (1, 2, 4, 7, 15 days) in both.

| Today | Plan |
|---|---|
| ![The Today page: today's tasks, progress and streak](docs/screenshots/today.png) | ![The Plan page: a two-week calendar of topics](docs/screenshots/plan.png) |

**Placement quiz (optional).** About 10 questions sampled from easy to hard. Claude uses the result to trim what you already know and start the plan where you actually are.

**Lessons before practice.** Each point has a short lesson written for you: the one-line idea, the core concept with drawings, code walked through step by step, common pitfalls, a cheat sheet and an ungraded self-check. Lessons can include step-through diagrams and small interactive widgets. Widgets run in an isolated frame with no network access and no access to the page or your data. Lessons are never graded; mastery comes only from answering questions.

![A lesson: the idea in one line, then the core concept with a diagram](docs/screenshots/lesson.png)

**Practice.** Multiple choice, fill-in and short answer. Objective questions are graded by fixed rules, not by the AI. Each question has a side panel for hints and follow-up questions. Sets can be timed.

**Learn from your own material.** Add PDFs with a text layer, folders of Markdown or text notes, or code repositories. Folo reads and indexes them itself, and Claude reads only the pages or lines it needs. Every question on such a point must carry a sentence quoted from the material, which Folo checks word for word; questions whose quote cannot be found are rejected. Files that look like secrets (`.env`, private keys, files with API keys) and anything ignored by `.gitignore` are skipped, and whole disks, home directories and dot folders cannot be added. When Claude suggests a path in the terminal, nothing is read until you confirm it on the Sources page.

**Mistakes, stats and editing.** A mistakes book, daily volume and accuracy charts, a mastery heat map, and a history of sets. You can edit the topic map by hand, and rename, reset, restart, archive or delete a topic. Reset and delete move the old data to `.trash/` in your study folder; nothing is destroyed automatically.

| Topics map | Stats | Mistakes |
|---|---|---|
| ![The topics map with mastery per point](docs/screenshots/topics-map.png) | ![Questions and accuracy per day](docs/screenshots/stats.png) | ![The mistakes book](docs/screenshots/mistakes.png) |

**Voice input (optional).** If a local Whisper is installed (`brew install whisper-cpp` plus a model in `~/.folo/models/`), a microphone button appears in the input boxes. Audio is transcribed on your machine and never uploaded. Run `node ~/.folo/app/bin/folo.js voice` to see whether it was found and why not. Folo never downloads a model for you.

**Video explainers (optional).** If [Manim](https://www.manim.community/) (the open-source animation engine behind 3Blue1Brown's videos) is installed, each lesson gets a "Make the video" card: Claude writes the narration and the animation code, your computer renders a 1–2 minute film with chapters and subtitles, and it plays on the lesson page. Install it with `uv tool install manim` (or `pipx install manim`); the card appears within a minute. Nothing is uploaded. By default the film has subtitles and no sound; for spoken narration set `"videoVoice"` in `~/.folo/config.json` (or `FOLO_VIDEO_VOICE`) to `"system"` / `"system:<voice>"` (the macOS voice, fully local) or `"edge:<voice>"`, for example `"edge:en-US-AndrewNeural"` (Microsoft neural voices through `uv tool install edge-tts`; this sends the narration text, and nothing else, to Microsoft through the unofficial Edge read-aloud endpoint). The code Claude writes runs in a macOS sandbox with no network access; on other systems only a terminal `/learn` session can render. Without LaTeX installed, formulas are drawn as plain text. Set `FOLO_VIDEO=off` to turn the feature off.

## Background Claude

Normally, generating questions, answering your questions and grading short answers wait for a `/learn` session in the terminal; when it stops, requests queue and the page shows "Claude offline". With **Background Claude** switched on (click the Claude status at the top right), the service starts a headless `claude -p` to handle them.

- Off by default. The setting is stored in `folo.json` (`background.enabled`).
- **Subscription only.** Before starting the child process, Folo removes `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, the Bedrock / Vertex / Foundry switches and similar variables that would move you to API billing. If your Claude Code settings configure `apiKeyHelper` or those variables, the background process does not start and the page says why.
- One process at a time; it exits after 5 idle minutes. A terminal session always takes priority.
- The background process can only call Folo's own tools. It cannot run code, so its questions are not marked "verified".
- On failure (Claude not installed, not logged in, usage limit, crash) the request goes back to the queue and is retried with backoff. The log is at `.folo/background.log` in your study folder.

## Backup and moving: export and import

```bash
node ~/.folo/app/bin/folo.js export my-studies.json
node ~/.folo/app/bin/folo.js import my-studies.json
```

The file holds everything under `topics/`. On import, an existing topic with the same name is moved to `.trash/` first. Both are also in the settings menu at the top right of the page. Source material itself is not exported.

## How it works

```
Claude Code ──MCP (stdio)──► folo service ◄──HTTP + SSE──► browser
  /learn skill: loop           reads and writes              questions · lessons · chat
  wait_for_event → handle      the study folder
                            └─ with Background Claude on and no terminal session,
                               the service starts claude -p to run the same loop
```

- Every action in the browser that needs Claude becomes an **event** in `.folo/events.json`.
- Claude blocks on `wait_for_event`, then calls tools such as `add_questions` and `post_message`. The service writes the files and tells the browser to refresh.
- While Claude is offline, events queue. Answering objective questions, reading explanations and redoing mistakes never need Claude.
- Grading of objective questions, mastery, spaced review and scheduling are computed by the service with fixed rules.

## For developers

The layout of the study folder, the code layout and how to run the tests are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Feedback and contributing

Found a bug or have an idea? Please [open an issue](https://github.com/ZezhongLi/folo/issues). This project does not accept pull requests at the moment; see [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately as described in [SECURITY.md](SECURITY.md).

Folo is an independent project. It is not affiliated with Anthropic, and it is unrelated to [RSSNext/Folo](https://github.com/RSSNext/Folo), the RSS reader that shares the name.

## License

[MIT](LICENSE)
