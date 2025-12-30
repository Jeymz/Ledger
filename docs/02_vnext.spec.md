# Ledger - vNext Project Specification

## Consistent, Auditable Authorization Platform (Embedded-First)

**Status:** Draft for implementation  
**Target:** v0.2 (“Enterprise-ready foundation”)  
**Primary Audience:** Platform & application engineers  
**Secondary Audience:** Security, identity, and data governance teams

---

## 1. Purpose of This Phase

The MVP validated a **correct authorization core**.

This vNext phase delivers **organizational leverage**:

- Consistent authorization rules across services
- Clear ownership boundaries across teams
- Enterprise-grade audit evidence without developer friction
- A safe evolutionary path toward governance

> This phase scales the system across teams and services  
> **without changing the authorization model itself**.

---

## 2. Design North Star

> **Authorization rules are defined once, enforced everywhere, explained every time, and provable later.**

This release optimizes for:

- Cross-service consistency
- Cross-team collaboration
- Operational trust

---

## 3. Non-Negotiable Invariants

The following invariants remain unchanged from the MVP:

1. Constraint-first authorization (deny-only)
2. Decision-as-artifact (immutable, snapshotted)
3. Fail-closed semantics
4. Deterministic evaluation
5. Human-legible reasoning

Any new feature **must preserve these properties**.

---

## 4. vNext Core Capabilities

vNext introduces three platform capabilities layered on top of the existing engine:

1. **Policy Bundles** — consistency across applications  
2. **Attribute Contracts** — safe collaboration across teams  
3. **Decision Ledger Connectors** — enterprise-grade evidence

No central Policy Decision Point (PDP) is required at this stage.

---

## 5. Policy Bundles

### 5.1 Problem Being Solved

Authorization logic often drifts between services, even when teams intend consistency.
There is no canonical “this is the rule” artifact.

### 5.2 Policy Bundle Definition

A **Policy Bundle** is a versioned, signed collection of constraints shared across services.

```txt
policy-bundle/
├── metadata.yaml
├── constraints/
│   ├── invoice.yaml
│   ├── user.yaml
│   └── exports.yaml
└── README.md
```

### 5.3 Bundle Metadata

```yaml
bundle_id: core-finance-policies
version: 1.3.0
tier: domain # global | domain | application
owner: security-platform
approved_by:
  - security
  - data-finance
created_at: 2025-01-12

# Integrity / signing (vNext)
# - `content_hash` is computed over canonical bundle contents
# - `signature` attests to the same content (signature mechanism is implementation-defined)
content_hash: sha256:...
signature: <signature>
```

### 5.4 Engine Responsibilities

The embedded engine must:

- Load one or more policy bundles
- Enforce all constraints across all bundles
- Include bundle ID(s) and version(s) in decision records
- Fail closed if bundle integrity or signature validation fails

### 5.5 Value Delivered

- Structural consistency across services
- Elimination of copy-pasted authorization logic
- A single source of truth for access rules

---

## 6. Attribute Contracts

### 6.1 Problem Being Solved

Authorization fails in enterprises when:

- Policies reference attributes that do not exist
- Identity and application teams disagree on attribute meaning
- Data owners lack representation in access rules

### 6.2 Attribute Contract Definition

An **Attribute Contract** formally defines attributes, their types, ownership, and source of truth.

```yaml
contract_id: finance-contract
version: 2025-01-12

subject_attributes:
  department:
    type: string
    source: HRIS
    owner: identity
  region:
    type: string
    source: IdP
    owner: identity

resource_attributes:
  classification:
    type: enum
    values: [public, internal, confidential, restricted]
    owner: data-governance
  ownerId:
    type: string
    owner: application
```

### 6.3 Engine Enforcement

The engine must:

- Validate all constraints against declared attribute contracts
- Reject policy bundles referencing undeclared or mismatched attributes
- Fail validation before runtime execution

### 6.4 Impact

- Identity teams expose attributes safely
- Data owners define classification once
- Developers stop guessing attribute availability

---

## 7. Policy Ownership & Guardrails

### 7.1 Constraint Tiers

Introduce governance tiers (without changing evaluation semantics):

- **Global (non-removable)** — regulatory, security, residency rules
- **Domain (shared)** — business-unit policies
- **Application (local)** — workflow-specific constraints

### 7.2 Enforcement Rule

Application-level policies **cannot weaken higher-tier constraints**.
The engine enforces all constraints; the bundle system enforces ownership rules.

---

## 8. Decision Ledger vNext

### 8.1 Stable Ledger Contract

The `AuthorizationDecision` schema is frozen as a public contract for:

- SIEM ingestion
- Data lake storage
- Long-term retention
- Future replay and simulation

Decision records MUST include an explicit schema identifier:

```ts
decision_schema_version: "1.1"
```

This enables forward evolution without breaking downstream tooling.

### 8.2 Additional Required Metadata

Decision records must include:

- Policy bundle IDs, versions, and tiers
- Attribute contract provenance:
  - `attribute_contract_id`
  - `attribute_contract_version`
  - `attribute_contract_hash`

Attribute contract hash semantics:

- `attribute_contract_hash` is a stable, content-addressed hash (e.g. `sha256:...`) computed over a canonicalized representation of the loaded contract.
- The hash MUST change if any attribute definition changes (type, values, ownership, etc.).
- If no contract is provided, engines MUST still populate provenance fields using a stable sentinel value (e.g. `"none"`).

This strengthens forensic and compliance value.

### 8.3 Decision Schema Appendix (Future)

A frozen JSON Schema for `AuthorizationDecision` is a strong enterprise artifact for downstream validation and ingestion,
but is intentionally deferred until schema usage stabilizes across early adopters.

---

## 9. Developer Experience Improvements

### 9.1 Batch Evaluation API

Enable batch authorization for UI and orchestration use cases:

```ts
evaluateMany([
  { subject, action, resource },
  ...
])
```

### 9.2 Explain CLI

Provide a developer-first tool:

```bash
ledger explain decision.json
```

Outputs:

- Violated constraints
- Attribute values used
- Originating policy bundle

---

## 10. Explicitly Deferred Features

The following are intentionally excluded from vNext:

- Centralized PDP service
- Policy UI
- Temporal constraints
- Graph relationships
- Full policy simulation UI

These depend on adoption and decision ledger scale.

---

## 11. Success Criteria

This release is successful if:

- A single policy bundle governs multiple services
- Developers remove duplicated authorization logic
- Security answers audit questions without developer intervention
- Identity teams rely on attribute contracts
- Policy changes are reviewed confidently

---

## 12. Recommended Build Order

1. Policy bundle format and loader
2. Bundle metadata propagation
3. Attribute contract schema and validation
4. Engine integration for validation
5. Decision schema extensions
6. Developer tooling (CLI, batch API)
7. Documentation and examples

---

## 13. Internal Positioning Statement

> **“Ledger provides consistent authorization across services, with built-in evidence and shared ownership between developers, security, and data teams.”**

---

## Final Note

This phase preserves the developer-first nature of the system
while making it enterprise-credible, auditable, and collaborative by design.

It is an evolutionary step — not a rewrite.
