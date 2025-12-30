import { describe, it, expect } from "vitest";
import { evaluate } from "../src/expr/evaluator";

const ctx = {
  subject: { id: "u_123", type: "user", permissions: ["invoice:view"], attributes: { department: "finance" } },
  resource: { type: "invoice", id: "inv_456", attributes: { owner_id: "u_999", amount: 1200, status: "pending" } },
  action: "invoice:approve",
};

describe("expression evaluator", () => {
  it("supports == and !=", () => {
    const eq = { op: "==", left: { path: "subject.attributes.department" }, right: { value: "finance" } } as const;
    const ne = { op: "!=", left: { path: "resource.attributes.status" }, right: { value: "approved" } } as const;
    expect(evaluate(eq, ctx)).toEqual({ value: true, errors: [] });
    expect(evaluate(ne, ctx)).toEqual({ value: true, errors: [] });
  });

  it("supports and/or/not", () => {
    const expr = {
      op: "and",
      args: [
        { op: "==", left: { path: "resource.attributes.status" }, right: { value: "pending" } },
        { op: "not", arg: { op: "==", left: { value: 1 }, right: { value: 2 } } },
      ],
    } as const;
    expect(evaluate(expr, ctx)).toEqual({ value: true, errors: [] });
  });

  it("supports in for arrays", () => {
    const expr = { op: "in", left: { value: "invoice:view" }, right: { path: "subject.permissions" } } as const;
    expect(evaluate(expr, ctx)).toEqual({ value: true, errors: [] });
  });

  it("errors on missing path and causes fail-closed at engine", () => {
    const expr = { op: "==", left: { path: "subject.attributes.missing" }, right: { value: "x" } } as const;
    const res = evaluate(expr, ctx);
    expect(res.errors.length).toBeGreaterThan(0);
  });
});
