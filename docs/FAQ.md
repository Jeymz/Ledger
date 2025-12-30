# FAQ

## Is Ledger RBAC?

No.

Ledger does not manage roles or permissions. It evaluates deny-only constraints over the subject/resource snapshots you provide.

You can model “has permission X” as a constraint (e.g. membership in `subject.permissions`), but Ledger does not prescribe how you assign or store permissions.

## Does Ledger replace authentication?

No.

Ledger assumes you already authenticated the caller and can produce a subject snapshot (id/type/attributes).

## Why deny-only?

Deny-only constraints make the safe default easy:

- missing data ⇒ evaluation error ⇒ deny
- expression failures ⇒ deny

This reduces the risk of accidental “allow by omission” bugs.

## Can I bypass Ledger?

Ledger runs in your process. Any code can be bypassed if you choose not to call it.

The intended pattern is to centralize authorization checks behind a small, reviewed interface (middleware/guard) so application code does not “forget” to enforce.

## What happens if auditing fails?

It depends on `auditMode`:

- `strict` (default): audit sink failure forces denial and records an error in the decision.
- `best-effort`: audit sink failure records an error, but does not force denial.

Separately, expression evaluation errors always cause denial.

## Can I use this in a monolith?

Yes.

Ledger is embedded and does not require a network dependency to evaluate decisions. A monolith can call the engine directly.

## Is there a central service?

No runtime central service is required.

Policies can be loaded from files or bundles at startup, and evaluation happens locally in-process.
