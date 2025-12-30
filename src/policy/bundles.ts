import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import stringify from "fast-json-stable-stringify";
import crypto from "crypto";
import { Constraint, PolicyTier } from "./types";
import { AttributeContract, hashAttributeContract, loadAttributeContractFromFile, validateConstraintAgainstContract } from "../contracts/attributeContract";

export type PolicyBundleMetadata = {
  bundle_id: string;
  version: string;
  owner?: string;
  approved_by?: string[];
  created_at?: string;
  tier?: PolicyTier;

  // vNext: placeholder integrity/signature fields.
  // The loader fail-closes if these are present but invalid, and (by default) also requires them.
  content_hash?: string; // sha256:...
  signature?: string;
};

export type LoadedPolicyBundles = {
  constraints: Constraint[];
  policyVersionHash: string;
  policyBundles: Array<{ bundle_id: string; version: string; tier?: PolicyTier }>;
  attributeContract?: AttributeContract;
  attributeContractId: string;
  attributeContractVersion: string;
  attributeContractHash: string;
};

function parseYamlOrJsonFile(p: string): any {
  const ext = path.extname(p).toLowerCase();
  const raw = fs.readFileSync(p, "utf8");
  if (ext === ".yaml" || ext === ".yml") return yaml.load(raw, { schema: yaml.JSON_SCHEMA });
  if (ext === ".json") return JSON.parse(raw);
  throw new Error(`Unsupported file extension for ${p}`);
}

