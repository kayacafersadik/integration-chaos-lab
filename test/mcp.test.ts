import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

// Sends the lines to a fresh server, closes stdin and returns the replies.
function talk(lines: (string | object)[]): Promise<any[]> {
  const server = spawn(process.execPath, ['src/mcp.ts']);
  let out = '';
  server.stdout.on('data', (chunk) => (out += chunk));
  server.stdin.end(lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.on('close', () => resolve(out.split('\n').filter(Boolean).map((l) => JSON.parse(l))));
  });
}
const rpc = (id: number, method: string, params?: object) => ({ jsonrpc: '2.0', id, method, params });
const call = (id: number, name: string, args: object = {}) => rpc(id, 'tools/call', { name, arguments: args });
const body = (reply: any) => JSON.parse(reply.result.content[0].text);

test('initialize and tools/list', async () => {
  const replies = await talk([
    rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }),
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    rpc(2, 'tools/list'),
  ]);
  assert.equal(replies.length, 2);
  assert.equal(replies[0].result.serverInfo.name, 'integration-chaos-lab');
  assert.equal(replies[0].result.protocolVersion, '2025-06-18');
  assert.deepEqual(
    replies[1].result.tools.map((t: any) => t.name),
    ['list_incidents', 'get_record', 'get_provider_transactions', 'get_timeline'],
  );
});

test('tools return incident data without naming the fault', async () => {
  const [list] = await talk([call(1, 'list_incidents')]);
  const incidents = body(list);
  assert.equal(incidents.length, 8);
  const replies = await talk(
    incidents.flatMap((i: any, n: number) => [
      call(n * 3, 'get_record', { incidentId: i.id }),
      call(n * 3 + 1, 'get_provider_transactions', { incidentId: i.id }),
      call(n * 3 + 2, 'get_timeline', { incidentId: i.id }),
    ]),
  );
  assert.equal(replies.length, 24);
  assert.ok(replies.every((r) => r.result && !r.result.isError));
  assert.doesNotMatch(JSON.stringify([list, replies]), /fault|duplicat|lost_webhook|chaos/i);
  assert.ok(['PENDING', 'COMPLETED', 'UNKNOWN'].includes(body(replies[0]).state));
});

test('errors are returned and the server keeps serving', async () => {
  const replies = await talk([
    'not json',
    'null',
    call(1, 'nope'),
    call(2, 'get_record'),
    call(3, 'get_record', { incidentId: 'inc_missing' }),
    rpc(4, 'no/such'),
    rpc(5, 'ping'),
  ]);
  assert.equal(replies[0].error.code, -32700);
  assert.equal(replies[1].error.code, -32600);
  assert.deepEqual(replies.slice(2, 5).map((r) => r.result.isError), [true, true, true]);
  assert.equal(replies[5].error.code, -32601);
  assert.deepEqual(replies[6].result, {});
});
