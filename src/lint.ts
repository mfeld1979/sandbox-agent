import type { LintResult, Tokens } from "./types.ts";

/** Resolve a dotted path like "color.accent" against the tokens tree. */
export function resolveToken(tokens: Tokens, path: string): string | undefined {
  let cur: unknown = tokens;
  for (const key of path.split(".")) {
    if (cur && typeof cur === "object" && key in (cur as object)) {
      cur = (cur as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }
  return typeof cur === "object" ? undefined : String(cur);
}

const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;

/**
 * Lint the editable template against the tokens.
 *
 * This is the "build check" that gates every commit. It is deliberately small
 * but real: it catches the two failure modes a careless edit produces —
 * unbalanced placeholder braces, and references to tokens that don't exist.
 * In a real project this is where you'd run `tsc`, `php -l`, a schema check, etc.
 */
export function lint(tokens: Tokens, template: string): LintResult {
  const errors: string[] = [];

  // Balanced placeholder braces.
  const opens = (template.match(/\{\{/g) ?? []).length;
  const closes = (template.match(/\}\}/g) ?? []).length;
  if (opens !== closes) {
    errors.push(`unbalanced placeholders: ${opens}× "{{" vs ${closes}× "}}"`);
  }

  // Every placeholder must resolve to a token.
  for (const match of template.matchAll(PLACEHOLDER)) {
    const ref = match[1]!.trim();
    if (ref && resolveToken(tokens, ref) === undefined) {
      errors.push(`unknown token referenced: "${ref}"`);
    }
  }

  return { ok: errors.length === 0, errors };
}

/** Render the template by substituting resolved tokens. Unknown refs become «ref». */
export function render(tokens: Tokens, template: string): string {
  return template.replace(PLACEHOLDER, (_m, ref: string) => {
    const value = resolveToken(tokens, ref.trim());
    return value ?? `«${ref.trim()}»`;
  });
}
