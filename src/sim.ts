// Mock payment and e-signature providers on a virtual clock. All data is fictional.
export type Kind = 'payment' | 'signature';
export type Fault = 'none' | 'timeout' | 'duplicate' | 'lost_webhook';
export type RecordState = 'PENDING' | 'COMPLETED' | 'UNKNOWN';

export interface Transaction {
  id: string;
  requestId: string;
  status: 'PROCESSING' | 'COMPLETED';
  createdAtMs: number;
}
export interface Webhook {
  transactionId: string;
  sentAtMs: number;
  delivered: boolean;
}
export interface TimelineEntry {
  atMs: number;
  source: 'caller' | 'provider' | 'network';
  event: string;
  detail: string;
}
export interface Incident {
  id: string;
  kind: Kind;
  fault: Fault;
  record: { requestId: string; state: RecordState; transactionId: string | null };
  providerTransactions: Transaction[];
  webhooks: Webhook[];
  timeline: TimelineEntry[];
}

const CALLER_TIMEOUT_MS = 5000;

// mulberry32: small seeded generator, so a seed always replays the same run.
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function runScenario(options: { kind: Kind; fault: Fault; seed: number }): Incident {
  const { kind, fault, seed } = options;
  // The fault shifts the stream, so ids differ between scenarios without naming them.
  const next = random(seed * 31 + ['none', 'timeout', 'duplicate', 'lost_webhook'].indexOf(fault) + (kind === 'payment' ? 0 : 1000));
  const id = (prefix: string) => `${prefix}_${Math.floor(next() * 36 ** 8).toString(36).padStart(8, '0')}`;
  const between = (min: number, max: number) => min + Math.floor(next() * (max - min));

  const noun = kind === 'payment' ? 'charge' : 'envelope';
  const incident: Incident = {
    id: id('inc'),
    kind,
    fault,
    record: { requestId: id('req'), state: 'PENDING', transactionId: null },
    providerTransactions: [],
    webhooks: [],
    timeline: [],
  };
  const { record, providerTransactions, webhooks, timeline } = incident;
  const log = (atMs: number, source: TimelineEntry['source'], event: string, detail: string) =>
    timeline.push({ atMs, source, event, detail });

  let now = 0;
  const create = () => {
    log(now, 'caller', 'request_sent', `create ${noun} for ${record.requestId}`);
    now += between(50, 300);
    const transaction: Transaction = { id: id(noun), requestId: record.requestId, status: 'PROCESSING', createdAtMs: now };
    providerTransactions.push(transaction);
    log(now, 'provider', `${noun}_created`, transaction.id);
    return transaction;
  };
  const respond = (transaction: Transaction) => {
    now += between(20, 200);
    record.transactionId = transaction.id;
    log(now, 'caller', 'response_received', transaction.id);
  };

  let transaction = create();
  if (fault === 'timeout' || fault === 'duplicate') {
    now = CALLER_TIMEOUT_MS;
    record.state = 'UNKNOWN';
    log(now, 'caller', 'request_timed_out', `no response after ${CALLER_TIMEOUT_MS} ms`);
    if (fault === 'duplicate') {
      // The caller retries without an idempotency key.
      now += between(500, 1500);
      transaction = create();
      record.state = 'PENDING';
      respond(transaction);
    }
  } else {
    respond(transaction);
  }

  // Every provider transaction completes and announces it.
  for (const t of providerTransactions) {
    now = Math.max(now, t.createdAtMs) + between(1000, 4000);
    t.status = 'COMPLETED';
    log(now, 'provider', `${noun}_completed`, t.id);
    now += between(20, 200);
    const delivered = fault !== 'lost_webhook';
    webhooks.push({ transactionId: t.id, sentAtMs: now, delivered });
    log(now, 'provider', 'webhook_sent', t.id);
    if (!delivered) continue;
    now += between(20, 200);
    log(now, 'caller', 'webhook_received', t.id);
    // A webhook for a transaction the caller never heard of cannot be matched.
    if (t.id === record.transactionId) record.state = 'COMPLETED';
    else log(now, 'caller', 'webhook_unmatched', t.id);
  }

  timeline.sort((a, b) => a.atMs - b.atMs);
  return incident;
}
