# Folo

English · [中文](README.zh-CN.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo/folo-lockup-en-dark.svg">
  <img src="docs/logo/folo-lockup-en.svg" alt="Folo" width="150">
</picture>

**Learn anything with the AI tool you already use as your tutor.** Type `/learn` in Claude Code (`$learn` in Codex) and a study page opens in your browser. Your tutor plans the topic with you, writes short lessons and practice questions, explains your mistakes and answers follow-ups. You study in the browser, and all your data stays in a folder on your own computer.

**A 2:40 walkthrough** of the study flow: install, start a topic, placement quiz, lessons, practice, review, your own material and progress. In English, with subtitles. Waits for the tutor and the video render are sped up, and the film labels each one.

https://github.com/user-attachments/assets/0f321318-7128-45e1-a450-4b6db6d081c0

![A practice question in Folo: the answer is marked, and the tutor explains the mistake in the side panel](docs/screenshots/practice.png)

- Works with Claude Code, Codex and other AI tools, on whichever model they run. See [Which AI tools work](#which-ai-tools-work).
- No API key: it uses the sign-in of the AI tool you have.
- No `npm install`: zero dependencies, Node 20 or later.
- The page is in Chinese or English, and each topic can have its own question and explanation language.

> Looking for the RSS reader called Folo? That is [RSSNext/Folo](https://github.com/RSSNext/Folo), a different project.

## Install

You need Node.js 20 or later and an AI tool such as Claude Code (the command line or the Code tab of the desktop app) or Codex.

```bash
npx github:ZezhongLi/folo install
```

This installs the program to `~/.folo/app` and adds a global `learn` skill to `~/.claude/skills` and `~/.agents/skills`. After that, type `/learn` in Claude Code, `$learn` in Codex, or say "start studying" in another tool.

The first time, it asks where to keep your study data (default `~/Documents/Folo`). To move it later: `node ~/.folo/app/bin/folo.js setup <new folder>`.

It then asks once whether you want the two optional features, [video explainers](#what-you-can-do) and voice input. For the ones you pick it shows every command it would run, with download sizes and what leaves your computer, and installs them only after you agree (on macOS; elsewhere it points you to the steps). You can ask it later too ("set up voice input"); `node ~/.folo/app/bin/folo.js extras` shows what is installed.

- **Upgrade**: run the same `install` command again. Study data is not touched.
- **Install somewhere else**: set the `FOLO_HOME` environment variable.

### Alternative: turn one folder into a study folder

```bash
npx github:ZezhongLi/folo init ~/my-studies
cd ~/my-studies
claude      # accept the trust prompt, then type /learn
codex       # or this: accept the trust prompt, then type $learn
```

Here the AI tool calls Folo's tools directly over MCP, and the study data lives in that folder.

`init` writes the MCP settings for Claude Code (`.mcp.json`, `.claude/settings.json`), Codex (`.codex/config.toml`) and Cursor (`.cursor/mcp.json`). The Claude Code and Codex settings pre-approve Folo's own tools; the Claude Code settings also pre-approve opening `http://127.0.0.1:*` and `python3` commands (it runs code to check the questions it writes). Edit those files if you would rather be asked each time.

With Codex this is the better way: its sandbox blocks the command-line way used by the global skill until you approve each command.

### Which AI tools work

| AI tool | In the terminal | In the background | How to start |
|---|---|---|---|
| Claude Code | Yes | Yes | `/learn` |
| Codex | Yes | Yes | `$learn` |
| Cursor, OpenCode, Gemini CLI, others | Should work, not tested | No | Say "start studying" |

A tool works in the terminal if it reads skills from `~/.agents/skills` or `~/.claude/skills` and can run commands, or if it supports MCP. For MCP, add this to its settings, and let one tool call take at least 10 minutes (waiting for you on the page is one long call):

```json
{ "mcpServers": { "folo": { "command": "node", "args": ["<path to folo>/server/index.js", "--workspace", "<your study folder>"] } } }
```

The model is whichever one that tool runs, local ones included. It has to be good at calling tools, and needs room for about 55,000 characters of instructions. Folo checks the form of every question but mostly cannot tell whether the marked answer is right, so weaker models mean more wrong answers.

Background mode is limited to tools that can be restricted to Folo's own tools, because the background process reads your material while nobody is watching.

### Look around without an AI tool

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

**Topics, plans and pace.** Create a topic and the tutor drafts a map of what to learn and a plan. Each topic is either *Self-paced* (an ordered path with no dates and no "behind") or *Scheduled* (a calendar with daily targets, where you can catch up on a missed day or study ahead). You can switch at any time without losing anything. Reviews follow real spacing (1, 2, 4, 7, 15 days) in both.

| Today | Plan |
|---|---|
| ![The Today page: today's tasks, progress and streak](docs/screenshots/today.png) | ![The Plan page: a two-week calendar of topics](docs/screenshots/plan.png) |

**Placement quiz (optional).** About 10 questions sampled from easy to hard. Your tutor uses the result to trim what you already know and start the plan where you actually are.

**Lessons before practice.** Each point has a short lesson written for you: the one-line idea, the core concept with drawings, code walked through step by step, common pitfalls, a cheat sheet and an ungraded self-check. Lessons can include step-through diagrams and small interactive widgets. Widgets run in an isolated frame with no network access and no access to the page or your data. Lessons are never graded; mastery comes only from answering questions.

![A lesson: the idea in one line, then the core concept with a diagram](docs/screenshots/lesson.png)

**Practice.** Multiple choice, fill-in and short answer. Objective questions are graded by fixed rules, not by the AI. Each question has a side panel for hints and follow-up questions. Sets can be timed.

**Learn from your own material.** Add PDFs with a text layer, folders of Markdown or text notes, or code repositories. Folo reads and indexes them itself, and the tutor reads only the pages or lines it needs. Every question on such a point must carry a sentence quoted from the material, which Folo checks word for word; questions whose quote cannot be found are rejected. Files that look like secrets (`.env`, private keys, files with API keys) and anything ignored by `.gitignore` are skipped, and whole disks, home directories and dot folders cannot be added. When the tutor suggests a path in the terminal, nothing is read until you confirm it on the Sources page.

**Mistakes, stats and editing.** A mistakes book, daily volume and accuracy charts, a mastery heat map, and a history of sets. You can edit the topic map by hand, and rename, reset, restart, archive or delete a topic. Reset and delete move the old data to `.trash/` in your study folder; nothing is destroyed automatically.

| Topics map | Stats | Mistakes |
|---|---|---|
| ![The topics map with mastery per point](docs/screenshots/topics-map.png) | ![Questions and accuracy per day](docs/screenshots/stats.png) | ![The mistakes book](docs/screenshots/mistakes.png) |

**Voice input (optional).** If a local Whisper is installed (`brew install whisper-cpp` plus a model in `~/.folo/models/`), a microphone button appears in the input boxes. Audio is transcribed on your machine and never uploaded. Run `node ~/.folo/app/bin/folo.js voice` to see whether it was found and why not. Folo itself never downloads a model; the tutor can install one for you after you agree (see [Install](#install)).

**Video explainers (optional).** If [Manim](https://www.manim.community/) (the open-source animation engine behind 3Blue1Brown's videos) is installed, each lesson gets a "Make the video" card: your tutor writes the narration and the animation code, your computer renders a 1–2 minute film with chapters and subtitles, and it plays on the lesson page. Install it with `uv tool install manim` (or `pipx install manim`); the card appears within a minute. Nothing is uploaded. By default the film has subtitles and no sound; for spoken narration set `"videoVoice"` in `~/.folo/config.json` (or `FOLO_VIDEO_VOICE`) to `"system"` / `"system:<voice>"` (the macOS voice, fully local) or `"edge"` (Microsoft neural voices through `uv tool install edge-tts`, chosen by the language of each video: `en-US-AndrewNeural` for English, `zh-CN-YunyangNeural` for Chinese; `"edge:<voice>"` always uses one voice; this sends the narration text, and nothing else, to Microsoft through the unofficial Edge read-aloud endpoint). The sound of a narrated film is brought to -16 LUFS (true peak -1.5 dBTP) and saved as 192 kb/s AAC. The code the tutor writes runs in a macOS sandbox with no network access; on other systems only a terminal `/learn` session can render. Without LaTeX installed, formulas are drawn as plain text. Set `FOLO_VIDEO=off` to turn the feature off.

## Background mode

Normally, generating questions, answering your questions and grading short answers wait for a `/learn` session in the terminal; when it stops, requests queue and the page shows "Tutor offline". With **Background mode** switched on (click the tutor status at the top right), the service starts Claude Code or Codex without a window to handle them.

- Off by default. The same menu chooses the AI tool and, if you like, the model from a list: Claude Code's Fable, Opus, Sonnet and Haiku (each always the newest of its family), or the models in your Codex account. Default uses the tool's own setting. Below the list, Folo shows the exact model the last run used (for example Opus 5.5). Choose Custom… to type any other name; in Codex, `ollama/<model>` or `lmstudio/<model>` uses a model on your own computer. The settings are stored in `folo.json` (`background`).
- **Subscription only.** Before starting the process, Folo removes the environment variables that would move you to API billing (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, the Bedrock / Vertex / Foundry switches and similar). If Claude Code is set up with `apiKeyHelper` or those variables, or Codex is signed in with an API key, the background process does not start and the page says why.
- One process at a time; it exits after 5 idle minutes. A terminal session always takes priority.
- The background process can only call Folo's own tools. It cannot run code, so its questions are not marked "verified". Codex is started without its shell and extensions, in a read-only sandbox, and without your Codex settings other than the model.
- On failure (not installed, not signed in, usage limit, unknown model, crash) the request goes back to the queue and is retried with backoff. The log is at `.folo/background.log` in your study folder.

## Backup and moving: export and import

```bash
node ~/.folo/app/bin/folo.js export my-studies.json
node ~/.folo/app/bin/folo.js import my-studies.json
```

The file holds everything under `topics/`. On import, an existing topic with the same name is moved to `.trash/` first. Both are also in the settings menu at the top right of the page. Source material itself is not exported.

## How it works

```
your AI tool ──MCP (stdio)─► folo service ◄──HTTP + SSE──► browser
  learn skill: loop            reads and writes              questions · lessons · chat
  wait_for_event → handle      the study folder
                            └─ with background mode on and no terminal session,
                               the service starts an AI tool to run the same loop
```

- Every action in the browser that needs the tutor becomes an **event** in `.folo/events.json`.
- Your tutor blocks on `wait_for_event`, then calls tools such as `add_questions` and `post_message`. The service writes the files and tells the browser to refresh.
- While the tutor is offline, events queue. Answering objective questions, reading explanations and redoing mistakes never need the tutor.
- Grading of objective questions, mastery, spaced review and scheduling are computed by the service with fixed rules.

## For developers

The layout of the study folder, the code layout and how to run the tests are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Feedback and contributing

Found a bug or have an idea? Please [open an issue](https://github.com/ZezhongLi/folo/issues). This project does not accept pull requests at the moment; see [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately as described in [SECURITY.md](SECURITY.md).

Folo is an independent project. It is not affiliated with Anthropic, OpenAI or any other maker of the AI tools it works with, and it is unrelated to [RSSNext/Folo](https://github.com/RSSNext/Folo), the RSS reader that shares the name.

## License

[MIT](LICENSE)
