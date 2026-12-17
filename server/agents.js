// 后台能用的 AI 工具（agent），一个一条。background.js 只管什么时候启动、什么时候停；怎么启动哪一个，全在这里。
//
// 能放进这张表的条件：可以把它限制成「只能调用随学自己的工具」。后台进程会读学习者的 PDF 和笔记，
// 里面可能藏着骗 AI 的指令，所以不能让它同时拿着终端或者本机文件。限制不住的 AI 工具只在终端里用（/learn 技能），不放进来。
//
// 每一条：
//   id / label          设置里存的名字 / 页面上显示的名字
//   cmd / cmdEnv        命令名 / 测试时用来替换命令的环境变量
//   signIn              没登录时让学习者运行的命令
//   billing             会改成按 API 计费的环境变量，启动前去掉（后台只用订阅登录）
//   loginRe limitRe modelRe   从输出里认出：没登录、额度用完、模型名不对
//   errorText(out)      输出里哪些是它自己报的错（工具调用的内容里有学习者的文字，不能拿来判断）
//   precheck(ctx)       启动前的检查：返回 null，或者 { kind, why }
//   launch(ctx)         返回 { args, stdin?, model }。ctx.plain：学习者在那个工具里设的默认模型不能用，这次别用它。
//                       model：这次实际交给它的模型名（什么都没交就是空字符串）
//
// 模型选单（每个 AI 工具自己说有哪些模型；说不出来的，页面上只有「默认」和「自定义…」）：
//   models(ctx)         马上能给出的模型列表 [{ id, label }]，不含「默认」；不知道就返回 null
//   catalog             可选：{ args, parse(stdout) }，用这个命令在后台取最新的列表，取到了就代替 models(ctx)
//   defaultModel(ctx)   可选：不选模型时它会用哪个（能从设置里看出来的话）
//   reported(line)      可选：从它输出的一行里认出这次实际用的模型 id，认不出返回 null
//   probe()             可选：「默认」是哪个模型只有它自己知道时，返回 { args }：用这些参数启动它，
//                       reported 认出模型就立刻结束进程（那时还没有调用模型，不花额度）
//   pretty(id)          可选：模型 id 的好读名字，例如 claude-opus-5-5 → Opus 5.5
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJson } from './nodefs.js';

const MODEL_RE = /^[\w][\w.:/@[\]=,+-]{0,99}$/;
/** 模型名会成为命令行参数：只收像模型名的字符串。空字符串表示用默认的。返回 null 表示不合法。 */
export function cleanModel(v) {
  const s = String(v ?? '').trim();
  return !s ? '' : MODEL_RE.test(s) ? s : null;
}
const json = line => { try { return JSON.parse(line); } catch { return undefined; } };
const cap = w => w.charAt(0).toUpperCase() + w.slice(1);

