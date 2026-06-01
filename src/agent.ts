import { dispatch, toolDefs } from "./tools.ts";
import type { LogEntry, ToolCall } from "./types.ts";
import { Workspace } from "./workspace.ts";

/**
 * The agent contract (system prompt). Note the structural guarantees it leans on:
 * the agent has no commit tool, and every edit goes to the draft. The prompt
 * shapes behaviour; the tool surface enforces the boundary.
 */
export function buildSystemPrompt(): string {
  return [
    "You are a design assistant. The operator describes wishes in plain language;",
    "you translate them into precise changes — and you can NEVER publish them.",
    "",
    "Two layers:",
    "  - direct  : patch_tokens for colours/type/spacing/brand data (takes effect live, snapshotted).",
    "  - mediated: propose_edit for structure/layout — edits a sandbox DRAFT only.",
    "",
    "Rules:",
    "  1. For code edits, read first (grep a specific anchor), then propose_edit with a unique old_string.",
    "  2. After any change, call render_preview so the operator can see it.",
    "  3. You cannot commit. Promoting a draft to live is the operator's decision alone.",
    "  4. If an edit fails lint, fix it in the same turn — keep the draft clean.",
    "",
    `Tools: ${toolDefs().map((t) => t.name).join(", ")}.`,
  ].join("\n");
}

/**
 * A stand-in for the LLM. Given a plain-language instruction it returns the
 * sequence of tool calls a real model would emit. In production you'd run the
 * Anthropic tool-use loop instead (see runAgentWithModel docs below); the
 * Workspace, tools and operator gate are identical either way.
 */
export function planToolCalls(instruction: string): ToolCall[] {
  const s = instruction.toLowerCase();
  if (/accent|akzent|farbe|colou?r|wärmer|warmer/.test(s)) {
    return [
      { name: "patch_tokens", input: { patch: { color: { accent: "#bf6f3a" } } } },
      { name: "render_preview", input: {} },
    ];
  }
  if (/credit|copyright|footer|zeile|append|append/.test(s)) {
    return [
      { name: "read_artifact", input: { target: "template", grep: "brand.name" } },
      { name: "propose_edit", input: { old_string: "", new_string: `  <small style="color:{{color.accent}}">© {{brand.name}}</small>` } },
      { name: "render_preview", input: {} },
    ];
  }
  if (/break|kaputt|slogan/.test(s)) {
    return [
      { name: "propose_edit", input: { old_string: "{{brand.tagline}}", new_string: "{{brand.slogan}}" } },
      { name: "render_preview", input: {} },
    ];
  }
  if (/fix|repariere|korrigier/.test(s)) {
    return [
      { name: "propose_edit", input: { old_string: "{{brand.slogan}}", new_string: "{{brand.tagline}}" } },
      { name: "render_preview", input: {} },
    ];
  }
  if (/discard|verwerfen|undo|rückgängig/.test(s)) {
    return [{ name: "discard_draft", input: {} }];
  }
  return [{ name: "read_artifact", input: { target: "template" } }];
}

/** Run one agent turn: execute the planned tool calls against the workspace. */
export function runAgent(ws: Workspace, instruction: string): { log: LogEntry[] } {
  const log: LogEntry[] = [];
  for (const call of planToolCalls(instruction)) {
    const result = dispatch(ws, call);
    log.push({ tool: call.name, input: call.input, result });
  }
  return { log };
}

/*
 * Wiring a real model (Anthropic tool use), in pseudocode:
 *
 *   let messages = [{ role: "user", content: instruction }];
 *   for (let i = 0; i < MAX_ITERS; i++) {
 *     const res = await anthropic.messages.create({
 *       model, system: buildSystemPrompt(), tools: toolDefs(), messages,
 *     });
 *     messages.push({ role: "assistant", content: res.content });
 *     if (res.stop_reason !== "tool_use") break;          // model is done talking
 *     const results = res.content
 *       .filter(b => b.type === "tool_use")
 *       .map(b => ({ type: "tool_result", tool_use_id: b.id,
 *                    content: JSON.stringify(dispatch(ws, b)) }));
 *     messages.push({ role: "user", content: results });   // feed tool results back
 *   }
 *   // commit stays out of the loop — only the operator calls ws.commit().
 */
