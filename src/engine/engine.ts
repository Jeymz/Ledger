import { AuthorizationDecision, AuthorizeInput, AuthorizeOutput, PolicyBundleRef } from "../model/types";
import { Constraint } from "../policy/types";
import { evaluate } from "../expr/evaluator";
import { AuditSink, NullSink, AuditMode } from "../audit/sinks";
import crypto from "crypto";

export type EngineOptions = {
  constraints: Constraint[];
  policyVersionHash: string;
  policyBundles?: PolicyBundleRef[];
  attributeContractId?: string;
  attributeContractVersion?: string;
  attributeContractHash?: string;
  decisionSchemaVersion?: string;
  sink?: AuditSink;
  auditMode?: AuditMode; // default: best-effort
  generateId?: () => string; // for tests
  now?: () => string; // ISO timestamp provider for tests
};

function defaultId(): string {
  // time-prefixed sortable id: YYYYMMDDHHmmssSSS-<randomhex>
  const d = new Date();
  const ts = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}${String(d.getUTCSeconds()).padStart(2, "0")}${String(d.getUTCMilliseconds()).padStart(3, "0")}`;
  const rand = crypto.randomBytes(6).toString("hex");
  return `${ts}-${rand}`;
}

function defaultNow(): string {
  return new Date().toISOString();
}

export class AuthzEngine {
  private constraints: Constraint[];
  private policyVersionHash: string;
  private policyBundles: PolicyBundleRef[];
  private decisionSchemaVersion: string;
  private attributeContractId: string;
  private attributeContractVersion: string;
  private attributeContractHash: string;
  private sink: AuditSink;
  private auditMode: AuditMode;
  private genId: () => string;
  private nowFn: () => string;

  constructor(opts: EngineOptions) {
    this.constraints = opts.constraints;
    this.policyVersionHash = opts.policyVersionHash;
    this.policyBundles = opts.policyBundles ?? [];
    this.decisionSchemaVersion = opts.decisionSchemaVersion ?? "1.1";
    this.attributeContractId = opts.attributeContractId ?? "none";
    this.attributeContractVersion = opts.attributeContractVersion ?? "none";
    this.attributeContractHash = opts.attributeContractHash ?? "none";
    this.sink = opts.sink ?? new NullSink();
    // Default to strict auditing to meet decision-grade evidence guarantees
    this.auditMode = opts.auditMode ?? "strict";
    this.genId = opts.generateId ?? defaultId;
    this.nowFn = opts.now ?? defaultNow;
  }

  async authorize(input: AuthorizeInput): Promise<AuthorizeOutput> {
    // Snapshot inputs to ensure decision-as-artifact (no later mutation)
    const snapshotSubject = input.subject ? JSON.parse(JSON.stringify(input.subject)) : undefined;
    const snapshotResource = input.resource ? JSON.parse(JSON.stringify(input.resource)) : undefined;
    const snapshotEnvironment = input.environment ? JSON.parse(JSON.stringify(input.environment)) : undefined;

    const decision: AuthorizationDecision = {
      decision_schema_version: this.decisionSchemaVersion,
      decision_id: this.genId(),
      timestamp: this.nowFn(),
      policy_version_hash: this.policyVersionHash,
      policy_bundles: JSON.parse(JSON.stringify(this.policyBundles)),
      attribute_contract_id: this.attributeContractId,
      attribute_contract_version: this.attributeContractVersion,
      attribute_contract_hash: this.attributeContractHash,
      subject: snapshotSubject as any,
      action: input.action,
      resource: snapshotResource as any,
      result: "deny", // default fail-closed
      violations: [],
      environment: snapshotEnvironment as any,
      evaluation: { errors: [], paths: {} },
    };

    // Keep `decision` mutable during evaluation so the engine can collect violations/errors.
    // The immutable artifact will be created in `finish()` just before emission.

    try {
      // 1. Validate inputs (minimal: presence and types)
      if (!input.subject || !input.resource || !input.action) {
        decision.evaluation.errors.push("Missing required input fields");
        return this.finish(decision);
      }

      // 2. Match constraints by action and resource_type
      const matched = this.constraints.filter(
        (c) => c.applies_to.action === input.action && c.applies_to.resource_type === input.resource.type
      );

      // 3. Evaluate each constraint independently
      for (const c of matched) {
        const res = evaluate(c.when, {
          subject: input.subject,
          resource: input.resource,
          action: input.action,
        }, { paths: decision.evaluation.paths });
        // 4. Collect violated constraints
        if (res.errors.length > 0) {
          decision.evaluation.errors.push(...res.errors.map((e) => `${c.id}: ${e}`));
        }
        if (res.value === true) {
          decision.violations.push({
            constraint_id: c.id,
            deny_reason: c.deny_reason,
            description: c.description,
            policy_bundle: c.source
              ? { bundle_id: c.source.bundle_id, version: c.source.version, tier: c.source.tier }
              : undefined,
          });
        }
      }

      // 5-6. Decide: any violation or any error ⇒ deny, else allow
      decision.result =
        decision.violations.length > 0 || decision.evaluation.errors.length > 0 ? "deny" : "allow";

      // 7. Emit immutable decision record
      return await this.finish(decision);
    } catch (err: any) {
      decision.evaluation.errors.push(`Engine error: ${err?.message ?? String(err)}`);
      decision.result = "deny"; // fail-closed
      return this.finish(decision);
    }
  }

  private async finish(decision: AuthorizationDecision): Promise<AuthorizeOutput> {
    // Create an immutable artifact for emission so downstream receivers cannot mutate the stored record
    function deepFreeze(obj: any) {
      if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
        Object.freeze(obj);
        for (const key of Object.keys(obj)) {
          deepFreeze((obj as any)[key]);
        }
      }
      return obj;
    }

    const artifact = deepFreeze(JSON.parse(JSON.stringify(decision)));

    try {
      await Promise.resolve(this.sink.emit(artifact));
    } catch (e: any) {
      // Deterministic handling: in strict mode, treat sink failure as deny and record error
      const msg = e?.message ?? String(e);
      // record on the mutable decision for in-process visibility
      decision.evaluation.errors.push(`Audit sink failure: ${msg}`);
      if (this.auditMode === "strict") {
        decision.result = "deny";
      }
    }
    // Return the mutable decision (useful for callers/tests); the sink received a frozen artifact
    return { result: decision.result, decision };
  }

  async evaluateMany(inputs: AuthorizeInput[]): Promise<AuthorizeOutput[]> {
    // Deterministic order: evaluate sequentially.
    const outputs: AuthorizeOutput[] = [];
    for (const input of inputs) {
      outputs.push(await this.authorize(input));
    }
    return outputs;
  }
}
