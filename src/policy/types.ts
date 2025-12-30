import { Expression } from "../expr/ast";

export type PolicyTier = "global" | "domain" | "application";

export type ConstraintSource = {
  bundle_id: string;
  version: string;
  tier?: PolicyTier;
  file?: string;
};

export type Constraint = {
  id: string;
  description?: string;
  applies_to: {
    action: string;
    resource_type: string;
  };
  when: Expression;
  deny_reason: string;
  source?: ConstraintSource;
};

export type Policy = Constraint[];
