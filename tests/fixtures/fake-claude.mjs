#!/usr/bin/env node
// 测试用的假 claude（见 fake-agent.mjs）。它读 --mcp-config 找到服务的端口和自己的 agentId。
import fs from 'node:fs';
import { play } from './fake-agent.mjs';

const argv = process.argv.slice(2);
const after = f => argv[argv.indexOf(f) + 1];
await play({
  cfg: JSON.parse(fs.readFileSync(after('--mcp-config'), 'utf8')).mcpServers.folo,
  start: {
    agent: 'claude', print: argv[0] === '-p', strict: argv.includes('--strict-mcp-config'), model: argv.includes('--model') ? after('--model') : null,
    tools: argv.filter(a => a.startsWith('mcp__folo__')).length, promptHasSkill: /wait_for_event/.test(argv[1] || ''),
    oauth: process.env.CLAUDE_CODE_OAUTH_TOKEN || null,
  },
  fail: { login: 'Not logged in · Please run /login', expired: 'Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again', limit: "You've hit your session limit · resets 3am", badmodel: '[claude-code:unrecognized_model] {"model":"x"}' },
});
