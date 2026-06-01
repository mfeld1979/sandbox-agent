import { lint } from "./lint.ts";
import type { LintResult, Tokens } from "./types.ts";

interface Snapshot<T> {
  id: string;
  value: T;
}

/**
 * The thing the agent edits — modeled in memory so the demo is deterministic
 * and side-effect-free. In production these are real files:
 *   live template  → e.g. src/render.php (the "live" code)
 *   draft          → e.g. code-drafts/render.php (the sandbox copy)
 *   backups        → code-drafts/backups/render-<ts>.php
 *   tokens         → tokens.json   ·   tokenSnapshots → tokens.versions/<ts>.json
 *
 * Two layers, two risk levels:
 *   - tokens (data): patched live immediately, but every patch is snapshotted → instant rollback.
 *   - template (code): the agent only ever edits a DRAFT. The live template changes
 *     only via commit(), which is operator-only and lint-gated.
 */
export class Workspace {
  tokens: Tokens;
  liveTemplate: string;
  draft: string | null = null;
  backups: Snapshot<string>[] = [];
  tokenSnapshots: Snapshot<Tokens>[] = [];
  private seq = 0;

  constructor(tokens: Tokens, template: string) {
    this.tokens = tokens;
    this.liveTemplate = template;
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${String(this.seq).padStart(3, "0")}`;
  }

  hasDraft(): boolean {
    return this.draft !== null;
  }

  /** Create the draft from the live template on first edit (copy-on-write). */
  ensureDraft(): void {
    if (this.draft === null) this.draft = this.liveTemplate;
  }

  discardDraft(): void {
    this.draft = null;
  }

  /** The template a preview/lint should use: the draft if one exists, else live. */
  effectiveTemplate(): string {
    return this.draft ?? this.liveTemplate;
  }

  /** Direct layer: deep-merge a patch into live tokens, snapshotting first. */
  patchTokens(patch: Tokens): string {
    const snapId = this.nextId("tok");
    this.tokenSnapshots.push({ id: snapId, value: structuredClone(this.tokens) });
    this.tokens = deepMerge(structuredClone(this.tokens), patch);
    return snapId;
  }

  /**
   * Operator-only commit (NOT an agent tool). Promotes the draft to live —
   * but only if it lints, and only after backing up the current live template.
   */
  commit(): { ok: true; backupId: string } | { ok: false; lint: LintResult } {
    const draft = this.draft;
    if (draft === null) {
      return { ok: false, lint: { ok: false, errors: ["no draft to commit"] } };
    }
    const result = lint(this.tokens, draft);
    if (!result.ok) return { ok: false, lint: result };

    const backupId = this.nextId("bak");
    this.backups.push({ id: backupId, value: this.liveTemplate });
    this.liveTemplate = draft;
    this.draft = null;
    return { ok: true, backupId };
  }
}

function deepMerge(base: Tokens, patch: Tokens): Tokens {
  for (const [key, value] of Object.entries(patch)) {
    const existing = base[key];
    if (
      value && typeof value === "object" &&
      existing && typeof existing === "object"
    ) {
      base[key] = deepMerge(existing as Tokens, value as Tokens);
    } else {
      base[key] = value;
    }
  }
  return base;
}
