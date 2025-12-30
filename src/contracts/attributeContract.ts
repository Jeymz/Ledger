import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import stringify from "fast-json-stable-stringify";
import crypto from "crypto";
import { Expression, PathNode, ValueNode } from "../expr/ast";

export type AttributeType = "string" | "number" | "boolean" | "enum";

export type AttributeDef = {
  type: AttributeType;
  owner?: string;
  source?: string;
  values?: string[]; // required for enum
};

export type AttributeContract = {
  contract_id: string;
  version: string;
  subject_attributes: Record<string, AttributeDef>;
  resource_attributes: Record<string, AttributeDef>;
};

export function hashAttributeContract(contract: AttributeContract): string {
  const canon = stringify({
    contract_id: contract.contract_id,
    version: contract.version,
    subject_attributes: contract.subject_attributes,
    resource_attributes: contract.resource_attributes,
  });
  const h = crypto.createHash("sha256").update(canon).digest("hex");
  return `sha256:${h}`;
}

export function loadAttributeContractFromFile(contractPath: string): AttributeContract {
  const ext = path.extname(contractPath).toLowerCase();
  const raw = fs.readFileSync(contractPath, "utf8");
  const doc: any =
    ext === ".yaml" || ext === ".yml"
      ? (yaml.load(raw, { schema: yaml.JSON_SCHEMA }) as any)
      : ext === ".json"
        ? JSON.parse(raw)
        : (() => {
            throw new Error("Unsupported attribute contract file extension");
          })();

  if (!doc || typeof doc !== "object") throw new Error("Attribute contract must be an object");
  if (typeof doc.contract_id !== "string" || doc.contract_id.trim() === "") throw new Error("Attribute contract missing contract_id");
  if (typeof doc.version !== "string" || doc.version.trim() === "") throw new Error("Attribute contract missing version");

  const subjectAttributes = doc.subject_attributes ?? {};
  const resourceAttributes = doc.resource_attributes ?? {};

  if (!subjectAttributes || typeof subjectAttributes !== "object" || Array.isArray(subjectAttributes)) {
    throw new Error("subject_attributes must be an object");
  }
  if (!resourceAttributes || typeof resourceAttributes !== "object" || Array.isArray(resourceAttributes)) {
    throw new Error("resource_attributes must be an object");
  }

  function normalizeAttrs(attrs: Record<string, any>, kind: string): Record<string, AttributeDef> {
    const out: Record<string, AttributeDef> = {};
    for (const [k, v] of Object.entries(attrs)) {
      if (typeof k !== "string" || k.trim() === "") throw new Error(`${kind} attribute key must be non-empty`);
      if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`${kind}.${k} must be an object`);
      const t = v.type;
      if (t !== "string" && t !== "number" && t !== "boolean" && t !== "enum") {
        throw new Error(`${kind}.${k} has unsupported type '${String(t)}'`);
      }
      if (t === "enum") {
        if (!Array.isArray(v.values) || v.values.some((x: any) => typeof x !== "string")) {
          throw new Error(`${kind}.${k} enum must define string values[]`);
        }
      }
      out[k] = {
        type: t,
        owner: typeof v.owner === "string" ? v.owner : undefined,
        source: typeof v.source === "string" ? v.source : undefined,
        values: t === "enum" ? (v.values as string[]) : undefined,
      };
    }
    return out;
  }

  return {
    contract_id: doc.contract_id,
    version: doc.version,
    subject_attributes: normalizeAttrs(subjectAttributes, "subject_attributes"),
    resource_attributes: normalizeAttrs(resourceAttributes, "resource_attributes"),
  };
}

export type ContractValidationError = {
  constraint_id: string;
  message: string;
};

