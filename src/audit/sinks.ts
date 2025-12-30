import fs from "fs";
import path from "path";
import { AuthorizationDecision } from "../model/types";

export interface AuditSink {
  emit(decision: AuthorizationDecision): void | Promise<void>;
}

export function redactDecision(decision: AuthorizationDecision, options?: { redact?: boolean; allowlist?: { subject?: string[]; resource?: string[] } }): AuthorizationDecision {
  const safe: AuthorizationDecision = JSON.parse(JSON.stringify(decision));
  const redact = options?.redact ?? false;
  const allowlist = options?.allowlist;
  if (!redact) return safe;
  try {
    if (safe.subject?.attributes) {
      if (allowlist?.subject) {
        const kept: any = {};
        for (const k of allowlist.subject) if (Object.prototype.hasOwnProperty.call(safe.subject.attributes, k)) kept[k] = (safe.subject.attributes as any)[k];
        safe.subject.attributes = kept;
      } else {
        safe.subject.attributes = { "REDACTED": true } as any;
      }
    }
    if (safe.resource?.attributes) {
      if (allowlist?.resource) {
        const kept: any = {};
        for (const k of allowlist.resource) if (Object.prototype.hasOwnProperty.call(safe.resource.attributes, k)) kept[k] = (safe.resource.attributes as any)[k];
        safe.resource.attributes = kept;
      } else {
        safe.resource.attributes = { "REDACTED": true } as any;
      }
    }
  } catch (_e) {}
  return safe;
}

export class NullSink implements AuditSink {
  emit(_decision: AuthorizationDecision): void {}
}

export class ConsoleSink implements AuditSink {
  constructor(private opts?: { redact?: boolean; allowlist?: { subject?: string[]; resource?: string[] } }) {}
  emit(decision: AuthorizationDecision): void {
    console.log(JSON.stringify(redactDecision(decision, this.opts)));
  }
}

export class FileSink implements AuditSink {
  private resolvedPath: string;
  constructor(private filePath: string, private opts?: { redact?: boolean; allowlist?: { subject?: string[]; resource?: string[] } }) {
    // Resolve and ensure file path is within CWD to reduce risk of accidental writes
    const resolved = path.resolve(process.cwd(), filePath);
    if (!resolved.startsWith(path.resolve(process.cwd()))) throw new Error("FileSink path must be inside the current working directory");
    this.resolvedPath = resolved;
  }
  async emit(decision: AuthorizationDecision): Promise<void> {
    const line = JSON.stringify(redactDecision(decision, this.opts)) + "\n";
    await fs.promises.appendFile(this.resolvedPath, line, { encoding: "utf8" });
  }
}

export type AuditMode = "strict" | "best-effort";
