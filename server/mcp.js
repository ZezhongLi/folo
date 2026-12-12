// 最小化的 MCP 服务端（stdio，换行分隔的 JSON-RPC 2.0），不依赖任何第三方库。
import readline from 'node:readline';
import { ALL_TOOLS } from './tools.js';

const INSTRUCTIONS = 'Folo (随学): a local study system. The learner works in a browser; you generate questions, explain and grade. Call get_context first, then loop on wait_for_event and follow payload.instructions of each event.';

export function startMcp({ callTool, onClose, onClient, input = process.stdin, output = process.stdout }) {
  const send = msg => output.write(JSON.stringify(msg) + '\n');
  const inflight = new Map(); // request id → AbortController
  const rl = readline.createInterface({ input, crlfDelay: Infinity });

  rl.on('line', async line => {
    line = line.trim();
    if (!line) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    const { id, method, params } = msg;
    const reply = result => id !== undefined && send({ jsonrpc: '2.0', id, result });
    const fail = (code, message) => id !== undefined && send({ jsonrpc: '2.0', id, error: { code, message } });
    try {
      if (method === 'initialize') {
        onClient?.(params?.clientInfo?.name);   // 是哪个 AI 工具连上来了
        return reply({ protocolVersion: params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'folo', version: '0.1.0' }, instructions: INSTRUCTIONS });
      }
      if (method === 'ping') return reply({});
      if (method === 'tools/list') return reply({ tools: ALL_TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      if (method === 'notifications/cancelled') { inflight.get(params?.requestId)?.abort(); return; }
      if (method?.startsWith('notifications/')) return;
      if (method === 'resources/list') return reply({ resources: [] });
      if (method === 'prompts/list') return reply({ prompts: [] });
      if (method === 'tools/call') {
        const ac = new AbortController();
        inflight.set(id, ac);
        try {
          const out = await callTool(params?.name, params?.arguments || {}, { signal: ac.signal });
          reply({ content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out) }] });
        } catch (e) {
          reply({ content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
        } finally { inflight.delete(id); }
        return;
      }
      fail(-32601, `Method not found: ${method}`);
    } catch (e) { fail(-32603, e.message); }
  });
  rl.on('close', () => { for (const ac of inflight.values()) ac.abort(); onClose?.(); });
  return { close: () => rl.close() };
}
