# Sandbox Agent

> Let an LLM agent edit your files — through a tool surface it can't escape, in a sandbox draft, with a commit only *you* can make.

A small pattern (TypeScript, zero dependencies) for putting an AI agent to work on
real artifacts **without giving it the keys**. The agent reads, edits a *draft*,
patches data, and previews — but it has no way to publish. Promoting a change to
live is a separate, human-only, lint-gated step.

```
The agent proposes — in a sandbox.   The human commits — through a gate.
```

This is the generalized, anonymized core of a real "brand studio" where a
non-coder describes design wishes in plain language and an agent translates them
into precise edits of the rendering code and design tokens.

> **A note on authorship.** I'm not a software developer — I work in strategic
> communication and AI transformation. This repository is a *concept*: I designed
> the pattern and wrote it up; the code was implemented with AI assistance. The
> contribution is the idea, not the craftsmanship. See [Why this exists](#why-this-exists).
> Developers who'd refine it — pull requests welcome.

---

## The problem

"Let the agent edit the files" is how you lose a weekend to a confidently-broken
production template. Free file access + an eager model = edits you didn't ask for,
in places you didn't expect, published before you looked. But you still want the
leverage: describe a change in words, get it made. The fix isn't a better prompt —
it's a **boundary the agent operates inside**, by construction.

## The idea

```
   plain-language wish
          │
          ▼
   ┌──────────────┐   tools are the ONLY way the agent touches anything
   │  AGENT       │   ──────────────────────────────────────────────────
   │  (LLM)       │   read_artifact · propose_edit · patch_tokens
   └──────┬───────┘   render_preview · discard_draft        (NO commit)
          │
    ┌─────┴───────────────────────┬───────────────────────────┐
    ▼                             ▼                             ▼
 DIRECT layer                 MEDIATED layer               read / preview
 patch_tokens                 propose_edit                 (capped output)
 → live tokens, but           → writes a DRAFT only         grep / line-range,
   every patch snapshotted       (copy-on-write from live)   never the whole file
                                  → lint runs after each edit
                                       │
                                       ▼
                          ┌─────────────────────────────┐
                          │  OPERATOR (human) — only they │
                          │  can call commit():           │
                          │   • refuses if draft fails lint│
                          │   • backs up live first        │
                          │   • then promotes draft → live │
                          └─────────────────────────────┘
```

Two layers, matched to two risk levels:

| Layer | Tool | What changes | Safety |
|---|---|---|---|
| **Direct** | `patch_tokens` | live data (colours, type, brand) | every patch is snapshotted → instant rollback |
| **Mediated** | `propose_edit` | code/structure | edits a **draft only**; live changes need a human commit |

And the gates that make it safe:

- **Structural commit gate** — `commit` is *not in the agent's toolset*. Only the
  operator (`Workspace.commit`) can promote a draft. Not a "please don't" in the
  prompt — the agent literally cannot.
- **Lint gate** — commit refuses a draft that doesn't pass the build check.
- **Exact-match edits** — `propose_edit` rejects ambiguous or missing anchors
  (like a disciplined find-and-replace), so edits land where intended.
- **Backups & snapshots** — every commit backs up the previous live; every token
  patch snapshots the previous tokens. Rollback is always one step away.
- **Capped reads** — `read_artifact` greps or slices with hard limits, so a
  careless read can't blow the context window.

## Quickstart

Requires **Node.js ≥ 22.6** (runs the TypeScript directly — no build step).

```bash
npm install      # dev types only; the library itself has zero dependencies
npm run demo     # watch the agent edit safely and the operator stay in control
npm test         # the gates, proven
```

The demo runs four operator wishes against one artifact:

- **"make the accent warmer"** → direct token patch (live, snapshotted)
- **"append a copyright line"** → draft edit → operator reviews → commits (live backed up)
- **"replace the slogan"** (agent uses a bad token) → lint fails → **commit refused**
- → **"fix it"** → lints clean → committed; and a final **discard** leaves live untouched

## How it works

```ts
import { Workspace } from "./src/workspace.ts";
import { runAgent } from "./src/agent.ts";

const ws = new Workspace(tokens, template);

runAgent(ws, "append a small copyright line");  // agent edits the DRAFT only
// ...operator looks at ws.draft / a preview...
const result = ws.commit();                     // human-only, lint-gated
//   result.ok === false  →  refused, with result.lint.errors
//   result.ok === true   →  live updated, previous live in ws.backups
```

## Wiring a real model

The demo ships a mock planner (`planToolCalls`) so it runs offline. To use a real
model, replace it with an Anthropic **tool-use loop**: send `buildSystemPrompt()` +
`toolDefs()`, and on each `tool_use` block call `dispatch(ws, block)` and feed the
result back — exactly the loop sketched at the bottom of [`src/agent.ts`](src/agent.ts).
The workspace, tools, lint, snapshots and the operator commit gate are identical
either way. `commit` stays out of the loop, on purpose.

## Limitations (honest notes)

- **The lint is a stand-in.** Here it checks placeholder balance and token
  references. In your project, swap it for the real build check (`tsc`, `php -l`,
  a schema validator, a test run) — the commit gate is only as strong as the lint.
- **In-memory workspace.** The demo models live/draft/backups in memory for
  determinism. In production these are real files (the source comments map each to
  a path); the same boundary applies — keep the draft outside the served path.
- **The agent surface is the boundary.** This guards *what the agent can do*, not
  whether a given edit is a good idea. Pair it with human review (that's the point)
  and, for higher stakes, a second reviewer or a policy check before commit.
- **Direct-layer token patches take effect live.** That's deliberate (low-risk,
  reversible via snapshots) — but if your tokens can break rendering, route them
  through the draft+commit gate too.

## Why this exists

I'm not a software developer. For over 20 years I worked in radio and strategic
communication; today I advise on brand and AI transformation —
**Mensch · Marke · Maschine** (people, brands, and machines).

This is the third of three small patterns about keeping the **human** in charge
while the **machine** does the work:

- **[identity-guard](https://github.com/mfeld1979/identity-guard)** — the machine may not change *who you are*.
- **[learning-loop](https://github.com/mfeld1979/learning-loop)** — the machine *learns* from your decisions.
- **sandbox-agent** — the machine *acts*, but only you publish.

I designed the pattern; AI helped me build it. If it's useful, take it, change it,
improve it. More on how I think: [margenfeld.com](https://margenfeld.com).

## License

[MIT](LICENSE) © 2026 Stefan Margenfeld
