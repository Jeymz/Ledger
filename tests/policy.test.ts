import { describe, it, expect } from "vitest";
import { loadPolicyFromFile } from "../src/policy/loader";
import path from "path";

describe("policy loader and hashing", () => {
  it("loads YAML policy and computes hash", () => {
    const p = path.join(process.cwd(), "policies", "starter.yaml");
    const loaded = loadPolicyFromFile(p);
    expect(loaded.constraints.length).toBeGreaterThan(0);
    expect(loaded.policyVersionHash.startsWith("sha256:")).toBe(true);
  });
});
