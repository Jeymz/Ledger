import { describe, it, expect } from "vitest";
import { loadPolicyFromFile } from "../src/policy/loader";
import { AuthzEngine } from "../src/engine/engine";
import path from "path";

describe("golden decision fixture", () => {
  it("produces deterministic decision with injected clock/id", async () => {
    const p = path.join(process.cwd(), "policies", "starter.yaml");
    const loaded = loadPolicyFromFile(p);
    const engine = new AuthzEngine({
      constraints: loaded.constraints,
      policyVersionHash: loaded.policyVersionHash,
      generateId: () => "01JXXXXXX",
      now: () => "2025-12-30T15:04:05Z",
    });

    const subject = { id: "u_123", type: "user", permissions: ["invoice:view"], attributes: { department: "finance" } };
    const resource = { type: "invoice", id: "inv_456", attributes: { owner_id: "u_999", amount: 1200, status: "pending" } };

    const out = await engine.authorize({ subject, action: "invoice:approve", resource, environment: { request_id: "req_abc" } });

    expect(out.decision.decision_id).toBe("01JXXXXXX");
    expect(out.decision.timestamp).toBe("2025-12-30T15:04:05Z");
    expect(out.decision.policy_version_hash.startsWith("sha256:")).toBe(true);
    expect(out.decision.result).toBe("deny");
    expect(out.decision.violations.length).toBe(1);
    expect(out.decision.violations[0].deny_reason).toBe("MISSING_PERMISSION");
    expect(out.decision.environment?.request_id).toBe("req_abc");
    expect(out.decision.evaluation.errors.length).toBe(0);
  });
});
