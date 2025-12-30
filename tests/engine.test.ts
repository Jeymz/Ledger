import { describe, it, expect } from "vitest";
import { AuthzEngine } from "../src/engine/engine";
import { Constraint } from "../src/policy/types";

const baseSubject = { id: "u_123", type: "user", permissions: ["invoice:view"], attributes: { department: "finance" } };
const baseResource = { type: "invoice", id: "inv_456", attributes: { owner_id: "u_999", amount: 1200, status: "pending" } };

const constraints: Constraint[] = [
  {
    id: "deny_missing_invoice_approve_permission",
    description: "Must have invoice:approve permission",
    applies_to: { action: "invoice:approve", resource_type: "invoice" },
    when: { op: "not", arg: { op: "in", left: { value: "invoice:approve" }, right: { path: "subject.permissions" } } },
    deny_reason: "MISSING_PERMISSION",
  },
  {
    id: "deny_self_approval",
    description: "Cannot approve your own invoice",
    applies_to: { action: "invoice:approve", resource_type: "invoice" },
    when: { op: "==", left: { path: "resource.attributes.owner_id" }, right: { path: "subject.id" } },
    deny_reason: "SELF_APPROVAL",
  },
];

function makeEngine() {
  return new AuthzEngine({
    constraints,
    policyVersionHash: "sha256:test",
    generateId: () => "01JTESTID",
    now: () => "2025-12-30T15:04:05Z",
  });
}

describe("engine deny-first behavior", () => {
  it("denies when constraint violated", async () => {
    const engine = makeEngine();
    const out = await engine.authorize({ subject: baseSubject, action: "invoice:approve", resource: { ...baseResource, attributes: { ...baseResource.attributes, owner_id: baseSubject.id } } });
    expect(out.result).toBe("deny");
    expect(out.decision.violations.some(v => v.constraint_id === "deny_self_approval")).toBe(true);
  });

  it("allows when no violations and no errors", async () => {
    const engine = makeEngine();
    const out = await engine.authorize({ subject: { ...baseSubject, permissions: ["invoice:view", "invoice:approve"] }, action: "invoice:approve", resource: baseResource });
    expect(out.result).toBe("allow");
    expect(out.decision.violations.length).toBe(0);
    expect(out.decision.evaluation.errors.length).toBe(0);
  });

  it("fail-closed on evaluation error", async () => {
    const engine = makeEngine();
    const badConstraint: Constraint = {
      id: "bad_op",
      description: "unsupported op",
      applies_to: { action: "invoice:approve", resource_type: "invoice" },
      when: { op: "unknown" as any, left: { value: 1 }, right: { value: 2 } } as any,
      deny_reason: "BAD",
    };
    const engine2 = new AuthzEngine({
      constraints: [...constraints, badConstraint],
      policyVersionHash: "sha256:test",
      generateId: () => "01JTESTID",
      now: () => "2025-12-30T15:04:05Z",
    });
    const out = await engine2.authorize({ subject: { ...baseSubject, permissions: ["invoice:view", "invoice:approve"] }, action: "invoice:approve", resource: baseResource });
    expect(out.result).toBe("deny");
    expect(out.decision.evaluation.errors.some(e => e.includes("bad_op"))).toBe(true);
  });
});