function canonicalizeConstraints(constraints: Constraint[]): string {
  const sorted = [...constraints].sort((a, b) => a.id.localeCompare(b.id));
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

function canonicalBundleContent(metadata: PolicyBundleMetadata, constraints: Constraint[]): string {
  // Canonical content for integrity/signature checks.
  return stringify({
    bundle_id: metadata.bundle_id,
    version: metadata.version,
    tier: metadata.tier ?? undefined,
    constraints: JSON.parse(canonicalizeConstraints(constraints)),
  });
}

function validateConstraintShape(c: any, fileHint: string): asserts c is Constraint {
  if (typeof c.id !== "string" || c.id.trim() === "") throw new Error(`Constraint id must be a non-empty string (${fileHint})`);
  if (!c.applies_to || typeof c.applies_to.action !== "string" || typeof c.applies_to.resource_type !== "string") {
    throw new Error(`Constraint ${c.id} missing applies_to.action/resource_type (${fileHint})`);
  }
  if (typeof c.deny_reason !== "string" || c.deny_reason.trim() === "") throw new Error(`Constraint ${c.id} must have a deny_reason (${fileHint})`);
  if (!c.when || typeof c.when !== "object") throw new Error(`Constraint ${c.id} must have a when expression (AST object) (${fileHint})`);
}

export function loadPolicyBundleFromDir(opts: {
  bundleDir: string;
  attributeContract?: AttributeContract;
  requireSignature?: boolean; // default true
}): {
  metadata: PolicyBundleMetadata;
  constraints: Constraint[];
  bundleRef: { bundle_id: string; version: string; tier?: PolicyTier };
} {
  const bundleDir = opts.bundleDir;
  const metadataPath = path.join(bundleDir, "metadata.yaml");
  if (!fs.existsSync(metadataPath)) throw new Error(`Bundle missing metadata.yaml: ${bundleDir}`);

  const metadataRaw = parseYamlOrJsonFile(metadataPath);
  if (!metadataRaw || typeof metadataRaw !== "object") throw new Error(`Bundle metadata must be an object: ${metadataPath}`);

  const metadata: PolicyBundleMetadata = {
    bundle_id: metadataRaw.bundle_id,
    version: metadataRaw.version,
    owner: typeof metadataRaw.owner === "string" ? metadataRaw.owner : undefined,
    approved_by: Array.isArray(metadataRaw.approved_by) ? metadataRaw.approved_by.filter((x: any) => typeof x === "string") : undefined,
    created_at: typeof metadataRaw.created_at === "string" ? metadataRaw.created_at : undefined,
    tier: metadataRaw.tier,
    content_hash: typeof metadataRaw.content_hash === "string" ? metadataRaw.content_hash : undefined,
    signature: typeof metadataRaw.signature === "string" ? metadataRaw.signature : undefined,
  };

  if (typeof metadata.bundle_id !== "string" || metadata.bundle_id.trim() === "") throw new Error(`Bundle metadata missing bundle_id: ${metadataPath}`);
  if (typeof metadata.version !== "string" || metadata.version.trim() === "") throw new Error(`Bundle metadata missing version: ${metadataPath}`);
  if (!metadata.tier) {
    throw new Error(`Bundle metadata missing tier (required): ${metadataPath}`);
  }
  if (metadata.tier !== "global" && metadata.tier !== "domain" && metadata.tier !== "application") {
    throw new Error(`Bundle metadata has invalid tier '${String(metadata.tier)}': ${metadataPath}`);
  }

  const constraintsDir = path.join(bundleDir, "constraints");
  if (!fs.existsSync(constraintsDir) || !fs.statSync(constraintsDir).isDirectory()) {
    throw new Error(`Bundle missing constraints/ directory: ${bundleDir}`);
  }

  const files = fs
    .readdirSync(constraintsDir)
    .filter((f) => [".yaml", ".yml", ".json"].includes(path.extname(f).toLowerCase()))
    .map((f) => path.join(constraintsDir, f));

  const constraints: Constraint[] = [];
  for (const f of files) {
    const doc = parseYamlOrJsonFile(f);
    const arr = Array.isArray(doc) ? doc : [doc];
    for (const raw of arr) {
      validateConstraintShape(raw, f);
      const c: Constraint = {
        id: raw.id,
        description: typeof raw.description === "string" ? raw.description : undefined,
        applies_to: { action: raw.applies_to.action, resource_type: raw.applies_to.resource_type },
        when: raw.when,
        deny_reason: raw.deny_reason,
        source: { bundle_id: metadata.bundle_id, version: metadata.version, tier: metadata.tier, file: path.relative(bundleDir, f) },
      };

      if (opts.attributeContract) {
        const contractErrors = validateConstraintAgainstContract({
          constraint_id: c.id,
          when: c.when,
          contract: opts.attributeContract,
        });
        if (contractErrors.length > 0) {
          const msg = contractErrors.map((e) => e.message).join("; ");
          throw new Error(`Attribute contract validation failed for ${c.id}: ${msg}`);
        }
      }

      constraints.push(c);
    }
  }

  // Guardrail: prevent id shadowing across bundles (enforced again at merge level).
  const dupes = new Set<string>();
  const seen = new Set<string>();
  for (const c of constraints) {
    if (seen.has(c.id)) dupes.add(c.id);
    seen.add(c.id);
  }
  if (dupes.size > 0) throw new Error(`Duplicate constraint id(s) within bundle ${metadata.bundle_id}: ${[...dupes].join(", ")}`);

  const requireSig = opts.requireSignature ?? true;
  const canon = canonicalBundleContent(metadata, constraints);
  const computed = hashCanonicalJson(canon);

  if (requireSig) {
    if (!metadata.content_hash) throw new Error(`Bundle metadata missing content_hash (required): ${metadataPath}`);
    if (metadata.content_hash !== computed) throw new Error(`Bundle content_hash mismatch: expected ${computed}, got ${metadata.content_hash}`);
    if (!metadata.signature) throw new Error(`Bundle metadata missing signature (required): ${metadataPath}`);
    // Placeholder signature scheme: signature must equal content_hash.
    if (metadata.signature !== metadata.content_hash) throw new Error(`Bundle signature validation failed for ${metadata.bundle_id}@${metadata.version}`);
  } else {
    // If provided, still verify fail-closed on mismatch.
    if (metadata.content_hash && metadata.content_hash !== computed) throw new Error(`Bundle content_hash mismatch: expected ${computed}, got ${metadata.content_hash}`);
    if (metadata.signature && metadata.content_hash && metadata.signature !== metadata.content_hash) throw new Error(`Bundle signature validation failed for ${metadata.bundle_id}@${metadata.version}`);
  }

  return {
    metadata,
    constraints,
    bundleRef: { bundle_id: metadata.bundle_id, version: metadata.version, tier: metadata.tier },
  };
}

export function loadPolicyBundles(opts: {
  bundleDirs: string[];
  attributeContractPath?: string;
  requireSignature?: boolean; // default true
}): LoadedPolicyBundles {
  const attributeContract = opts.attributeContractPath ? loadAttributeContractFromFile(opts.attributeContractPath) : undefined;
  const attributeContractId = attributeContract?.contract_id ?? "none";
  const attributeContractVersion = attributeContract?.version ?? "none";
  const attributeContractHash = attributeContract ? hashAttributeContract(attributeContract) : "none";

  const allConstraints: Constraint[] = [];
  const bundleRefs: Array<{ bundle_id: string; version: string; tier?: PolicyTier }> = [];

  for (const dir of opts.bundleDirs) {
    const loaded = loadPolicyBundleFromDir({
      bundleDir: dir,
      attributeContract,
      requireSignature: opts.requireSignature,
    });
    bundleRefs.push(loaded.bundleRef);
    allConstraints.push(...loaded.constraints);
  }

  // Cross-bundle guardrail: prevent shadowing by duplicate ids.
  const byId = new Map<string, Constraint>();
  for (const c of allConstraints) {
    const prev = byId.get(c.id);
    if (!prev) {
      byId.set(c.id, c);
      continue;
    }
    // Allow duplicates only if identical AND same tier (governance scaffolding).
    const canonPrev = stringify({
      id: prev.id,
      description: prev.description ?? undefined,
      applies_to: prev.applies_to,
      when: prev.when,
      deny_reason: prev.deny_reason,
    });
    const canonNext = stringify({
      id: c.id,
      description: c.description ?? undefined,
      applies_to: c.applies_to,
      when: c.when,
      deny_reason: c.deny_reason,
    });
    if (canonPrev !== canonNext) {
      throw new Error(`Constraint id shadowing across bundles is forbidden: '${c.id}'`);
    }

    const prevTier = prev.source?.tier;
    const nextTier = c.source?.tier;
    if (prevTier && nextTier && prevTier !== nextTier) {
      throw new Error(
        `Constraint id duplication across tiers is forbidden: '${c.id}' (${prevTier} vs ${nextTier})`
      );
    }
  }

  const policyVersionHash = hashCanonicalJson(canonicalizeConstraints(allConstraints));

  return {
    constraints: allConstraints,
    policyVersionHash,
    policyBundles: bundleRefs,
    attributeContract,
    attributeContractId,
    attributeContractVersion,
    attributeContractHash,
  };
}
