/** Shared types for the sandbox agent. */

/** Nested JSON design tokens (colors, type, spacing, brand data). */
export type Tokens = { [key: string]: string | number | boolean | Tokens };

/** A lint outcome for the editable artifact. */
export interface LintResult {
  ok: boolean;
  errors: string[];
}

/** One tool call as an LLM would emit it (name + arguments). */
export interface ToolCall {
  name: string;
  input: Record<string, unknown>;
}

/** The result a tool hands back. `error` set => the call failed. */
export interface ToolResult {
  ok?: boolean;
  error?: string;
  [key: string]: unknown;
}

/** An entry in the run log: what the agent did and what came back. */
export interface LogEntry {
  tool: string;
  input: Record<string, unknown>;
  result: ToolResult;
}
