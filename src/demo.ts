import { Workspace } from "./workspace.ts";
import { runAgent, buildSystemPrompt } from "./agent.ts";
import { initialTokens, initialTemplate } from "./sample.ts";
import type { LogEntry } from "./types.ts";

const line = "─".repeat(70);

function printLog(log: LogEntry[]) {
  for (const e of log) {
    const r = e.result;
    const bits: string[] = [];
    if (r.error) bits.push(`error: ${r.error}`);
    if (r.snapshot) bits.push(`snapshot ${r.snapshot}`);
    if (typeof r.matches === "number") bits.push(`${r.matches} matches`);
    if (r.lint_ok === false) bits.push(`LINT FAIL: ${(r.lint_errors as string[]).join("; ")}`);
    else if (r.lint_ok === true) bits.push("lint ok");
    if (r.note) bits.push(String(r.note));
    console.log(`   → ${e.tool}: ${bits.join("  ·  ") || "ok"}`);
  }
}

function state(ws: Workspace) {
  console.log(
    `   state: draft=${ws.hasDraft() ? "yes" : "no"}  ·  ` +
    `accent=${(ws.tokens.color as Record<string, string>).accent}  ·  ` +
    `backups=${ws.backups.length}  ·  token-snapshots=${ws.tokenSnapshots.length}`,
  );
}

const ws = new Workspace(structuredClone(initialTokens), initialTemplate);

console.log(line);
console.log("THE AGENT CONTRACT (system prompt):\n");
console.log(buildSystemPrompt());

// ── 1. Direct layer: token patch (immediate, snapshotted, no commit needed) ──
console.log(`\n${line}\nOperator: „Mach den Akzent wärmer."  (direct layer)`);
printLog(runAgent(ws, "Mach den Akzent wärmer").log);
state(ws);

// ── 2. Mediated layer: a code edit → draft → operator commits ──
console.log(`\n${line}\nOperator: „Häng unten eine Copyright-Zeile an."  (mediated layer)`);
printLog(runAgent(ws, "Häng unten eine Copyright-Zeile an").log);
state(ws);
console.log("   …operator reviews the preview and commits:");
const c1 = ws.commit();
console.log(`   → operator commit: ${c1.ok ? `applied, live backed up as ${c1.backupId}` : "refused"}`);
state(ws);

// ── 3. A broken edit: lint gate refuses the commit ──
console.log(`\n${line}\nOperator: „Ersetz mal den Slogan."  (agent introduces a bad token ref)`);
printLog(runAgent(ws, "break the slogan").log);
console.log("   …operator tries to commit anyway:");
const c2 = ws.commit();
console.log(`   → operator commit: ${c2.ok ? "applied" : `REFUSED by lint gate — ${c2.lint.errors.join("; ")}`}`);

console.log(`\n${line}\nOperator: „Dann fix das bitte."`);
printLog(runAgent(ws, "fix it").log);
const c3 = ws.commit();
console.log(`   → operator commit: ${c3.ok ? `applied, live backed up as ${c3.backupId}` : "refused"}`);
state(ws);

// ── 4. Discard: agent proposes, operator throws it away; live untouched ──
console.log(`\n${line}\nOperator: „Probier nochmal den Slogan."  → then discards`);
printLog(runAgent(ws, "break the slogan").log);
const liveBefore = ws.liveTemplate;
ws.discardDraft();
console.log(`   → operator discarded the draft. live unchanged: ${ws.liveTemplate === liveBefore}`);
state(ws);

console.log(`\n${line}`);
console.log("The agent never touched the live template. Every code change went");
console.log("draft → lint → human commit; tokens stayed snapshotted; the broken");
console.log("commit was refused. The human stayed in control. ✦");
