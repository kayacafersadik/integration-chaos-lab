// The fixed set of incidents the demo and the MCP server expose.
import { runScenario, type Fault, type Incident, type Kind } from './sim.ts';

export function incidents(seed = 42): Incident[] {
  const all = (['payment', 'signature'] as Kind[]).flatMap((kind) =>
    (['none', 'timeout', 'duplicate', 'lost_webhook'] as Fault[]).map((fault) => runScenario({ kind, fault, seed })),
  );
  // Sorted by id so the list order does not give the fault away.
  return all.sort((a, b) => a.id.localeCompare(b.id));
}