function collectPathNodes(expr: Expression): PathNode[] {
  const paths: PathNode[] = [];

  function visitOperand(op: PathNode | ValueNode) {
    if ((op as any).path && typeof (op as any).path === "string") paths.push(op as PathNode);
  }

  function visit(e: Expression) {
    switch (e.op) {
      case "==":
      case "!=":
      case "in":
        visitOperand(e.left as any);
        visitOperand(e.right as any);
        return;
      case "and":
      case "or":
        for (const a of e.args) visit(a);
        return;
      case "not":
        visit(e.arg);
        return;
      default:
        return;
    }
  }

  visit(expr);
  return paths;
}

type InferredType = "string" | "number" | "boolean" | "unknown";

function inferPrimitiveType(v: unknown): InferredType {
  if (typeof v === "string") return "string";
  if (typeof v === "number") return "number";
  if (typeof v === "boolean") return "boolean";
  return "unknown";
}

function inferExpectedTypeFromExpr(expr: Expression, path: string): InferredType {
  // Best-effort type inference: look for comparisons where one side is a literal.
  function inferFromBinary(left: PathNode | ValueNode, right: PathNode | ValueNode): InferredType {
    if ((left as any).path === path && "value" in right) return inferPrimitiveType((right as any).value);
    if ((right as any).path === path && "value" in left) return inferPrimitiveType((left as any).value);
    return "unknown";
  }

  switch (expr.op) {
    case "==":
    case "!=":
      return inferFromBinary(expr.left as any, expr.right as any);
    case "in": {
      // If path is on the left and right is an array literal, infer element type.
      if ((expr.left as any).path === path && "value" in (expr.right as any)) {
        const v = (expr.right as any).value;
        if (Array.isArray(v) && v.length > 0) {
          const t = inferPrimitiveType(v[0]);
          if (v.every((x) => inferPrimitiveType(x) === t)) return t;
        }
      }
      return "unknown";
    }
    case "and":
    case "or": {
      for (const a of expr.args) {
        const t = inferExpectedTypeFromExpr(a, path);
        if (t !== "unknown") return t;
      }
      return "unknown";
    }
    case "not":
      return inferExpectedTypeFromExpr(expr.arg, path);
    default:
      return "unknown";
  }
}

function isCompatible(contractType: AttributeType, inferred: InferredType): boolean {
  if (inferred === "unknown") return true;
  if (contractType === inferred) return true;
  if (contractType === "enum" && inferred === "string") return true;
  return false;
}

export function validateConstraintAgainstContract(opts: {
  constraint_id: string;
  when: Expression;
  contract: AttributeContract;
}): ContractValidationError[] {
  const { constraint_id, when, contract } = opts;
  const errors: ContractValidationError[] = [];

  const pathNodes = collectPathNodes(when);

  for (const p of pathNodes) {
    const pathStr = p.path;

    const subjectPrefix = "subject.attributes.";
    const resourcePrefix = "resource.attributes.";

    let def: AttributeDef | undefined;
    let kind: "subject" | "resource" | undefined;
    let attrName: string | undefined;

    if (pathStr.startsWith(subjectPrefix)) {
      kind = "subject";
      attrName = pathStr.slice(subjectPrefix.length);
      def = contract.subject_attributes[attrName];
    } else if (pathStr.startsWith(resourcePrefix)) {
      kind = "resource";
      attrName = pathStr.slice(resourcePrefix.length);
      def = contract.resource_attributes[attrName];
    } else {
      // Only enforce contracts for attributes.* fields.
      continue;
    }

    if (!attrName || attrName.trim() === "") {
      errors.push({ constraint_id, message: `Invalid attribute reference '${pathStr}'` });
      continue;
    }

    if (!def) {
      errors.push({ constraint_id, message: `Undeclared ${kind} attribute '${attrName}' referenced by '${pathStr}'` });
      continue;
    }

    const inferred = inferExpectedTypeFromExpr(when, pathStr);
    if (!isCompatible(def.type, inferred)) {
      errors.push({
        constraint_id,
        message: `Type mismatch for ${kind} attribute '${attrName}': contract=${def.type}, inferred=${inferred}`,
      });
    }
  }

  return errors;
}
