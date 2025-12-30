import { Expression, PathNode, ValueNode } from "./ast";
import { Subject, Resource } from "../model/types";

export type EvalContext = {
  subject: Subject;
  resource: Resource;
  action: string;
};

export type EvalResult = { value?: boolean; errors: string[] };

export type EvalTrace = {
  paths: Record<string, unknown>;
};

function resolvePath(
  path: string,
  ctx: EvalContext,
  trace?: EvalTrace
): { ok: boolean; value?: unknown; error?: string } {
  const parts = path.split(".");
  const root = parts.shift();
  let current: any;
  if (root === "subject") current = ctx.subject;
  else if (root === "resource") current = ctx.resource;
  else if (root === "action") current = ctx.action;
  else return { ok: false, error: `Unsupported root '${root}' in path '${path}'` };
  // Disallow traversal into prototype or special keys
  const forbidden = new Set(["__proto__", "prototype", "constructor"]);
  for (const p of parts) {
    if (typeof p !== "string" || p.length === 0) return { ok: false, error: `Invalid path segment '${p}' in '${path}'` };
    if (forbidden.has(p) || p.startsWith("__")) return { ok: false, error: `Access to path segment '${p}' is forbidden in '${path}'` };
    if (current == null) return { ok: false, error: `Missing path segment '${p}' in '${path}'` };
    if (!Object.prototype.hasOwnProperty.call(current, p)) return { ok: false, error: `Missing own property '${p}' in '${path}'` };
    current = (current as any)[p];
  }
  if (current === undefined) return { ok: false, error: `Missing path '${path}'` };

  if (trace) {
    try {
      // Snapshot value to keep decisions immutable and JSON-safe
      trace.paths[path] = JSON.parse(JSON.stringify(current));
    } catch {
      // If the value cannot be serialized, omit it (still deterministic)
    }
  }
  return { ok: true, value: current };
}

function getOperand(
  node: PathNode | ValueNode,
  ctx: EvalContext,
  trace?: EvalTrace
): { ok: boolean; value?: unknown; error?: string } {
  if ("path" in node) return resolvePath(node.path, ctx, trace);
  return { ok: true, value: (node as ValueNode).value };
}

export function evaluate(expr: Expression, ctx: EvalContext, trace?: EvalTrace): EvalResult {
  const errors: string[] = [];

  function evalInner(e: Expression): { ok: boolean; value?: boolean } {
    switch (e.op) {
      case "==": {
        const l = getOperand(e.left, ctx, trace);
        const r = getOperand(e.right, ctx, trace);
        if (!l.ok) { errors.push(l.error!); return { ok: false }; }
        if (!r.ok) { errors.push(r.error!); return { ok: false }; }
        return { ok: true, value: l.value === r.value };
      }
      case "!=": {
        const l = getOperand(e.left, ctx, trace);
        const r = getOperand(e.right, ctx, trace);
        if (!l.ok) { errors.push(l.error!); return { ok: false }; }
        if (!r.ok) { errors.push(r.error!); return { ok: false }; }
        return { ok: true, value: l.value !== r.value };
      }
      case "and": {
        let allOk = true;
        for (const a of e.args) {
          const res = evalInner(a);
          if (!res.ok) { allOk = false; continue; }
          if (!res.value) return { ok: true, value: false };
        }
        return allOk ? { ok: true, value: true } : { ok: false };
      }
      case "or": {
        let anyOk = false;
        for (const a of e.args) {
          const res = evalInner(a);
          if (!res.ok) continue;
          anyOk = true;
          if (res.value) return { ok: true, value: true };
        }
        return anyOk ? { ok: true, value: false } : { ok: false };
      }
      case "not": {
        const res = evalInner(e.arg);
        if (!res.ok) return { ok: false };
        return { ok: true, value: !res.value };
      }
      case "in": {
        const l = getOperand(e.left, ctx, trace);
        const r = getOperand(e.right, ctx, trace);
        if (!l.ok) { errors.push(l.error!); return { ok: false }; }
        if (!r.ok) { errors.push(r.error!); return { ok: false }; }
        const right = r.value as unknown;
        if (Array.isArray(right)) {
          return { ok: true, value: right.includes(l.value as any) };
        }
        errors.push("'in' right operand must be an array");
        return { ok: false };
      }
      default:
        errors.push(`Unsupported operator '${(e as any).op}'`);
        return { ok: false };
    }
  }

  const res = evalInner(expr);
  if (!res.ok) return { errors };
  return { value: !!res.value, errors };
}
