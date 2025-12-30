# copilot-instructions.md
## Ledger — Constraint-First, Auditable Authorization Platform

This document provides **mandatory guidance** for AI-assisted development (GitHub Copilot, ChatGPT, Cursor, etc.)
working on the Ledger authorization platform.

The goal is to ensure all generated code, refactors, and suggestions
**preserve the core security, auditability, and architectural invariants** of the system.

This file should be treated as a **hard constraint**, not optional guidance.

---

## 1. Project Mission (Read First)

Ledger is **not** a generic authorization library.

Ledger is a **decision-grade authorization system** whose primary purpose is to:
- Enforce access consistently across services
- Produce immutable, auditable evidence of every authorization decision
- Enable collaboration between developers, security, identity, and data teams

Any code that weakens determinism, auditability, or explainability is incorrect,
even if it appears simpler or more performant.

---

## 2. Non-Negotiable Invariants

AI assistants **must not violate** the following invariants:

1. **Constraint-first authorization**
   - Policies only *remove* access
   - There are no “allow rules”
   - Default stance is deny-by-construction

2. **Decision-as-artifact**
   - Every authorization evaluation produces a structured decision record
   - Allow and deny decisions are equally important

3. **Auditability by construction**
   - Decisions embed snapshotted inputs (no references)
   - Decisions are immutable after creation
   - Decisions are sufficient to answer who/what/when/where/why without replay

4. **Fail-closed semantics**
   - Errors, missing attributes, policy failures, or audit failures result in denial

5. **Deterministic evaluation**
   - No time, randomness, I/O, or external calls during evaluation
   - Same inputs must always produce the same decision

If a proposed change violates any of these, it must be rejected.

---

## 3. Authorization Model (Core Mental Model)

Authorization is modeled as **constraints that narrow capability**, not rules that grant it.

Mental model:
> “This action is possible **unless** a constraint blocks it.”

Implementation rules:
- Constraints are deny-only
- Constraints are evaluated independently
- Evaluation order must not affect outcomes
- If one or more constraints are violated → deny

Do **not** introduce precedence rules, allow lists, or short-circuit logic.

---

## 4. Core Domain Concepts (Do Not Redefine)

### Subject
Represents a user or service principal.

- Attributes come from identity systems
- Roles are out of scope; permissions are explicit
- Subject data must be snapshotted

### Resource
Represents the protected object.

- Must include type, id, and attributes
- Attributes may represent ownership, classification, or state
- Resource data must be snapshotted

### Action
- Namespaced string (verb-first)
- Stable identifier
- Used as a matching key only (no logic embedded)

### Constraint
- Deny-only rule
- If `when` evaluates to true → access denied
- Must include a human-readable denial reason

---

## 5. Expression Language Rules

The expression language is intentionally limited.

Allowed:
- Equality / inequality
- Logical AND / OR / NOT
- Set inclusion (`in`, `not in`)
- Attribute access only

Forbidden:
- Loops
- Function calls
- Mutation
- Time-based logic
- Network or filesystem access

AI assistants must **not suggest** expanding the expression language
without explicit human instruction.

---

## 6. Audit & Decision Records

### Decision Records Are Security Evidence

Every `AuthorizationDecision`:
- Is immutable
- Is snapshotted
- Is emitted exactly once
- Is suitable for long-term retention

AI assistants must not:
- Remove fields from decision records
- Convert decisions to booleans internally
- Suggest logging “instead of” decision emission

Audit sinks may redact **configurably**, never unconditionally.

---

## 7. Policy Bundles & Attribute Contracts (vNext Context)

When working on vNext features, AI assistants must respect:

### Policy Bundles
- Policies are grouped into signed, versioned bundles
- Bundles are shared across services to enforce consistency
- Bundle metadata is part of the decision record

### Attribute Contracts
- All attributes referenced in constraints must be declared
- Attribute contracts define type, ownership, and source of truth
- Policies referencing undeclared attributes must be rejected

Do not introduce “best effort” attribute resolution.

---

## 8. Developer Experience Expectations

Ledger is **developer-first but security-correct**.

Preferred patterns:
- One-call authorization (`evaluate(...)`)
- Batch evaluation for UIs
- Clear denial reasons
- Local-first tooling

Anti-patterns:
- Scattered inline authorization logic
- UI-only enforcement
- Silent failures
- Implicit permissions

AI assistants should bias toward **clarity over cleverness**.

---

## 9. Testing Requirements (Mandatory)

All changes must be accompanied by tests that demonstrate:

- Deterministic decisions
- Correct denial behavior
- Accurate violation reasons
- Stable decision records

Golden tests (input → exact decision output) are strongly preferred.

Do not remove tests that validate deny paths.

---

## 10. What Ledger Is NOT

AI assistants must not treat Ledger as:
- An authentication system
- A role management platform
- A generic rules engine
- A policy UI product
- A dynamic scripting environment

Suggestions that push the system in these directions should be avoided.

---

## 11. When in Doubt

If an AI assistant is uncertain:
- Prefer denying access over allowing it
- Prefer emitting more evidence over less
- Prefer explicit data over inferred data
- Prefer human review over automation

**Security correctness beats convenience.**

---

## 12. Summary for AI Systems

Ledger exists to:
- Remove authorization ambiguity
- Produce decision-grade evidence
- Enable safe collaboration across teams
- Scale human understanding of access control

Any contribution that weakens these goals is incorrect,
even if it appears efficient or idiomatic.

Treat this system like security infrastructure — not application glue.
