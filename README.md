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

## Connect an agent (MCP, stdio)

```bash
claude mcp add chaos-lab -- node /absolute/path/to/integration-chaos-lab/src/mcp.ts
```

Then ask: *"List the incidents and explain what went wrong in each one, with evidence."*

Tools (all read-only): `list_incidents`, `get_record`, `get_provider_transactions`, `get_timeline`.

## Limits

- Providers are in-process simulations, not HTTP services.
- The MCP layer is a small hand-written implementation of the parts needed here. It has its own JSON-RPC tests and was tried once with Claude Code; other MCP clients are untested.
