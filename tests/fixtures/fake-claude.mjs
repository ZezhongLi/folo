#!/usr/bin/env node
// 测试用的假 claude（见 fake-agent.mjs）。它读 --mcp-config 找到服务的端口和自己的 agentId。
import fs from 'node:fs';
import { play } from './fake-agent.mjs';

const argv = process.argv.slice(2);
const after = f => argv[argv.indexOf(f) + 1];
const model = argv.includes('--model') ? after('--model') : null;
const probe = !argv.includes('--mcp-config');   // 服务在问「默认」是哪个模型
// 先记下被问过，再说 init：服务读到 init 就把进程杀掉，先说的话常常来不及记（CI 上「model picker」测试时好时坏）
if (probe) fs.appendFileSync(process.env.FOLO_STUB_LOG, JSON.stringify({ at: 'probe', tools: after('--tools'), t: Date.now() }) + '\n');
// 像真的那样，stream-json 的第一批事件里有 init，写明别名换成了哪个模型：opus → claude-opus-9-9，没给模型 → claude-sonnet-9-1
if (after('--output-format') === 'stream-json') console.log(JSON.stringify({ type: 'system', subtype: 'init', model: model ? `claude-${model.toLowerCase()}-9-9` : 'claude-sonnet-9-1' }));
if (probe) {   // 只说 init，然后像真的一样接着干活，等着被停掉
  await new Promise(r => setTimeout(r, 30_000));
  process.exit(0);
}
await play({
  cfg: JSON.parse(fs.readFileSync(after('--mcp-config'), 'utf8')).mcpServers.folo,
  start: {
    agent: 'claude', print: argv[0] === '-p', strict: argv.includes('--strict-mcp-config'), model, format: after('--output-format'), verbose: argv.includes('--verbose'),
    tools: argv.filter(a => a.startsWith('mcp__folo__')).length, promptHasSkill: /wait_for_event/.test(argv[1] || ''),
    oauth: process.env.CLAUDE_CODE_OAUTH_TOKEN || null,
  },
  fail: { login: 'Not logged in · Please run /login', expired: 'Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again', limit: "You've hit your session limit · resets 3am", badmodel: '[claude-code:unrecognized_model] {"model":"x"}' },
});
