# Ledger - MVP Project Specification

## Constraint-First, Auditable Authorization Engine

---

## 1. Overview

This document expands the original MVP specification into a build-ready, implementation-oriented blueprint. It is designed for a small engineering team to implement a deterministic, auditable authorization (AuthZ) engine with fail-closed semantics and decision-as-artifact guarantees.

The engine is **embedded-first**, policy-driven, and intentionally constrained to ensure human-reasonable auditability.

---

## 2. Core Principles (Invariants)

1. **Constraint-first authorization** — policies only *remove* access
2. **Decision-as-artifact** — every authorization produces a durable decision record
3. **Auditability by construction** — deterministic evaluation with snapshotted inputs
4. **Human reasoning speed over expressiveness**
5. **Fail-closed behavior** — any error results in denial

---

## 3. Non-Goals (MVP)

The MVP explicitly excludes:
- Authentication
- Identity lifecycle or role management
- Graph relationships
- Temporal or probabilistic logic
- Policy authoring UIs
- Multi-tenant SaaS concerns
- External I/O during evaluation

---

## 4. Core Domain Models

### Subject (Snapshot)

```json
{
  "id": "u_123",
  "type": "user",
  "permissions": ["invoice:approve", "invoice:view"],
  "attributes": {
    "department": "finance",
    "country": "US"
  }
}
```

### Resource (Snapshot)

```json
{
  "type": "invoice",
  "id": "inv_456",
  "attributes": {
    "owner_id": "u_999",
    "amount": 1200,
    "status": "pending"
  }
}
```

### Action

A required, verb-first, namespaced string:

```
invoice:approve
```

---

## 5. Constraint Model (Deny-Only)

Constraints are the *only* policy primitive.

> If a constraint’s `when` expression evaluates to **true**, access is denied.

### Constraint Schema

```yaml
- id: deny_non_finance_invoice_approve
  description: Only finance can approve invoices
  applies_to:
    action: invoice:approve
    resource_type: invoice
  when:
    op: "!="
    left: { path: "subject.attributes.department" }
    right: { value: "finance" }
  deny_reason: SUBJECT_NOT_FINANCE
```

---

## 6. Expression Language (Safe AST)

Expressions are **structured AST objects**, not free-form strings.

### Supported Operations

- Equality / inequality: `==`, `!=`
- Logical: `and`, `or`, `not`
- Set membership: `in`
- Attribute access via explicit paths

### Attribute Roots

Only these roots are allowed:
- `subject`
- `resource`
- `action`

### Example Expression

```json
{
  "op": "and",
  "args": [
    { "op": "==", "left": { "path": "resource.attributes.status" }, "right": { "value": "pending" } },
    { "op": "not", "arg": { "op": "in", "left": { "value": "invoice:approve" }, "right": { "path": "subject.permissions" } } }
  ]
}
```

### Error Semantics

- Missing paths
- Invalid types
- Unsupported operators

All result in **evaluation error ⇒ deny**.

---

## 7. Evaluation Algorithm

1. Validate inputs
2. Match constraints by `action` and `resource_type`
3. Evaluate each constraint independently
4. Collect violated constraints
5. If any violations exist ⇒ **deny**
6. Otherwise ⇒ **allow**
7. Emit immutable decision record

Evaluation is deterministic and side-effect free.

---

## 8. Authorization Decision Record

Every authorization attempt produces a decision artifact.

### Schema (JSON)

```json
{
  "decision_id": "01JXXXXXX",
  "timestamp": "2025-12-30T15:04:05Z",
  "policy_version_hash": "sha256:...",
  "subject": { "...snapshot..." },
  "action": "invoice:approve",
  "resource": { "...snapshot..." },
  "result": "deny",
  "violations": [
    {
      "constraint_id": "deny_non_finance_invoice_approve",
      "deny_reason": "SUBJECT_NOT_FINANCE",
      "description": "Only finance can approve invoices"
    }
  ],
  "environment": {
    "request_id": "req_abc"
  },
  "evaluation": {
    "errors": []
  }
}
```

Decision records are **immutable by convention**.

---

## 9. Policy Management & Versioning

- Policies are authored in JSON or YAML
- Loaded at engine startup
- Canonicalized and hashed

### Policy Version Hash

1. Normalize constraints (sorted keys, sorted by ID)
2. Serialize to canonical JSON
3. Hash with SHA-256
4. Embed hash in every decision

---

## 10. Audit Architecture

The engine emits decisions to a **pluggable audit sink**.

### Sink Interface

```ts
emit(decision: AuthorizationDecision): void | Promise<void>
```

### Built-in Sink Types

- NullSink (default)
- ConsoleSink
- FileSink (append-only JSONL)

### Audit Modes

- **Strict**: audit failure ⇒ deny
- **Best-effort**: audit failure logged only

---

## 11. Core Engine API

```ts
type AuthorizeInput = {
  subject: Subject;
  action: string;
  resource: Resource;
  environment?: Record<string, unknown>;
};

type AuthorizeOutput = {
  result: "allow" | "deny";
  decision: AuthorizationDecision;
};
```

All callers receive the decision record.

---

## 12. Middleware Adapter (Optional)

Adapters translate application context into engine inputs.

Responsibilities:
- Construct subject/resource snapshots
- Call `authorize`
- Enforce allow/deny
- Return `decision_id` on denial

---

## 13. Security Requirements

Mandatory:
- Strict input validation
- Sandboxed expression evaluation
- No dynamic code execution
- No external I/O during evaluation
- Deny-on-error semantics

---

## 14. Testing Strategy

### Required Tests

1. Expression evaluator unit tests
2. Constraint matching tests
3. Engine deny-first behavior tests
4. Golden decision tests (deterministic fixtures)
5. Fail-closed negative tests

Inject deterministic clocks and ID generators for testing.

---

## 15. Recommended Repository Layout

```
authz-engine/
  src/
    model/
    policy/
    expr/
    engine/
    audit/
    middleware/
  policies/
  tests/
  docs/
```

---

## 16. Sample Starter Policy

```yaml
- id: deny_missing_invoice_approve_permission
  description: Must have invoice:approve permission
  applies_to:
    action: invoice:approve
    resource_type: invoice
  when:
    op: not
    arg:
      op: in
      left: { value: invoice:approve }
      right: { path: subject.permissions }
  deny_reason: MISSING_PERMISSION

- id: deny_self_approval
  description: Cannot approve your own invoice
  applies_to:
    action: invoice:approve
    resource_type: invoice
  when:
    op: ==
    left: { path: resource.attributes.owner_id }
    right: { path: subject.id }
  deny_reason: SELF_APPROVAL
```

---

## 17. Success Criteria

The system is successful if engineers can answer:

- Who attempted access?
- What was accessed?
- When did it occur?
- Why was it allowed or denied?
- Which policy version decided it?

…and trust the answer during audits and incident response.

---

**End of Document**

