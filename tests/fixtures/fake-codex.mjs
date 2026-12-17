#!/usr/bin/env node
// 测试用的假 codex（见 fake-agent.mjs）。`login status` 照真的那样把结果写到标准错误；exec 时从 -c 里读 MCP 配置，从标准输入读提示词。
import fs from 'node:fs';
import { play } from './fake-agent.mjs';

const argv = process.argv.slice(2);
if (argv[0] === 'login') {
  const how = (() => { try { return fs.readFileSync(process.env.FOLO_STUB_LOGIN_FILE, 'utf8').trim(); } catch { return ''; } })();
  console.error(how || 'Logged in using ChatGPT');
  process.exit(0);
}
if (argv[0] === 'debug' && argv[1] === 'models') {   // 模型目录：一个藏起来的、两个列出来的（按 priority 排）
  console.log(JSON.stringify({ models: [{ slug: 'gpt-hidden', display_name: 'Hidden', visibility: 'hide', priority: 1 }, { slug: 'gpt-b', display_name: 'GPT-B', visibility: 'list', priority: 3 }, { slug: 'gpt-a', display_name: 'GPT-A', visibility: 'list', priority: 2 }, { slug: 'bad name', visibility: 'list' }] }));
  process.exit(0);
}
const all = f => argv.flatMap((a, i) => (a === f ? [argv[i + 1]] : []));
const conf = Object.fromEntries(all('-c').map(kv => { const i = kv.indexOf('='); return [kv.slice(0, i), kv.slice(i + 1)]; }));
const val = k => JSON.parse(conf[k]);
let prompt = '';
for await (const c of process.stdin) prompt += c;
const err = message => JSON.stringify({ type: 'turn.failed', error: { message } });
await play({
  cfg: { args: val('mcp_servers.folo.args'), env: { FOLO_AGENT_ID: /FOLO_AGENT_ID="([^"]+)"/.exec(conf['mcp_servers.folo.env'])[1] } },
  start: {
    agent: 'codex', exec: argv[0] === 'exec', last: argv.at(-1), sandbox: all('--sandbox')[0], disabled: all('--disable'), ignoreConfig: argv.includes('--ignore-user-config'),
    tools: val('mcp_servers.folo.enabled_tools').length, timeout: Number(conf['mcp_servers.folo.tool_timeout_sec']), model: all('-m')[0] || null, effort: conf.model_reasoning_effort || null,
    promptHasSkill: /wait_for_event/.test(prompt),
  },
  fail: { limit: err("You've hit your usage limit."), badmodel: err('{"code":"model_not_found"}'), ...(all('-m')[0] === 'gpt-mine' ? { badown: err('{"code":"model_not_found"}') } : {}) },
});
