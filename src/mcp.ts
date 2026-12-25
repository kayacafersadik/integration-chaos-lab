// Minimal MCP server over stdio: one JSON-RPC 2.0 message per line, read-only tools.
import { incidents } from './incidents.ts';

const PROTOCOL_VERSION = '2025-06-18';
const byId = new Map(incidents().map((i) => [i.id, i]));

const incidentInput = {
  type: 'object',
  properties: { incidentId: { type: 'string', description: 'Id from list_incidents' } },
  required: ['incidentId'],
};
const tools = [
  { name: 'list_incidents', description: 'List incidents with the state of our record.', inputSchema: { type: 'object', properties: {} } },
  { name: 'get_record', description: 'Our own record of one request.', inputSchema: incidentInput },
  { name: 'get_provider_transactions', description: 'What the provider holds for one incident.', inputSchema: incidentInput },
  { name: 'get_timeline', description: 'Requests, provider events and webhooks in time order.', inputSchema: incidentInput },
];

function callTool(name: string, args: Record<string, unknown>): unknown {
  if (name === 'list_incidents') {
    return [...byId.values()].map((i) => ({ id: i.id, kind: i.kind, recordState: i.record.state }));
  }
  if (!tools.some((t) => t.name === name)) throw new Error(`Unknown tool: ${name}`);
  const incident = byId.get(args.incidentId as string);
  if (!incident) throw new Error(`Unknown incidentId: ${args.incidentId ?? '(missing)'}`);
  if (name === 'get_record') return incident.record;
  if (name === 'get_provider_transactions') return incident.providerTransactions;
  return incident.timeline;
}

const send = (message: object) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');

function handle(line: string) {
  if (!line.trim()) return;
  let request: any;
  try {
    request = JSON.parse(line);
  } catch {
    return send({ id: null, error: { code: -32700, message: 'Parse error' } });
  }
  if (typeof request?.method !== 'string') return send({ id: null, error: { code: -32600, message: 'Invalid request' } });
  const { id, method, params } = request;
  if (id === undefined) return; // notifications get no reply
  if (method === 'initialize') {
    return send({ id, result: { protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name: 'integration-chaos-lab', version: '0.1.0' } } });
  }
  if (method === 'ping') return send({ id, result: {} });
  if (method === 'tools/list') return send({ id, result: { tools } });
  if (method === 'tools/call') {
    let text: string;
    let isError = false;
    try {
      text = JSON.stringify(callTool(params?.name, params?.arguments ?? {}), null, 2);
    } catch (error) {
      text = (error as Error).message;
      isError = true;
    }
    return send({ id, result: { content: [{ type: 'text', text }], isError } });
  }
  send({ id, error: { code: -32601, message: 'Method not found' } });
}

// Split on newline only: readline also breaks on U+2028, which is legal inside a JSON string.
let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  const lines = (buffer + chunk).split('\n');
  buffer = lines.pop()!;
  lines.forEach(handle);
});
process.stdin.on('end', () => handle(buffer));
