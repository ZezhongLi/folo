# Security

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub: on the repository page, open the **Security** tab and choose **Report a vulnerability**. Include the steps to reproduce it and what an attacker could do.

Only the latest version on the `main` branch is supported.

## What Folo does on your computer

Knowing this helps you judge a report, and your own risk:

- It runs a local HTTP service bound to `127.0.0.1` (default port 4317). The service refuses requests whose `Host` is not a local address and write requests that come from another origin.
- It reads and writes the study folder you choose, plus `~/.folo` for its own program files and settings.
- `folo init` writes the MCP settings of several AI tools into the study folder: `.mcp.json` and `.claude/settings.json` (Claude Code), `.codex/config.toml` (Codex) and `.cursor/mcp.json` (Cursor). For sessions in that folder, the Claude Code settings pre-approve Folo's tools, opening `http://127.0.0.1:*`, and `python3` commands; the Codex settings pre-approve Folo's tools.
- `folo install` writes the `learn` skill into `~/.claude/skills` and `~/.agents/skills`.
- With background mode switched on, it starts Claude Code or Codex restricted to Folo's own tools. Claude Code is given an allowlist of those tools. Codex has no such allowlist for its built-in tools, so Folo switches off its shell, apps and plugins (it refuses to start if it does not know those switches), ignores your Codex configuration, and runs it in Codex's read-only sandbox. Other AI tools are not started in the background.
- It reads material (PDFs, notes, code) only from paths you added and confirmed on the Sources page, and skips files that look like secrets.
- Lessons can contain SVG and small scripts written by the model. SVG is filtered on the server; scripts run in a sandboxed frame without network access and without access to the page.
- It makes no network requests of its own. Model traffic goes through your own AI tool. (The optional `edge:` narration voice for videos is the exception; see the README.)

---

# 安全

发现安全问题请不要发公开的 issue。请在仓库页面的 **Security** 标签页里选择 **Report a vulnerability** 私下报告，并写上复现步骤和可能造成的影响。只支持 `main` 分支上的最新版本。
