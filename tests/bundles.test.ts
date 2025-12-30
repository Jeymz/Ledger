import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import stringify from "fast-json-stable-stringify";

import { loadPolicyBundles } from "../src/policy/bundles";
import { AuthzEngine } from "../src/engine/engine";

function sha256(canon: string): string {
  const h = crypto.createHash("sha256").update(canon).digest("hex");
  return `sha256:${h}`;
}

function canonicalizeConstraints(constraints: any[]): any[] {
  const sorted = [...constraints].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return sorted.map((c) => ({
    id: c.id,
    description: c.description ?? undefined,
    applies_to: { action: c.applies_to.action, resource_type: c.applies_to.resource_type },
    when: c.when,
    deny_reason: c.deny_reason,
  }));
}

function bundleContentHash(metadata: { bundle_id: string; version: string; tier?: string }, constraints: any[]): string {
  const canon = stringify({
    bundle_id: metadata.bundle_id,
    version: metadata.version,
    tier: metadata.tier ?? undefined,
    constraints: canonicalizeConstraints(constraints),
  });
  return sha256(canon);
}

function writeYaml(p: string, content: string) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, "utf8");
}

describe("vNext policy bundles + attribute contracts", () => {
  it("loads signed bundle, validates against contract, and propagates decision metadata", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-bundle-"));
    const bundleDir = path.join(tmp, "bundle");

    const contractPath = path.join(tmp, "contract.yaml");
    writeYaml(
      contractPath,
      [
        "contract_id: finance-contract",
        "version: 2025-01-12",
        "subject_attributes:",
        "  department:",
        "    type: string",
        "resource_attributes:",
        "  classification:",
        "    type: enum",
        "    values: [public, internal, confidential, restricted]",
      ].join("\n")
    );

    const constraints = [
      {
        id: "deny_non_finance_invoice_approve",
        description: "Only finance can approve invoices",
        applies_to: { action: "invoice:approve", resource_type: "invoice" },
        when: { op: "!=", left: { path: "subject.attributes.department" }, right: { value: "finance" } },
        deny_reason: "SUBJECT_NOT_FINANCE",
      },
    ];

    const metadata = { bundle_id: "core-finance-policies", version: "1.3.0", tier: "domain" };
    const content_hash = bundleContentHash(metadata, constraints);

    writeYaml(
      path.join(bundleDir, "metadata.yaml"),
      [
        `bundle_id: ${metadata.bundle_id}`,
        `version: ${metadata.version}`,
        `tier: ${metadata.tier}`,
        `content_hash: ${content_hash}`,
        `signature: ${content_hash}`,
      ].join("\n")
    );

    writeYaml(path.join(bundleDir, "constraints", "invoice.yaml"), stringify(constraints));

    const loaded = loadPolicyBundles({ bundleDirs: [bundleDir], attributeContractPath: contractPath, requireSignature: true });
    expect(loaded.policyBundles.length).toBe(1);
    expect(loaded.policyBundles[0].bundle_id).toBe("core-finance-policies");
    expect(loaded.attributeContractId).toBe("finance-contract");
    expect(loaded.attributeContractVersion).toBe("2025-01-12");
    expect(loaded.attributeContractHash.startsWith("sha256:")).toBe(true);

    const engine = new AuthzEngine({
      constraints: loaded.constraints,
      policyVersionHash: loaded.policyVersionHash,
      policyBundles: loaded.policyBundles,
      attributeContractId: loaded.attributeContractId,
      attributeContractVersion: loaded.attributeContractVersion,
      attributeContractHash: loaded.attributeContractHash,
      generateId: () => "01JTESTID",
      now: () => "2025-12-30T15:04:05Z",
    });

    const out = await engine.authorize({
      subject: { id: "u1", type: "user", attributes: { department: "sales" } },
      action: "invoice:approve",
      resource: { type: "invoice", id: "inv1" },
    });

    expect(out.result).toBe("deny");
    expect(out.decision.decision_schema_version).toBe("1.1");
    expect(out.decision.policy_bundles[0].bundle_id).toBe("core-finance-policies");
    expect(out.decision.attribute_contract_id).toBe("finance-contract");
    expect(out.decision.attribute_contract_version).toBe("2025-01-12");
    expect(out.decision.attribute_contract_hash.startsWith("sha256:")).toBe(true);
    expect(out.decision.violations[0].policy_bundle?.bundle_id).toBe("core-finance-policies");
    expect(Object.keys(out.decision.evaluation.paths).length).toBeGreaterThan(0);

    const outs = await engine.evaluateMany([
      {
        subject: { id: "u2", type: "user", attributes: { department: "finance" } },
        action: "invoice:approve",
        resource: { type: "invoice", id: "inv2" },
      },
      {
        subject: { id: "u3", type: "user", attributes: { department: "sales" } },
        action: "invoice:approve",
        resource: { type: "invoice", id: "inv3" },
      },
    ]);
    expect(outs.length).toBe(2);
    expect(outs[0].result).toBe("allow");
    expect(outs[1].result).toBe("deny");
  });

  it("fails closed when bundle integrity/signature mismatches", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-bundle-bad-"));
    const bundleDir = path.join(tmp, "bundle");

    writeYaml(
      path.join(bundleDir, "metadata.yaml"),
      [
        "bundle_id: core-finance-policies",
        "version: 1.3.0",
        "tier: domain",
        "content_hash: sha256:deadbeef",
        "signature: sha256:deadbeef",
      ].join("\n")
    );

    writeYaml(
      path.join(bundleDir, "constraints", "invoice.yaml"),
      stringify([
        {
          id: "deny_non_finance_invoice_approve",
          applies_to: { action: "invoice:approve", resource_type: "invoice" },
          when: { op: "!=", left: { path: "subject.attributes.department" }, right: { value: "finance" } },
          deny_reason: "SUBJECT_NOT_FINANCE",
        },
      ])
    );

    expect(() => loadPolicyBundles({ bundleDirs: [bundleDir], requireSignature: true })).toThrow(/content_hash mismatch/i);
  });

  it("rejects bundles referencing undeclared attributes", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ledger-bundle-contract-"));
    const bundleDir = path.join(tmp, "bundle");

    const contractPath = path.join(tmp, "contract.yaml");
    writeYaml(
      contractPath,
      [
        "contract_id: finance-contract",
        "version: 2025-01-12",
        "subject_attributes:",
        "  department:",
        "    type: string",
        "resource_attributes: {}",
      ].join("\n")
    );

    const constraints = [
      {
        id: "deny_unknown_subject_attr",
        applies_to: { action: "invoice:approve", resource_type: "invoice" },
        when: { op: "==", left: { path: "subject.attributes.nope" }, right: { value: "x" } },
        deny_reason: "NOPE",
      },
    ];

    const metadata = { bundle_id: "core-finance-policies", version: "1.3.0", tier: "domain" };
    const content_hash = bundleContentHash(metadata, constraints);

    writeYaml(
      path.join(bundleDir, "metadata.yaml"),
      [
        `bundle_id: ${metadata.bundle_id}`,
        `version: ${metadata.version}`,
        `tier: ${metadata.tier}`,
        `content_hash: ${content_hash}`,
        `signature: ${content_hash}`,
      ].join("\n")
    );

    writeYaml(path.join(bundleDir, "constraints", "invoice.yaml"), stringify(constraints));

    expect(() =>
      loadPolicyBundles({ bundleDirs: [bundleDir], attributeContractPath: contractPath, requireSignature: true })
    ).toThrow(/Undeclared subject attribute/i);
  });
});