// ---------- Claude Code ----------
// Claude Code 文档里的认证优先级：云厂商开关 > ANTHROPIC_AUTH_TOKEN > ANTHROPIC_API_KEY > apiKeyHelper
// > CLAUDE_CODE_OAUTH_TOKEN > profile / federation > /login 的订阅登录。
// -p 模式下只要有 ANTHROPIC_API_KEY 就一定会用它，所以这些都要从子进程的环境里拿掉。
// CLAUDE_CODE_OAUTH_TOKEN 是订阅凭据（claude setup-token），保留。
const claude = {
  id: 'claude', label: 'Claude Code', cmd: 'claude', cmdEnv: 'FOLO_CLAUDE_CMD', signIn: 'claude /login',
  billing: [
    'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL',
    'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY',
    'ANTHROPIC_PROFILE', 'ANTHROPIC_FEDERATION_RULE_ID', 'ANTHROPIC_ORGANIZATION_ID',
  ],
  // 这几组文字来自 Claude Code 的错误信息；-p 模式下出错时它会把错误作为结果打印出来
  loginRe: /not logged in|please run \/login|login expired|failed to authenticate|claude auth login|authentication_failed|invalid api key|oauth token (has )?expired/i,
  limitRe: /hit your [a-z ]*limit|usage limit|rate_limit|billing_error|credit balance is too low/i,
  modelRe: /unrecognized_model|issue with the selected model/i,
  /** 设置文件里如果配了 API Key，环境变量再干净也会按 API 计费——这种情况不启动。 */
  precheck({ root }) {
    const files = [path.join(os.homedir(), '.claude', 'settings.json'), path.join(root, '.claude', 'settings.json'), path.join(root, '.claude', 'settings.local.json')];
    for (const f of files) {
      const s = readJson(f, null);
      if (!s || typeof s !== 'object') continue;
      if (s.apiKeyHelper) return { kind: 'apikey', why: `${f}: apiKeyHelper` };
      const bad = Object.keys(s.env || {}).find(k => claude.billing.includes(k));
      if (bad) return { kind: 'apikey', why: `${f}: env.${bad}` };
    }
    return null;
  },
  // stream-json 的每一行是一个事件。工具调用的结果里有学习者的文字，不能拿来判断，
  // 所以只看最后的 result（-p 模式下出错时错误就在这里）、事件上的 error 字段，和不是 JSON 的行。
  errorText(out) {
    const keep = [];
    for (const line of String(out).split('\n')) {
      const j = json(line);
      if (j === undefined) keep.push(line);
      else if (j && typeof j === 'object') {
        if (j.type === 'result' && typeof j.result === 'string') keep.push(j.result);
        if (typeof j.error === 'string') keep.push(j.error);
      }
    }
    return keep.join('\n');
  },
  /** Claude Code 没有列出模型的命令；它的别名永远指向那一系列最新的模型，所以写死这几个就够了。 */
  models: () => [['fable', 'Fable'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']].map(([id, label]) => ({ id, label })),
  /** 启动后第一批事件里的 init 会写明别名换成了哪个模型，在调用模型之前就有。 */
  reported(line) {
    const j = json(line);
    return j?.type === 'system' && j.subtype === 'init' && typeof j.model === 'string' ? j.model : null;
  },
  /** 设置里没写模型时，「默认」由账号的套餐决定。init 事件在调用模型之前就出来了，读到就停。 */
  probe: () => ({ args: ['-p', 'Reply with the single word ok.', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config', '--tools', ''] }),
  pretty(id) {
    const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(\[1m\])?$/i.exec(id);
    return m ? `${cap(m[1].toLowerCase())} ${m[2]}${m[3] ? `.${m[3]}` : ''}${m[4] ? ' (1M)' : ''}` : id;
  },
  launch({ prompt, mcp, tools, model, runtimeDir }) {
    const cfg = path.join(runtimeDir, 'background-mcp.json');
    fs.mkdirSync(runtimeDir, { recursive: true });
    fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { folo: mcp } }, null, 2));
    return { model, args: ['-p', prompt, '--mcp-config', cfg, '--strict-mcp-config', '--allowedTools', ...tools.map(t => `mcp__folo__${t}`), '--output-format', 'stream-json', '--verbose', '--no-session-persistence', ...(model ? ['--model', model] : [])] };
  },
};

// ---------- Codex ----------
// 关掉 Codex 自己的终端工具和各种扩展，只留下随学的 MCP 工具。
// --disable 遇到不认识的名字会直接报错退出：最要紧的几个用它，这样 Codex 哪天改了名字，后台会启动失败，而不是悄悄拿到终端。
// 其余的用 -c features.x=false：旧版本没有这个功能时不会出错（没有这个功能也就不用关）。
const CODEX_OFF = ['shell_tool', 'unified_exec', 'apps', 'plugins'];
const CODEX_OFF_SOFT = ['remote_plugin', 'browser_use', 'browser_use_external', 'browser_use_full_cdp_access', 'computer_use', 'in_app_browser', 'in_app_chat', 'in_app_local_automation', 'image_generation', 'multi_agent', 'hooks', 'view_image', 'skill_search', 'skill_mcp_dependency_install', 'tool_suggest', 'goals', 'workspace_dependencies', 'shell_snapshot', 'worktrees'];
const toml = v => JSON.stringify(v);   // TOML 的基本字符串和字符串数组，写法和 JSON 一样
const codexHome = env => env.CODEX_HOME || path.join(os.homedir(), '.codex');
const LOCAL_MODEL = /^(ollama|lmstudio)\/(.+)$/;   // 本机的开源模型，例如 ollama/qwen3

/** 学习者在 Codex 里设置的默认模型。后台不读他的整份配置（里面可能接了别的工具），只取这两项。 */
function codexDefaults(env) {
  try {
    const top = fs.readFileSync(path.join(codexHome(env), 'config.toml'), 'utf8').split(/^\s*\[/m)[0];
    const get = k => (top.match(new RegExp(`^\\s*${k}\\s*=\\s*"([^"\\n]*)"`, 'm')) || [])[1] || '';
    if (get('model_provider') && get('model_provider') !== 'openai') return {};
    return { model: cleanModel(get('model')) || '', effort: /^[a-z]+$/.test(get('model_reasoning_effort')) ? get('model_reasoning_effort') : '' };
  } catch { return {}; }
}
/** Codex 的模型目录（`codex debug models` 的输出，或者它存的 models_cache.json）里，选单上该有的那些。 */
export function codexCatalog(d) {
  const list = (Array.isArray(d?.models) ? d.models : [])
    .filter(m => m && typeof m === 'object' && m.visibility !== 'hide' && cleanModel(m.slug))
    .sort((a, b) => (Number(a.priority) || 0) - (Number(b.priority) || 0))
    .slice(0, 30)
    .map(m => ({ id: m.slug, label: String(typeof m.display_name === 'string' && m.display_name.trim() ? m.display_name : m.slug).slice(0, 60) }));
  return list.length ? list : null;
}
const codex = {
  id: 'codex', label: 'Codex', cmd: 'codex', cmdEnv: 'FOLO_CODEX_CMD', signIn: 'codex login',
  billing: ['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'AZURE_OPENAI_API_KEY'],
  loginRe: /not logged in|please (run )?.{0,20}log ?in|401 unauthorized|token (has )?expired|refresh token/i,
  limitRe: /usage limit|hit your .{0,30}limit|rate_limit|usage_limit_reached|quota exceeded|insufficient_quota/i,
  modelRe: /model_not_found|model is not supported|requires a newer version of codex/i,
  /** --json 的每一行是一个事件；只看它自己报的错（error、turn.failed），和不是 JSON 的日志行。 */
  errorText(out) {
    const keep = [];
    for (const line of String(out).split('\n')) {
      let j = null;
      try { j = JSON.parse(line); } catch { if (!/[{}]/.test(line)) keep.push(line); continue; }
      if (j?.type === 'error' || j?.type === 'turn.failed') keep.push(j.message || j.error?.message || '');
    }
    return keep.join('\n');
  },
  /** 只用 ChatGPT 账号登录；登录的是 API Key 就不启动。用本机模型时不需要登录。 */
  precheck({ cmd, env, model }) {
    if (LOCAL_MODEL.test(model)) return null;
    const r = spawnSync(cmd, ['login', 'status'], { env, encoding: 'utf8', timeout: 5000 });
    if (r.error) return null;   // 命令不存在等问题，留给真正启动的时候报
    const text = `${r.stdout}\n${r.stderr}`;
    if (/not logged in/i.test(text)) return { kind: 'login', why: 'not logged in' };
    if (/api key/i.test(text)) return { kind: 'apikey', why: 'codex is logged in with an API key' };
    return null;
  },
  models: ({ env }) => codexCatalog(readJson(path.join(codexHome(env), 'models_cache.json'), null)),
  catalog: { args: ['debug', 'models'], parse: out => codexCatalog(JSON.parse(out)) },   // 要联网，一秒多
  defaultModel: ({ env }) => codexDefaults(env).model || '',
  launch({ prompt, mcp, tools, model, env, root, plain }) {
    const local = LOCAL_MODEL.exec(model), d = model || plain ? {} : codexDefaults(env);
    const c = kv => ['-c', kv];
    return {
      model: model || d.model || '',
      stdin: prompt,
      args: [
        'exec', '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '--sandbox', 'read-only', '--cd', root,
        ...CODEX_OFF.flatMap(f => ['--disable', f]), ...CODEX_OFF_SOFT.flatMap(f => c(`features.${f}=false`)),
        ...c('web_search="disabled"'), ...c('approval_policy="never"'), ...c('project_doc_max_bytes=0'),
        ...c(`mcp_servers.folo.command=${toml(mcp.command)}`), ...c(`mcp_servers.folo.args=${toml(mcp.args)}`),
        ...c(`mcp_servers.folo.env={${Object.entries(mcp.env).map(([k, v]) => `${k}=${toml(v)}`).join(',')}}`),
        ...c(`mcp_servers.folo.enabled_tools=${toml(tools)}`), ...c('mcp_servers.folo.default_tools_approval_mode="approve"'),
        ...c('mcp_servers.folo.startup_timeout_sec=30'), ...c('mcp_servers.folo.tool_timeout_sec=900'),   // wait_for_event 会阻塞几分钟，默认 60 秒不够
        ...(local ? ['--oss', '--local-provider', local[1], '-m', local[2]] : model || d.model ? ['-m', model || d.model] : []),
        ...(d.effort ? c(`model_reasoning_effort=${toml(d.effort)}`) : []),
        '--json', '-',
      ],
    };
  },
};

export const AGENTS = { claude, codex };

/** 给后台进程用的环境：去掉会改变计费方式的变量，也去掉"我是在另一个 AI 会话里被启动的"那一类变量。 */
export function childEnv(base = process.env) {
  const billing = new Set(Object.values(AGENTS).flatMap(a => a.billing));
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (billing.has(k)) continue;
    // 服务如果是从某个 AI 会话里启动的，会继承那个会话的内部变量；后台进程应该像在终端里新开的一样
    if (k !== 'CLAUDE_CODE_OAUTH_TOKEN' && (/^CLAUDE_CODE_/.test(k) || /^CLAUDE_AGENT_SDK_/.test(k) || ['CLAUDECODE', 'CLAUDE_PID', 'CLAUDE_EFFORT', 'AI_AGENT'].includes(k))) continue;
    if (/^CODEX_/.test(k) && k !== 'CODEX_HOME') continue;
    env[k] = v;
  }
  env.MCP_TOOL_TIMEOUT = '900000';   // wait_for_event 会阻塞几分钟
  return env;
}

/** 后台出问题时，页面上的一句话。 */
export function agentMessage(agent, kind, { model = '' } = {}) {
  const { label, cmd, signIn } = agent;
  return {
    missing: `找不到 ${cmd} 命令。请先安装 ${label}，或者换一个 AI 工具。`,
    login: `${label} 没有登录。请在终端里运行 ${signIn} 登录一次。`,
    limit: `${label} 的用量额度用完了，额度恢复后会自动重试。`,
    apikey: `${label} 配置了 API Key，后台运行会按 API 计费，所以没有启动。`,
    model: model ? `${label} 不能用「${model}」这个模型。换一个，或者选「默认」。` : `${label} 不能用默认的模型。请选一个它支持的模型。`,
    timeout: `${label} 启动后一直没有响应，稍后会自动重试。`,
  }[kind] || `${label} 没有处理完就退出了，稍后会自动重试。`;
}

/** 这台电脑上有没有这个命令。 */
export function hasCommand(cmd, env = process.env) {
  const ok = f => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } };
  if (cmd.includes('/') || cmd.includes('\\')) return ok(cmd);
  const exts = process.platform === 'win32' ? (env.PATHEXT || '.EXE;.CMD').split(';') : [''];
  return (env.PATH || '').split(path.delimiter).some(d => d && exts.some(x => ok(path.join(d, cmd + x))));
}
