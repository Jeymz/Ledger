# Ledger Authorization Model (Constraint-First, Deny-Only)

This document explains Ledger’s authorization model in a way that can be reasoned about quickly under pressure.

## The One Rule

Ledger policies are **deny-only constraints**.

> If a constraint’s `when` expression evaluates to `true`, access is denied.

There are no allow rules.

## Why Deny-Only Constraints

Deny-only constraints support a security-oriented default:

- The system does not need to prove that access is allowed.
- Instead, it proves why access is denied (or why nothing blocked it).
- Missing data and evaluation failures fail closed.

In practice this helps prevent accidental “allow by omission” bugs.

## Constraints vs Allow Rules

**Allow rules** typically require you to enumerate all valid ways to get access. That creates problems:

- Unknown or missing attributes can accidentally fall through to “allow”.
- Adding a new resource state or action often requires updating many allow conditions.
- Order and precedence rules become hard to reason about.

**Constraints** invert the framing:

- “This action would be possible unless a constraint blocks it.”
- Constraints compose: each constraint is independently evaluated.

## What “Default Deny” Means in Ledger

Ledger makes denial the default in two ways:

1. The engine initializes the decision with `result="deny"`.
2. It only returns `allow` if:
   - there are **no** violated constraints, and
   - there are **no** evaluation errors.

Evaluation errors include:

- Missing attribute paths referenced by a constraint
- Unsupported expression operators
- Type mismatches inside expressions (e.g. `in` with a non-array right operand)

## Why Evaluation Order Does Not Matter (Semantics)

Ledger’s allow/deny result is based on the set:

- violated constraints
- evaluation errors

If either set is non-empty ⇒ deny.

That means:

- Reordering constraints cannot change an allow into a deny or vice versa, as long as the evaluated set of constraints is the same.
- Each constraint is evaluated independently.

Note: the **presentation order** of `decision.violations` and `decision.evaluation.errors` can reflect iteration order (useful for debugging), but it does not change the decision result.

## How Denial Reasons Are Produced

A denial is explained by two channels in the decision record:

1. `violations[]`: constraints whose `when` evaluated to `true`
   - includes `constraint_id`, `deny_reason`, and optional `description`
2. `evaluation.errors[]`: failures encountered during evaluation
   - includes per-constraint error strings (prefixed with the constraint id)

Many systems treat evaluation errors as “exceptional”. Ledger treats them as first-class causes of denial.

## Common Authorization Patterns

Ledger’s expression language is intentionally small (AST-based). You can still express common patterns:

### 1) Permission gating

Deny if permission missing:

```yaml
when:
  op: not
  arg:
    op: in
    left: { value: invoice:approve }
    right: { path: subject.permissions }
```

### 2) Ownership restrictions

Deny self-approval:

```yaml
when:
  op: ==
  left: { path: resource.attributes.owner_id }
  right: { path: subject.id }
```

### 3) Resource state gating

Deny when status is not pending:

```yaml
when:
  op: !=
  left: { path: resource.attributes.status }
  right: { value: pending }
```

### 4) “Finance only” example

Deny when department is not finance:

```yaml
when:
  op: !=
  left: { path: subject.attributes.department }
  right: { value: finance }
```

## Practical Reasoning Checklist

When debugging a denial, ask:

1. Which constraints matched (`action` + `resource.type`)?
2. Which constraints were violated (`violations[]`)?
3. Were there any evaluation errors (`evaluation.errors[]`)?
4. Which input values were actually read (`evaluation.paths`)?

If anything is missing or malformed, the safe assumption is denial.
