import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import stringify from "fast-json-stable-stringify";
import crypto from "crypto";
import { Constraint, Policy } from "./types";

export type LoadedPolicy = {
  constraints: Policy;
  policyVersionHash: string; // sha256:...
};

function canonicalize(constraints: Policy): string {
  const sorted = [...constraints].sort((a, b) => a.id.localeCompare(b.id));
  // Normalize keys by constructing plain objects
  const normalized = sorted.map((c) => ({
    id: c.id,
    description: c.description ?? undefined,
    applies_to: { action: c.applies_to.action, resource_type: c.applies_to.resource_type },
    when: c.when,
    deny_reason: c.deny_reason,
  }));
  return stringify(normalized);
}

function hashCanonicalJson(canon: string): string {
  const h = crypto.createHash("sha256").update(canon).digest("hex");
  return `sha256:${h}`;
}

export function loadPolicyFromFile(policyPath: string): LoadedPolicy {
  const ext = path.extname(policyPath).toLowerCase();
  const raw = fs.readFileSync(policyPath, "utf8");
  let constraints: Policy;
  if (ext === ".yaml" || ext === ".yml") {
    // Use JSON_SCHEMA to avoid custom YAML types and unsafe constructions
    const doc = yaml.load(raw, { schema: yaml.JSON_SCHEMA }) as any;
    if (!Array.isArray(doc)) throw new Error("Policy YAML must be an array of constraints");
    constraints = doc as Policy;
  } else if (ext === ".json") {
    const doc = JSON.parse(raw);
    if (!Array.isArray(doc)) throw new Error("Policy JSON must be an array of constraints");
    constraints = doc as Policy;
  } else {
    throw new Error("Unsupported policy file extension");
  }
  // Validate shape of each constraint to avoid surprising types
  for (const c of constraints) {
    if (typeof c.id !== "string" || c.id.trim() === "") throw new Error("Constraint id must be a non-empty string");
    if (!c.applies_to || typeof c.applies_to.action !== "string" || typeof c.applies_to.resource_type !== "string") throw new Error(`Constraint ${c.id} missing applies_to.action/resource_type`);
    if (typeof c.deny_reason !== "string" || c.deny_reason.trim() === "") throw new Error(`Constraint ${c.id} must have a deny_reason`);
    if (!c.when || typeof c.when !== "object") throw new Error(`Constraint ${c.id} must have a when expression (AST object)`);
  }

  const canon = canonicalize(constraints);
  const policyVersionHash = hashCanonicalJson(canon);
  return { constraints, policyVersionHash };
}
