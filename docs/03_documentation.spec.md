# Ledger - Documentation Sprint Specification

## 03_documentation.spec.md

**Status:** Planned  
**Applies To:** v0.2 (vNext)  
**Audience:** Platform engineers, application developers, security reviewers  
**Goal:** Make Ledger immediately usable, trustworthy, and adoptable by developers while preserving enterprise-grade correctness.

---

## 1. Purpose of This Document

This specification defines the **documentation scope, structure, and acceptance criteria** for the Ledger documentation sprint.

The goal of this sprint is to ensure that:

- Developers can successfully adopt Ledger without prior context
- The README acts as a clear, compelling front door
- Deep technical and governance concepts are discoverable but not forced
- Documentation accurately reflects implemented behavior (not aspirations)

This sprint focuses on **clarity, sequencing, and trust**, not new features.

---

## 2. Documentation Principles (Non-Negotiable)

All documentation produced in this sprint MUST adhere to the following principles:

1. **Developer-first**
   - Assume a busy, competent engineer
   - Optimize for fast comprehension, not completeness

2. **Correct by construction**
   - Documentation must reflect actual system behavior
   - No speculative or future-facing claims

3. **Layered depth**
   - Shallow entry, deep exit
   - Readers should never be forced into governance or theory on day one

4. **Explicit guarantees**
   - Clearly state what Ledger guarantees
   - Clearly state what Ledger does NOT attempt to solve

5. **Consistency with specs**
   - All docs must align with:
     - 01_mvp.spec.md
     - 02_vnext.spec.md
     - copilot-instructions.md

---

## 3. Required Documentation Artifacts

This sprint produces the following artifacts.

### 3.1 README.md (Primary Deliverable)

**Purpose:** Developer adoption and first-contact understanding

**Audience:** Application and platform engineers

#### README MUST answer (within 3 minutes):

- What problem does Ledger solve?
- How is this different from ad-hoc authorization or RBAC?
- What does usage look like in practice?
- Why should I trust this in production?
- How deep do I need to go on day one?

#### Required README Sections

1. One-paragraph problem statement and hook
2. The authorization problem Ledger solves (developer language)
3. The Ledger mental model (constraint-first, high level)
4. 5-minute quick start (install → deny → reason)
5. What Ledger gives you by default (guarantees)
6. How Ledger fits into a real system
7. Adoption path (Day 1 / Day 7 / Day 30)
8. What Ledger is NOT
9. Pointers to deeper documentation

**Explicitly avoid:**

- Full policy DSL explanations
- Governance workflows
- Security whitepaper tone

---

### 3.2 docs/ARCHITECTURE.md

**Purpose:** Explain how Ledger works without requiring code reading

**Audience:** Senior engineers, platform teams

**Contents:**

- High-level component diagram (textual or ASCII acceptable)
- Embedded engine model
- Policy bundle loading and enforcement
- Attribute contract validation flow
- Decision creation and emission
- Audit sink model

Must emphasize:

- Determinism
- Fail-closed behavior
- No runtime central dependency

---

### 3.3 docs/AUTHORIZATION_MODEL.md

**Purpose:** Explain the constraint-first model clearly and defensibly

**Audience:** Engineers, security reviewers

**Contents:**

- Why deny-only constraints
- How constraints differ from allow rules
- Why evaluation order does not matter
- How denial reasons are produced
- Common authorization patterns (ownership, permission, state)

This document should enable a reader to reason about correctness under pressure.

---

### 3.4 docs/DECISION_RECORDS.md

**Purpose:** Define the AuthorizationDecision as an evidence artifact

**Audience:** Security, audit, platform teams

**Contents:**

- Decision-as-artifact philosophy
- Field-by-field explanation of AuthorizationDecision
- decision_schema_version semantics
- Policy bundle provenance
- Attribute contract provenance
- Snapshot guarantees
- Immutability guarantees

This document should stand alone as an audit explanation.

---

### 3.5 docs/POLICY_AUTHORING.md

**Purpose:** Practical guidance for writing safe, maintainable policies

**Audience:** Developers and platform engineers

**Contents:**

- Writing constraints safely
- Naming conventions
- Common mistakes to avoid
- How to reason about denial
- Using bundles and tiers correctly

Avoid turning this into a DSL reference manual.

---

### 3.6 docs/FAQ.md

**Purpose:** Reduce friction and repeated questions

**Audience:** All

**Required questions:**

- Is Ledger RBAC?
- Does Ledger replace authentication?
- Why deny-only?
- Can I bypass Ledger?
- What happens if auditing fails?
- Can I use this in a monolith?
- Is there a central service?

Answers must be short, honest, and non-marketing.

---

## 4. Documentation Explicitly Out of Scope

This sprint must NOT produce:

- Marketing copy
- Sales decks
- UI mockups
- Policy simulation tutorials
- Central PDP documentation

These belong to later phases.

---

## 5. Tone and Style Guidelines

- Clear, precise language
- No hype or buzzwords
- No anthropomorphizing the system
- Prefer examples over abstraction
- Prefer explanation over assertion

If a claim cannot be demonstrated in code, it should not be stated as fact.

---

## 6. Acceptance Criteria

The documentation sprint is complete when:

- A new developer can follow README.md and successfully run a deny example
- A senior engineer can explain Ledger’s architecture without reading code
- A security reviewer can understand audit guarantees from docs alone
- Documentation matches implemented behavior exactly
- No section contradicts the core invariants

---

## 7. Review Process

All documentation changes must be reviewed by:

1. One platform engineer
2. One security-minded reviewer
3. One developer unfamiliar with Ledger

Feedback should focus on:

- Clarity
- Correctness
- Missing assumptions

---

## 8. Success Signal

This sprint is successful if someone unfamiliar with Ledger says:

> “I understand what this does, how to use it, and why it’s safe — without feeling overwhelmed.”

---

## Final Note

Documentation is not a support artifact for Ledger.

It is part of the **security boundary**.

Treat it with the same rigor as code.
