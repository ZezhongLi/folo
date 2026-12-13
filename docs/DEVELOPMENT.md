# Development notes

Folo has no dependencies and no build step. You need Node.js 20 or later.

```bash
git clone https://github.com/ZezhongLi/folo.git
cd folo
npm test                              # runs every test
node bin/folo.js demo                 # the page with a built-in mock agent
node bin/folo.js init ~/my-studies    # a real study folder that runs from this checkout
```

The screenshots in the README are in `docs/screenshots/`. They show sample data, in English, at 1280 × 800 and 2× scale.

## The study folder

```
folo.json                 workspace settings (current topic, port, UI language, background mode)
topics/<topic>/
  topic.json  syllabus.json    topic info, map of points
  plan.json                    plan and daily schedule
  mastery.json                 mastery, review box and next review date per point
  progress.json                questions done per day
  wrongbook.json               mistakes book
  notes/<point>.md             misconceptions and key points the tutor noted
  sources/                     registered material; sources/files/ holds uploads
  lessons/<point>.json         lessons
  videos/<point>.mp4 .json .py video explainers: the film, its chapters and captions, the Manim script
  chat/assistant.jsonl         conversation with the assistant
  sets/<date-n>/               questions, answers and per-question threads
.folo/                    runtime files (event queue, background log, source index)
.trash/                   reset or deleted topics and sets; never emptied automatically
```

## Code layout

| Path | What it does |
|---|---|
| `server/index.js` | Entry point: HTTP server, MCP on stdio, attaches to a running service for the same folder |
| `server/app.js` `core.js` | Browser actions, agent tools, event queue, state snapshot |
| `server/engine.js` | Pure functions: validation, grading, mastery, review, scheduling |
| `server/store.js` `util.js` `nodefs.js` | File storage and helpers |
| `server/lesson.js` | Validates lessons and filters the SVG and widgets the model writes |
| `server/bundle.js` | Export and import |
| `server/sources.js` | Your own material: walking folders, reading PDFs, indexing, search, quote checking |
| `server/tools.js` `mcp.js` `http.js` | Tool definitions, MCP protocol, HTTP and SSE |
| `server/voice.js` | Finds a local Whisper and transcribes recordings |
| `server/video.js` `folo_scene.py` | Video explainers: finds Manim, checks the script the model writes and renders it in a sandbox; the Python helper every script imports |
| `server/background.js` | Background mode: when to start, stop and retry |
| `server/agents.js` | The AI tools background mode can start (Claude Code, Codex): how to launch each, restrict it and read its errors |
| `server/demo-*.js` | Mock agent, question bank and lesson for demo mode (`*-en.js` is the English content) |
| `web/` | The page (plain JavaScript, no build step); `i18n.js` is the English dictionary |
| `server/extras.js` | Optional features (video explainers, voice input): what is installed and the install steps for this computer, which the skill shows the user on first use |
| `bin/folo.js` | Command line: `install`, `init`, `setup`, `where`, `open`, `voice`, `extras`, `demo`, `serve`, `stop`, `export`, `import` |
| `templates/` | The `/learn` skill and instructions written into a study folder |
| `tests/` | `npm test`; background tests use a fake `claude` and a fake `codex` and never start the real ones |

The source language of the page text and of the code comments is Chinese. English page text is translated in `web/i18n.js`, and `tests/ui-language.test.js` fails if any Chinese is left in the English page.

## Adding an AI tool

In the terminal nothing needs adding: any tool that reads the skill or supports MCP can run the loop. If it reports an unfamiliar name over MCP (`clientInfo`), add it to `AGENT_NAMES` in `server/util.js` so the page shows it nicely.

For background mode, add an entry to `server/agents.js`. The tool must be able to run without a window, take MCP servers from the command line, and be **restricted to Folo's own tools**: it reads the learner's material, which may contain text meant to mislead it, while nobody is watching. Check that restriction against the real tool (ask it to read a file and to write one), then add a fake of it to `tests/fixtures/`.
