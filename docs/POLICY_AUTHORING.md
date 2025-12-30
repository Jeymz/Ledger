# Policy Authoring (Practical, Safe Constraints)

This guide focuses on writing safe, maintainable Ledger policies.

It intentionally does not attempt to be a full DSL reference.

## Policy Shape

A policy is a list of constraints.

Each constraint has:

- `id`: stable identifier (string)
- `applies_to.action`: action string
- `applies_to.resource_type`: resource type string
- `when`: expression AST object
- `deny_reason`: stable denial reason string
- optional `description`

Example:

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
```

## Writing Constraints Safely

### Prefer stable, machine-meaningful identifiers

- `id` should be stable over time; treat it like an API.
- `deny_reason` should be stable and suitable for logs/alerts.

A common pattern:

- `id`: `deny_<domain>_<specific_condition>`
- `deny_reason`: `SCREAMING_SNAKE_CASE`

### Keep `when` expressions small and explicit

Ledger expressions are AST objects with a small operator set:

- `==`, `!=`
- `and`, `or`, `not`
- `in` (membership; right operand must be an array)

Values come from either:

- `{ value: ... }` literals
- `{ path: ... }` lookups

Supported path roots:

- `subject` (e.g. `subject.id`, `subject.permissions`, `subject.attributes.department`)
- `resource` (e.g. `resource.id`, `resource.attributes.owner_id`)
- `action` (the action string)

### Avoid “fragile paths”

Ledger fails closed when paths are missing.

That is a feature (it prevents accidental allows), but it means:

- If `subject.permissions` might be missing, define it consistently in your subject snapshot.
- If you reference `resource.attributes.owner_id`, ensure your resource snapshot always contains it (or accept that missing owner_id causes denial).

## Common Mistakes to Avoid

### 1) Accidentally referencing undeclared attributes (with contracts)

If you load bundles with an attribute contract, any reference to:

- `subject.attributes.<name>`
- `resource.attributes.<name>`

must be declared in the contract, or bundle loading fails.

### 2) Using `in` incorrectly

`in` requires the right operand to be an array.

Bad:

```yaml
when:
  op: in
  left: { value: invoice:approve }
  right: { path: subject.attributes.department }
```

This produces an evaluation error and therefore denies.

### 3) Embedding business logic in `action` strings

Actions are matching keys. Keep them stable and namespaced (e.g. `invoice:approve`).

Put logic in constraints, not in action naming conventions.

## Reasoning About Denial

A denial is explained by the decision record:

- `violations[]` tells you which constraints denied access.
- `evaluation.errors[]` tells you what broke (missing paths, unsupported roots/operators, etc.).
- `evaluation.paths` shows values actually read.

When debugging:

1. Confirm the constraint matched (same `action` and `resource.type`).
2. Check for violations.
3. If there are no violations but the result is still deny, check `evaluation.errors`.

## Bundles and Tiers (Practical Notes)

If you use `loadPolicyBundles(...)`:

- Each bundle has a required `tier` (`global`, `domain`, `application`).
- Bundles include metadata and (in the current implementation) a placeholder signature mechanism.
- Ledger prevents constraint id shadowing across bundles by rejecting duplicate ids unless they are identical.

Tier is recorded for provenance and guardrails, but the engine’s evaluation semantics are always “evaluate all matched constraints; any violation or error denies”.
