export type Primitive = string | number | boolean | null;

export type Subject = {
  id: string;
  type: string;
  permissions?: string[];
  attributes?: Record<string, unknown>;
};

export type Resource = {
  type: string;
  id: string;
  attributes?: Record<string, unknown>;
};

export type Environment = Record<string, unknown>;

export type PolicyBundleRef = {
  bundle_id: string;
  version: string;
  tier?: "global" | "domain" | "application";
};

export type AuthorizationDecision = {
  // Explicit contract version for downstream stability.
  decision_schema_version: string; // e.g. "1.1"
  decision_id: string;
  timestamp: string; // ISO8601
  policy_version_hash: string; // sha256:...

  // vNext metadata for forensic/audit replay
  policy_bundles: PolicyBundleRef[];
  attribute_contract_id: string; // e.g. "finance-contract" or "none"
  attribute_contract_version: string; // e.g. 2025-01-12 or semver
  attribute_contract_hash: string; // sha256:... or "none"
  subject: Subject;
  action: string;
  resource: Resource;
  result: "allow" | "deny";
  violations: Array<{
    constraint_id: string;
    deny_reason: string;
    description?: string;
    policy_bundle?: {
      bundle_id: string;
      version: string;
      tier?: "global" | "domain" | "application";
    };
  }>;
  environment?: Environment;
  evaluation: {
    errors: string[];
    // Best-effort trace of values used during evaluation (path -> resolved value)
    paths: Record<string, unknown>;
  };
};

export type AuthorizeInput = {
  subject: Subject;
  action: string;
  resource: Resource;
  environment?: Environment;
};

export type AuthorizeOutput = {
  result: "allow" | "deny";
  decision: AuthorizationDecision;
};
