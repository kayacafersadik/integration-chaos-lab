import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runScenario, type Kind } from '../src/sim.ts';

for (const kind of ['payment', 'signature'] as Kind[]) {
  test(`${kind}: healthy completes with one transaction and one delivered webhook`, () => {
    const i = runScenario({ kind, fault: 'none', seed: 1 });
    assert.equal(i.record.state, 'COMPLETED');
    assert.equal(i.providerTransactions.length, 1);
    assert.deepEqual(i.webhooks.map((w) => w.delivered), [true]);
  });

  test(`${kind}: timeout leaves the record UNKNOWN while the provider has the transaction`, () => {
    const i = runScenario({ kind, fault: 'timeout', seed: 1 });
    assert.equal(i.record.state, 'UNKNOWN');
    assert.equal(i.record.transactionId, null);
    assert.equal(i.providerTransactions.length, 1);
    assert.equal(i.providerTransactions[0].requestId, i.record.requestId);
  });

  test(`${kind}: duplicate makes two transactions for one request`, () => {
    const i = runScenario({ kind, fault: 'duplicate', seed: 1 });
    assert.equal(i.providerTransactions.length, 2);
    assert.equal(new Set(i.providerTransactions.map((t) => t.requestId)).size, 1);
    assert.equal(new Set(i.providerTransactions.map((t) => t.id)).size, 2);
  });

  test(`${kind}: lost webhook leaves the record PENDING`, () => {
    const i = runScenario({ kind, fault: 'lost_webhook', seed: 1 });
    assert.equal(i.record.state, 'PENDING');
    assert.equal(i.providerTransactions[0].status, 'COMPLETED');
    assert.equal(i.webhooks.filter((w) => w.delivered).length, 0);
  });
}

test('same seed gives identical output, another seed does not', () => {
  const run = (seed: number) => JSON.stringify(runScenario({ kind: 'payment', fault: 'duplicate', seed }));
  assert.equal(run(7), run(7));
  assert.notEqual(run(7), run(8));
});

test('timeline is ordered and never names the fault', () => {
  for (const fault of ['timeout', 'duplicate', 'lost_webhook'] as const) {
    const i = runScenario({ kind: 'payment', fault, seed: 3 });
    const times = i.timeline.map((e) => e.atMs);
    assert.deepEqual(times, [...times].sort((a, b) => a - b));
    assert.doesNotMatch(JSON.stringify([i.id, i.timeline]), /fault|duplicat|lost|chaos/i);
  }
});
