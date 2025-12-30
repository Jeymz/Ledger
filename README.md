# Ledger — Constraint-First, Auditable Authorization (Embedded)

Ledger is an embedded authorization engine that makes every authorization decision **explainable** and **auditable**.

You give it a snapshotted `subject`, `action`, and `resource`. Ledger evaluates **deny-only constraints** and returns a structured `AuthorizationDecision` record (and can emit it to an audit sink).

## The Authorization Problem Ledger Solves

Most systems drift into scattered authorization checks (if-statements, RBAC tables, implicit “allow” logic). That makes it hard to:

- Prove why access was granted/denied later
- Keep enforcement consistent across services
- Fail closed when inputs are missing or broken

Ledger optimizes for **decision-grade evidence** and **fail-closed** behavior in the common “app services own enforcement” model.

## The Ledger Mental Model (Constraint-First)

Ledger has one policy primitive: **constraints**.

- A constraint is **deny-only**: if its `when` expression evaluates to `true`, access is denied.
- There are no “allow rules”.
- Default stance is deny-by-construction: any evaluation error produces denial.

In practice:

1. Match constraints by `action` and `resource.type`
2. Evaluate each constraint independently
3. If any constraint is violated **or** any evaluation error occurs ⇒ `deny`
4. Otherwise ⇒ `allow`

## 5-Minute Quick Start (Install → Deny → Reason)

Prereqs: Node.js 18+.

```bash
npm install
npm run build
```

Run a deny example (missing permission):

```bash
npm run demo:deny
```

Expected output includes:

- `result= deny`
- `violations= [ 'MISSING_PERMISSION' ]`

If you want the full decision JSON:

```bash
node -e "(async ()=>{const {loadPolicyFromFile,AuthzEngine}=require('./dist'); const {constraints,policyVersionHash}=loadPolicyFromFile('policies/starter.yaml'); const engine=new AuthzEngine({constraints,policyVersionHash}); const input={subject:{id:'u_123',type:'user',permissions:['invoice:view'],attributes:{department:'finance'}},action:'invoice:approve',resource:{type:'invoice',id:'inv_456',attributes:{owner_id:'u_999',amount:1200,status:'pending'}},environment:{request_id:'req_quickstart'}}; const out=await engine.authorize(input); require('fs').writeFileSync('decision.json', JSON.stringify(out.decision,null,2)); console.log('wrote decision.json'); })()"
node dist/cli.js explain decision.json
```

## What Ledger Gives You By Default (Guarantees)

Ledger’s core guarantees are implemented in code:

- **Fail-closed**: missing inputs, expression errors, or (in strict mode) audit sink failures lead to `deny`.
- **Decision-as-artifact**: every call produces an `AuthorizationDecision` with violations and evaluation errors.
- **Input snapshots**: `subject`, `resource`, and `environment` are deep-copied into the decision record.
- **Deterministic evaluation semantics**: for a given input snapshot + constraint set, the allow/deny outcome and which constraints are violated do not depend on evaluation order.
- **No runtime central dependency**: the engine evaluates locally; audit emission is pluggable.

Notes on determinism:

- By default, `decision_id` and `timestamp` are generated at runtime (so they vary between runs).
- For tests or reproducible artifacts, supply `generateId` and `now` options.

## How Ledger Fits Into a Real System

Typical integration pattern:

1. Your app/service builds a **subject snapshot** (from your IdP/session claims)
2. Your app/service builds a **resource snapshot** (from your DB/domain model)
3. Your app/service calls `engine.authorize(...)`
4. Your app/service enforces allow/deny and returns a denial reason (and/or decision_id)
5. Ledger emits the decision record to an audit sink (console/file/custom)

Ledger does not require a central PDP at runtime.

## Adoption Path (Day 1 / Day 7 / Day 30)

- **Day 1**: Use `loadPolicyFromFile(...)` + `AuthzEngine.authorize(...)` in one service. Keep policies small, focus on denial reasons.
- **Day 7**: Add an audit sink (`ConsoleSink` / `FileSink`) and treat decisions as evidence; start using `ledger explain` to debug denials.
- **Day 30**: Move from single-file policies to `loadPolicyBundles(...)` + (optional) attribute contracts to prevent undeclared attribute usage across teams.

## What Ledger Is NOT

- Not authentication (it does not prove identity)
- Not role management / RBAC administration
- Not a general rules engine (expressions are a small AST)
- Not a centralized runtime dependency (in this repo, evaluation is embedded)
- Not a policy UI or governance workflow

## Deeper Documentation

- `docs/ARCHITECTURE.md`
- `docs/AUTHORIZATION_MODEL.md`
- `docs/DECISION_RECORDS.md`
- `docs/POLICY_AUTHORING.md`
- `docs/FAQ.md`

## Working Examples

After `npm run build`:

```bash
npm run demo:deny
npm run demo:allow
npm run demo:self
npm run demo:filesink
npm run demo:strict
npm run demo:programmatic
npm run demo:middleware
```

Or run everything:

```bash
npm run demo:all
```
