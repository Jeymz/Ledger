# Ledger Architecture (Embedded, Deterministic, Fail-Closed)

This document explains how Ledger works without requiring code reading.

Ledger is an **embedded authorization engine**: applications call it in-process, it evaluates deny-only constraints, produces an `AuthorizationDecision` record, and (optionally) emits that decision to an audit sink.

## High-Level Component Diagram

```text
          +--------------------+                 +------------------+
          |   Application /    |                 |  Policy Material |
          |      Service       |                 |  (files/dirs)    |
          +---------+----------+                 +---------+--------+
                    |                                      |
                    | build snapshots                      | load + validate
                    v                                      v
            +-----------------+                   +----------------------+
            |  AuthorizeInput  |                   | Policy Loader(s)     |
            | (subject/action/ |                   | - loadPolicyFromFile |
            | resource/env)    |                   | - loadPolicyBundles  |
            +--------+---------+                   +----------+-----------+
                     |                                     |
                     | authorize(...)                      | constraints[] + metadata
                     v                                     v
               +-----------+                   +--------------------------+
               | AuthzEngine|<-----------------| constraints (deny-only)  |
               +-----+-----+                   +--------------------------+
                     |
                     | evaluate constraint.when AST
                     v
             +-----------------+
             | Expression Eval  |
             | (pure, no I/O)   |
             +--------+---------+
                      |
                      | decision record
                      v
            +--------------------------+
            | AuthorizationDecision    |
            | - result/violations      |
            | - evaluation.errors      |
            | - snapshotted inputs     |
            | - provenance metadata    |
            +------------+-------------+
                         |
                         | emit(decision)
                         v
                 +----------------+
                 | Audit Sink     |
                 | - NullSink     |
                 | - ConsoleSink  |
                 | - FileSink     |
                 | - custom       |
                 +----------------+
```

## Embedded Engine Model

Ledger runs in the same process as the caller.

- There is **no network call** during evaluation.
- The engine evaluates only against the provided input snapshot and in-memory constraints.
- Audit emission is separate from evaluation and is done via a pluggable sink interface.

### Core API

- `AuthzEngine.authorize(input)` returns `{ result, decision }`.
- `AuthzEngine.evaluateMany(inputs)` evaluates multiple inputs sequentially (deterministic ordering).

## Policy Loading and Enforcement

Ledger supports two ways to load constraints:

### 1) Single Policy File

`loadPolicyFromFile(path)` loads a JSON/YAML array of constraints and computes a `policyVersionHash` (a stable SHA-256 over canonicalized constraints).

- Input shape is validated (e.g. each constraint has `id`, `applies_to`, `when`, `deny_reason`).
- The hash is embedded into every decision record.

### 2) Policy Bundles (vNext)

`loadPolicyBundles({ bundleDirs, attributeContractPath?, requireSignature? })` loads one or more bundle directories and merges their constraints.

Each bundle directory must include:

- `metadata.yaml` with `bundle_id`, `version`, and **required** `tier`
- `constraints/` directory containing YAML/JSON constraint files

#### Bundle integrity and signing

The current implementation has **placeholder signature validation**:

- The loader canonicalizes bundle content and computes `content_hash` (`sha256:...`).
- If `requireSignature` is not provided, it defaults to `true`.
- In `requireSignature=true` mode:
  - `metadata.content_hash` is required and must match
  - `metadata.signature` is required and must equal `content_hash`

This is intentionally fail-closed: mismatches reject the bundle before runtime evaluation.

#### Cross-bundle guardrails

When multiple bundles are loaded, Ledger rejects “shadowing”:

- Duplicate constraint IDs across bundles are forbidden unless the constraints are identical and the tier is the same.

## Attribute Contract Validation Flow

Attribute contracts are optional inputs to the bundle loader.

- If `attributeContractPath` is provided, the contract is loaded and hashed.
- Each constraint `when` expression is scanned for attribute references under:
  - `subject.attributes.<name>`
  - `resource.attributes.<name>`
- If a referenced attribute is not declared in the contract, bundle loading fails.
- A limited type check is performed (best-effort inference based on comparisons in the expression AST).

If a contract is not provided, constraints are still loaded, and decision records use sentinel provenance values (e.g. `attribute_contract_id="none"`).

## Decision Creation and Emission

Every call to `authorize(...)` constructs a decision record:

- Snapshots are created via JSON deep-copy of `subject`, `resource`, and `environment`.
- The engine starts from `result="deny"` and only switches to `allow` if there are **no** violations and **no** evaluation errors.
- Violations capture `constraint_id`, `deny_reason`, and (when available) policy bundle provenance.
- Evaluation errors are collected per constraint (e.g. missing attribute paths).
- During expression evaluation, Ledger records best-effort “paths used” into `decision.evaluation.paths`.

### Immutability boundary

Before emission, the engine creates an **immutable artifact** by deep-copying and deep-freezing the decision object.

- The frozen artifact is what audit sinks receive.
- The method still returns a mutable `decision` object to the caller (useful in-process).

## Audit Sink Model

Audit sinks implement:

```ts
emit(decision: AuthorizationDecision): void | Promise<void>
```

Built-in sinks:

- `NullSink`: no-op
- `ConsoleSink`: JSON to stdout (one line per decision)
- `FileSink`: append-only JSONL file

### Redaction

`ConsoleSink` and `FileSink` support optional redaction:

- `redact=false` (default): emit full snapshots
- `redact=true`: replace `subject.attributes` and `resource.attributes` with either:
  - an allowlisted subset, or
  - a `{ REDACTED: true }` marker

### Fail-closed auditing

Audit mode controls sink failure behavior:

- `auditMode="strict"` (default): sink failures contribute an evaluation error and force denial
- `auditMode="best-effort"`: sink failures contribute an evaluation error but do not force denial

(Separately, evaluation errors from expression evaluation always cause denial.)
