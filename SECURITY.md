# Security

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub: on the repository page, open the **Security** tab and choose **Report a vulnerability**. Include the steps to reproduce it and what an attacker could do.

Only the latest version on the `main` branch is supported.

## What Folo does on your computer

Knowing this helps you judge a report, and your own risk:

- It runs a local HTTP service bound to `127.0.0.1` (default port 4317). The service refuses requests whose `Host` is not a local address and write requests that come from another origin.
- It reads and writes the study folder you choose, plus `~/.folo` for its own program files and settings.
- `folo init` writes `.mcp.json` and `.claude/settings.json` into the study folder. The settings file pre-approves Folo's tools, opening `http://127.0.0.1:*`, and `python3` commands for Claude Code sessions in that folder.
- With Background Claude switched on, it starts `claude -p` restricted to Folo's own tools.
- It reads material (PDFs, notes, code) only from paths you added and confirmed on the Sources page, and skips files that look like secrets.
- Lessons can contain SVG and small scripts written by the model. SVG is filtered on the server; scripts run in a sandboxed frame without network access and without access to the page.
- It makes no network requests of its own. Model traffic goes through your own Claude Code.

---

# 安全

发现安全问题请不要发公开的 issue。请在仓库页面的 **Security** 标签页里选择 **Report a vulnerability** 私下报告，并写上复现步骤和可能造成的影响。只支持 `main` 分支上的最新版本。
