# Integration Chaos Lab

Mock payment and e-signature providers that fail the way real integrations do, and an MCP server so an AI agent can investigate what happened. All data is fictional. No account, API key or package install is needed. Requires Node 24 or later.

## Run

```bash
npm run demo   # print eight incidents with their timelines
npm test       # run the tests
```

## Scenarios

Each runs for a payment and for an e-signature request, on a virtual clock, so a seed always replays the same run.

| Scenario | What you see |
|---|---|
| healthy | one transaction, webhook delivered, record `COMPLETED` |
| timeout | caller gave up (`UNKNOWN`) but the provider processed the request |
| duplicate request | a retry without an idempotency key left two provider transactions |
| lost webhook | provider completed, our record stays `PENDING` |

The incidents do not say which scenario they are. Finding out is the agent's job.

## Answer key

Try it yourself (or let your agent try) before opening this.

<details>
<summary>The eight incidents of the default seed (42)</summary>

| Incident | Kind | Scenario | Our record | Evidence |
|---|---|---|---|---|
| `inc_6skx6lar` | payment | healthy | `COMPLETED` | one transaction, its webhook received |
| `inc_ov62r3ef` | signature | healthy | `COMPLETED` | one transaction, its webhook received |
| `inc_deaqko88` | signature | timeout | `UNKNOWN` | `request_timed_out`, yet the envelope completed |
| `inc_z8kgeiqn` | payment | timeout | `UNKNOWN` | `request_timed_out`, yet the charge completed |
| `inc_jdlf1cua` | payment | lost webhook | `PENDING` | `webhook_sent` with no `webhook_received` |
| `inc_wuzj44k8` | signature | lost webhook | `PENDING` | `webhook_sent` with no `webhook_received` |
| `inc_z0djij3v` | payment | duplicate request | `COMPLETED` | two charges for one request, first one `webhook_unmatched` |
| `inc_wz0qi4z8` | signature | duplicate request | `COMPLETED` | two envelopes for one request, first one `webhook_unmatched` |

The duplicates are the trap: our record says `COMPLETED` and looks fine, while the provider holds two transactions. The clues are the provider's transaction list and the `webhook_unmatched` entry in the timeline.

</details>

## How to prevent these

The lab only produces the failures; it does not implement the fixes below.

**Timeout.** A timeout means "no answer", not "it failed". Keep the record `UNKNOWN`, then ask the provider for the status of that request before doing anything else. Store your request id before sending, so a late webhook can be matched even when the response never arrived.

**Duplicate request.** Send an idempotency key with every create call, generated once per business request and reused on every retry. The provider then returns the first transaction instead of creating a second. If a provider has no idempotency support, query by your request id before retrying. Treat an unmatched webhook as an alert, not as noise: here it is the only sign the caller receives that the first, unrecorded transaction exists.

**Lost webhook.** Do not rely on webhooks alone. Poll the provider for records that stay `PENDING` longer than expected.

**For all three: reconciliation.** Compare your records with the provider's transaction list on a schedule, in both directions: records with no confirmed transaction, and transactions with no record (or more than one per request). Make the webhook handler idempotent as well, since providers commonly deliver the same event more than once.

## Connect an agent (MCP, stdio)

```bash
claude mcp add chaos-lab -- node /absolute/path/to/integration-chaos-lab/src/mcp.ts
```

Then ask: *"List the incidents and explain what went wrong in each one, with evidence."*

Tools (all read-only): `list_incidents`, `get_record`, `get_provider_transactions`, `get_timeline`.

## Limits

- Providers are in-process simulations, not HTTP services.
- The MCP layer is a small hand-written implementation of the parts needed here. It has its own JSON-RPC tests and was tried once with Claude Code; other MCP clients are untested.
