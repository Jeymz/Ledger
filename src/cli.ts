#!/usr/bin/env node

import fs from "fs";
import path from "path";
import { AuthorizationDecision } from "./model/types";

function usage(exitCode: number): never {
  const msg = [
    "ledger explain <decision.json>",
  ].join("\n");
  // eslint-disable-next-line no-console
  console.error(msg);
  process.exit(exitCode);
}

function readDecision(decisionPath: string): AuthorizationDecision {
  const raw = fs.readFileSync(decisionPath, "utf8");
  const doc = JSON.parse(raw);
  return doc as AuthorizationDecision;
}

function printExplain(decision: AuthorizationDecision) {
  // eslint-disable-next-line no-console
  console.log(`decision_schema_version=${(decision as any).decision_schema_version ?? "(missing)"}`);
  // eslint-disable-next-line no-console
  console.log(`decision_id=${decision.decision_id}`);
  // eslint-disable-next-line no-console
  console.log(`timestamp=${decision.timestamp}`);
  // eslint-disable-next-line no-console
  console.log(`result=${decision.result}`);
  // eslint-disable-next-line no-console
  console.log(`policy_version_hash=${decision.policy_version_hash}`);
  // eslint-disable-next-line no-console
  console.log(`attribute_contract_id=${(decision as any).attribute_contract_id ?? "(missing)"}`);
  // eslint-disable-next-line no-console
  console.log(`attribute_contract_version=${decision.attribute_contract_version}`);
  // eslint-disable-next-line no-console
  console.log(`attribute_contract_hash=${(decision as any).attribute_contract_hash ?? "(missing)"}`);

  // eslint-disable-next-line no-console
  console.log("policy_bundles=");
  if (!decision.policy_bundles || decision.policy_bundles.length === 0) {
    // eslint-disable-next-line no-console
    console.log("  (none)");
  } else {
    for (const b of decision.policy_bundles) {
      // eslint-disable-next-line no-console
      console.log(`  - ${b.bundle_id}@${b.version}${b.tier ? ` (${b.tier})` : ""}`);
    }
  }

  // eslint-disable-next-line no-console
  console.log("violations=");
  if (!decision.violations || decision.violations.length === 0) {
    // eslint-disable-next-line no-console
    console.log("  (none)");
  } else {
    for (const v of decision.violations) {
      const bundle = v.policy_bundle ? ` [${v.policy_bundle.bundle_id}@${v.policy_bundle.version}]` : "";
      // eslint-disable-next-line no-console
      console.log(`  - ${v.constraint_id}: ${v.deny_reason}${bundle}`);
    }
  }

  // eslint-disable-next-line no-console
  console.log("attributes_used=");
  // Best-effort: values actually resolved during evaluation.
  const keys = Object.keys(decision.evaluation?.paths ?? {});
  if (keys.length === 0) {
    // eslint-disable-next-line no-console
    console.log("  (none)");
  } else {
    for (const k of keys.sort()) {
      // eslint-disable-next-line no-console
      console.log(`  - ${k}=${JSON.stringify((decision.evaluation.paths as any)[k])}`);
    }
  }

  if (decision.evaluation?.errors?.length) {
    // eslint-disable-next-line no-console
    console.log("evaluation_errors=");
    for (const e of decision.evaluation.errors) {
      // eslint-disable-next-line no-console
      console.log(`  - ${e}`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 2) usage(2);

  const cmd = args[0];
  if (cmd !== "explain") usage(2);

  const decisionPath = path.resolve(process.cwd(), args[1]);
  const decision = readDecision(decisionPath);
  printExplain(decision);
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e?.message ?? String(e));
  process.exit(1);
});
