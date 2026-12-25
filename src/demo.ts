// Prints every incident the way an investigator sees it.
import { incidents } from './incidents.ts';

for (const incident of incidents()) {
  const { record, providerTransactions } = incident;
  console.log(`\n${incident.id}  ${incident.kind}  our record: ${record.state}  provider transactions: ${providerTransactions.length}`);
  for (const e of incident.timeline) {
    console.log(`  ${String(e.atMs).padStart(6)} ms  ${e.source.padEnd(8)}  ${e.event.padEnd(20)}  ${e.detail}`);
  }
}
