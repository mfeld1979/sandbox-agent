import { lint, render } from "./lint.ts";
import type { ToolCall, ToolResult } from "./types.ts";
import { Workspace } from "./workspace.ts";

const MAX_CHARS = 2000;
const MAX_GREP_HITS = 40;
const MAX_SLICE_LINES = 150;
const MAX_FULL_LINES = 400;

const cap = (s: string) =>
  s.length <= MAX_CHARS ? s : s.slice(0, MAX_CHARS) + "\n… (truncated — use grep or a line range)";

/**
 * read_artifact — inspect the live or draft template (or the tokens), with hard
 * output caps so a careless read can't blow the context window.
 */
function readArtifact(ws: Workspace, input: Record<string, unknown>): ToolResult {
  if (input.target === "tokens") {
    return { ok: true, tokens: ws.tokens };
  }
  const useDraft = Boolean(input.use_draft) && ws.hasDraft();
  const source = useDraft ? ws.effectiveTemplate() : ws.liveTemplate;
  const lines = source.split("\n");

  if (input.grep) {
    let re: RegExp;
    try {
      re = new RegExp(String(input.grep), "u");
    } catch {
      return { error: `invalid grep pattern: ${String(input.grep)}` };
    }
    const hits = lines
      .map((ln, i) => ({ ln, i }))
      .filter((x) => re.test(x.ln))
      .map((x) => `${String(x.i + 1).padStart(4)}  ${x.ln}`);
    const shown = hits.slice(0, MAX_GREP_HITS);
    return {
      ok: true,
      source: useDraft ? "draft" : "live",
      matches: hits.length,
      content: cap(shown.join("\n")),
      note: hits.length > MAX_GREP_HITS ? `only first ${MAX_GREP_HITS} of ${hits.length} shown — narrow the pattern` : hits.length === 0 ? "no matches" : "",
    };
  }

  if (input.from_line !== undefined || input.to_line !== undefined) {
    const from = Math.max(1, Number(input.from_line ?? 1));
    let to = Math.min(lines.length, Number(input.to_line ?? from + 50));
    if (to - from > MAX_SLICE_LINES) to = from + MAX_SLICE_LINES;
    const numbered = lines.slice(from - 1, to).map((ln, i) => `${String(from + i).padStart(4)}  ${ln}`);
    return { ok: true, source: useDraft ? "draft" : "live", from_line: from, to_line: to, content: cap(numbered.join("\n")) };
  }

  if (lines.length > MAX_FULL_LINES) {
    return { error: `template has ${lines.length} lines — too big to read whole; use grep or from_line/to_line` };
  }
  return { ok: true, source: useDraft ? "draft" : "live", total_lines: lines.length, content: cap(source) };
}

/**
 * propose_edit — exact-match string replacement on the DRAFT (created from live
 * on first edit). Refuses ambiguous edits, refuses missing anchors. Lints right
 * after, so the agent learns immediately whether it broke something.
 */
function proposeEdit(ws: Workspace, input: Record<string, unknown>): ToolResult {
  const oldStr = String(input.old_string ?? "");
  const newStr = String(input.new_string ?? "");
  if (oldStr === "" && newStr === "") return { error: "old_string and new_string are both empty" };

  ws.ensureDraft();
  const src = ws.draft!;
  let next: string;

  if (oldStr === "") {
    next = src.replace(/\s*$/, "") + "\n" + newStr + "\n"; // append mode
  } else {
    const count = src.split(oldStr).length - 1;
    if (count === 0) return { error: "old_string not found in draft — read it first to copy the exact text" };
    if (count > 1 && !input.replace_all) {
      return { error: `old_string occurs ${count}× — add context to make it unique, or set replace_all:true` };
    }
    next = input.replace_all ? src.split(oldStr).join(newStr) : src.replace(oldStr, newStr);
  }
  ws.draft = next;

  const result = lint(ws.tokens, next);
  return {
    ok: result.ok,
    applied_to: "draft",
    lint_ok: result.ok,
    lint_errors: result.errors,
    note: result.ok
      ? "draft updated and lints clean — call render_preview to see it"
      : "draft updated but has lint errors — fix them; the operator cannot commit until it lints clean",
  };
}

/** patch_tokens — direct layer: deep-merge into live tokens, snapshotted for rollback. */
function patchTokens(ws: Workspace, input: Record<string, unknown>): ToolResult {
  const patch = input.patch;
  if (!patch || typeof patch !== "object") return { error: "patch must be an object" };
  const snapId = ws.patchTokens(patch as Record<string, never>);
  const result = lint(ws.tokens, ws.effectiveTemplate());
  return {
    ok: true,
    snapshot: snapId,
    lint_ok: result.ok,
    lint_errors: result.errors,
    note: `tokens patched (snapshot ${snapId})` + (result.ok ? "" : " — note: a template now references a missing token"),
  };
}

/** render_preview — render the effective template; signals the host to refresh. */
function renderPreview(ws: Workspace): ToolResult {
  return { ok: true, signal: "preview_refresh", has_draft: ws.hasDraft(), preview: render(ws.tokens, ws.effectiveTemplate()) };
}

/** discard_draft — throw the sandbox draft away; the live template is untouched. */
function discardDraft(ws: Workspace): ToolResult {
  const had = ws.hasDraft();
  ws.discardDraft();
  return { ok: true, note: had ? "draft discarded; live unchanged" : "no draft to discard" };
}

/**
 * The agent's ENTIRE surface. Note what's absent: there is no `commit`. The
 * agent can read, edit the draft, patch tokens, preview, and discard — but it
 * can never promote a draft to live. Only the human operator can (Workspace.commit).
 * The control is structural, not a please-don't in the prompt.
 */
export function toolDefs() {
  return [
    { name: "read_artifact", description: "Read the live or draft template (target:'template') or the tokens (target:'tokens'). Use grep or from_line/to_line; output is capped." },
    { name: "propose_edit", description: "Exact-match edit on the draft (created from live on first use). old_string must be unique; empty old_string appends. Lints automatically." },
    { name: "patch_tokens", description: "Deep-merge a patch into live tokens (direct layer; snapshotted). e.g. {color:{accent:'#bf6f3a'}}." },
    { name: "render_preview", description: "Render the effective template (draft if present, else live) so the operator can see the result." },
    { name: "discard_draft", description: "Discard the sandbox draft; live stays unchanged." },
  ];
}

const AGENT_TOOLS = new Set(["read_artifact", "propose_edit", "patch_tokens", "render_preview", "discard_draft"]);

export function dispatch(ws: Workspace, call: ToolCall): ToolResult {
  if (!AGENT_TOOLS.has(call.name)) {
    return { error: `tool not available to the agent: "${call.name}" (commit is operator-only)` };
  }
  switch (call.name) {
    case "read_artifact": return readArtifact(ws, call.input);
    case "propose_edit": return proposeEdit(ws, call.input);
    case "patch_tokens": return patchTokens(ws, call.input);
    case "render_preview": return renderPreview(ws);
    case "discard_draft": return discardDraft(ws);
    default: return { error: `unknown tool: ${call.name}` };
  }
}
