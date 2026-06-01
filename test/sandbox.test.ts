import { test } from "node:test";
import assert from "node:assert/strict";

import { Workspace } from "../src/workspace.ts";
import { dispatch } from "../src/tools.ts";
import { runAgent } from "../src/agent.ts";
import { initialTokens, initialTemplate } from "../src/sample.ts";

const newWs = () => new Workspace(structuredClone(initialTokens), initialTemplate);
const accent = (ws: Workspace) => (ws.tokens.color as Record<string, string>).accent;

test("propose_edit writes to the draft, never to live", () => {
  const ws = newWs();
  dispatch(ws, { name: "propose_edit", input: { old_string: "{{brand.name}}", new_string: "{{brand.name}} ✦" } });
  assert.ok(ws.hasDraft());
  assert.ok(ws.draft!.includes("✦"));
  assert.ok(!ws.liveTemplate.includes("✦"));
});

test("ambiguous old_string is rejected", () => {
  const r = dispatch(newWs(), { name: "propose_edit", input: { old_string: "{{", new_string: "{{" } });
  assert.match(String(r.error), /occurs/);
});

test("missing old_string is rejected", () => {
  const r = dispatch(newWs(), { name: "propose_edit", input: { old_string: "NOPE", new_string: "x" } });
  assert.match(String(r.error), /not found/);
});

test("empty old_string appends and lints clean", () => {
  const ws = newWs();
  const r = dispatch(ws, { name: "propose_edit", input: { old_string: "", new_string: "<!-- footer -->" } });
  assert.equal(r.lint_ok, true);
  assert.ok(ws.draft!.includes("<!-- footer -->"));
});

test("lint catches a reference to a non-existent token", () => {
  const r = dispatch(newWs(), { name: "propose_edit", input: { old_string: "{{brand.tagline}}", new_string: "{{brand.slogan}}" } });
  assert.equal(r.lint_ok, false);
});

test("operator commit is REFUSED when the draft fails lint; live untouched", () => {
  const ws = newWs();
  dispatch(ws, { name: "propose_edit", input: { old_string: "{{brand.tagline}}", new_string: "{{brand.slogan}}" } });
  const c = ws.commit();
  assert.equal(c.ok, false);
  assert.ok(ws.liveTemplate.includes("{{brand.tagline}}"));
});

test("operator commit applies a clean draft, backs up live, clears the draft", () => {
  const ws = newWs();
  dispatch(ws, { name: "propose_edit", input: { old_string: "", new_string: "<!-- ok -->" } });
  const c = ws.commit();
  assert.equal(c.ok, true);
  assert.equal(ws.draft, null);
  assert.equal(ws.backups.length, 1);
  assert.ok(ws.liveTemplate.includes("<!-- ok -->"));
});

test("discard throws the draft away; live stays unchanged", () => {
  const ws = newWs();
  const before = ws.liveTemplate;
  dispatch(ws, { name: "propose_edit", input: { old_string: "", new_string: "y" } });
  dispatch(ws, { name: "discard_draft", input: {} });
  assert.equal(ws.hasDraft(), false);
  assert.equal(ws.liveTemplate, before);
});

test("patch_tokens deep-merges and snapshots", () => {
  const ws = newWs();
  const r = dispatch(ws, { name: "patch_tokens", input: { patch: { color: { accent: "#bf6f3a" } } } });
  assert.equal(r.ok, true);
  assert.equal(accent(ws), "#bf6f3a");
  assert.equal((ws.tokens.color as Record<string, string>).bg, "#0a0a0a"); // siblings preserved
  assert.equal(ws.tokenSnapshots.length, 1);
});

test("the agent has no commit tool — commit is operator-only", () => {
  const r = dispatch(newWs(), { name: "commit", input: {} });
  assert.match(String(r.error), /operator-only/);
});

test("runAgent: a colour wish patches tokens live (direct layer)", () => {
  const ws = newWs();
  runAgent(ws, "Mach den Akzent wärmer");
  assert.equal(accent(ws), "#bf6f3a");
  assert.equal(ws.hasDraft(), false); // token patches don't create a draft
});
