# @guilhermednobre/agent-kit

An autonomous, multi-agent development workflow for any repository. **A coordinator (the Maestro)
classifies the work, delegates it to specialist roles on any provider, verifies with evidence and
decides**, on T3 Code or Orca, with tasks tracked locally or in Linear.

```bash
npx @guilhermednobre/agent-kit init
```

Give the coordinator an objective — *"Implement authentication with sign-up, login, password
recovery, tests and docs"* — and `/executar-workflow` takes it from classification to an accepted,
independently verified result, asking you only for decisions it cannot safely infer and for
protected actions (deploys, publishing, pushes, data deletion, credentials).

## Ceremony scales with the work: levels 0–3

| | 0 — Reflexo | 1 — Direto | 2 — Feature | 3 — Arquitetural |
|---|---|---|---|---|
| Example | typo, config value | edge case in an existing flow | new capability in an existing subsystem | new subsystem, migration, 3+ modules |
| Agents | the coordinator | builder | explorer → architect → builders → **one** final audit | explorer → architect → builders with per-task audit → final audit |
| Human gate | — | — | the plan | the spec and the plan |
| Run | none | `wf new --level 1` | `wf new --level 2` | `wf new --level 3` |

Authentication, money, schema/migrations, public contracts and infra always go to level 2 or more;
tasks tagged with those triggers get their own review at any level. Evidence never scales down.

## Six roles, any provider

| Role | File | Tier (default) | Job |
|---|---|---|---|
| Maestro | `.claude/agents/maestro.md` + `.agent-kit/coordinator.md` | `frontier` | classify, dispatch, verify, rule |
| Explorador | `.claude/agents/explorador.md` | `fast` | read-only recon → `.dev/briefings/` |
| Arquiteto | `.claude/agents/arquiteto.md` | `frontier` | spec and plan with Consome/Produz → `tasks/prd-<slug>/` |
| Construtor | `.claude/agents/construtor.md` | `standard` | one task, test first, self-review |
| Auditor | `.claude/agents/auditor.md` | `strong` | two-axis review (conformity + quality); never edits |
| Verificador | `.claude/agents/verificador.md` | `fast` | runs commands, pastes raw output |

In a Claude session the roles are subagents; for agents on any other provider the CLI inlines the
role into the brief. Profiles name **capability tiers**, never models: `/configurar-worker` reads
the runtime's live catalogue and suggests a model and effort per tier (for example a top Claude or
Gemini model for `frontier`, a light one for `fast`). `agent-kit roles` shows the mapping.

Agents talk through files in **`.dev/`** (map, glossary, ADRs, briefings, reviews, evidence,
diary): every artifact opens with a `## Resumo` of at most 10 lines, and the coordinator reads only
that.

## What makes it autonomous (and not just prompts)

The Markdown contracts tell agents *how* to behave. The `agent-kit` CLI is the coordinator's
deterministic tool for *what* to do next, and it persists everything:

| Concern | Implemented by |
|---|---|
| Levels, per-task gates on triggers, one final audit | `agent-kit wf new --level`, `wf audit`, `wf review --final`, `wf ruling` |
| Dependencies, waves, max workers, file ownership | `agent-kit wf next` (DAG scheduler) |
| Self-contained, reproducible briefs with the role inlined | `agent-kit wf dispatch` / `wf gate` / `wf audit` (stored with a hash) |
| The exact runtime call | Runtime adapters: T3 `delegate_task` args, or Orca `worker-start` |
| Independent verification | `agent-kit wf verify` runs the checks itself and records exit codes |
| Gates and reviewer independence | `agent-kit wf review --gate …` refuses the implementer as reviewer |
| Retry, escalation, fix cycles, timeouts | `.agent-kit/autonomy.json` + the workflow engine |
| Resume after interruption, no duplicate workers | `agent-kit wf resume` + idempotent `clientRequestId` |
| Definition of done | `agent-kit wf complete` refuses while a criterion is unmet |
| Protected actions | `.agent-kit/autonomy.json` + a Claude Code PreToolUse hook |
| Tracker | Local run files, or Linear issues kept in sync |

## What `init` writes

| Path | Purpose |
|---|---|
| `AGENTS.md` | Shared contract for every agent: project, stack, commands, engineering rules |
| `CLAUDE.md` | Neutral facts every agent may load; imports `AGENTS.md` (no routing) |
| `.agent-kit/coordinator.md` | Coordinator contract (levels, loop, verification); references the runtime guide |
| `.claude/agents/` | The six roles |
| `.dev/` | Project memory and the artifact contract |
| `docs/agents/worker.md` | Worker contract (implementers and validators) and the report protocol |
| `.agent-kit/config.json` | Runtime, tracker, checks, model profiles, role → profile map |
| `.agent-kit/autonomy.json` | Limits, retry/escalation, permissions, protected actions, completion criteria |
| `.agent-kit/workflow.json` | Role pipeline and validation gates |
| `.agent-kit/runtime/<runtime>.md` | How each step maps onto T3 Code or Orca |
| `.agent-kit/hooks/` | Approval hook and session-context hook (no install needed) |
| `.claude/settings.json` | Wires the hooks into Claude Code |
| `.claude/commands/` | Pipeline commands (below) |
| `.claude/rules/`, `.claude/templates/` | Engineering rules; PRD, TechSpec, tasks, plan, bugs, brief templates |

Existing files are never overwritten without `--force` or an explicit confirmation.

## Commands (in Claude Code)

| Command | Purpose |
|---|---|
| `/configurar-worker` | First session: pick a model per profile from the runtime's real catalogue, smoke-test, save |
| `/executar-workflow <objective>` | Full autonomous run |
| `/status-workflow`, `/retomar-workflow`, `/replanejar-workflow` | Inspect, resume, re-plan |
| `/executar-release` | Deploy — only on your explicit order |
| `/avaliar-ideia`, `/criar-prd`, `/criar-techspec`, `/criar-tasks`, `/analisar-consistencia` | Planning steps (interactive when used alone) |
| `/executar-task`, `/executar-bugfix` | Worker steps |
| `/executar-review`, `/executar-qa` | Gates |
| `/fechar-ciclo` | Lessons and changelog |

## CLI

```bash
npx @guilhermednobre/agent-kit install --target t3|orca|global|openbot [dir] [--workspace <path>]
npx @guilhermednobre/agent-kit init [dir] [--runtime t3|orca] [--tracker local|linear --linear-team KEY --linear-project NAME]
                                         [--mode greenfield|existing] [--name] [--description]
                                         [--force] [-y] [--dry-run]
agent-kit validate [--plan tasks/prd-x/plan.json]
agent-kit policy check -- <command>        # exit 3 = needs human approval
agent-kit policy check --path <file>
agent-kit roles                            # role -> profile -> tier -> model
agent-kit status                           # JSON: installed, models, runs, environment, next step
agent-kit runtimes
agent-kit runtime detect [--t3-tools]       # which runtime hosts this session
agent-kit runtime set <t3|orca>            # switch: config, CLAUDE.md import, Linear route
agent-kit wf help                          # the workflow commands the coordinator uses
```

`install --target openbot` writes an OpenBot **porter** for the project in
`.agent-kit/openbot/porteiro/`: a short description and the full rules. The porter is an OpenBot
agent that opens the maestro's threads in T3 Code over MCP, follows them and relays questions and
plan approvals, so a project can be driven from OpenBot (and its chat channels) without opening T3.

`init` detects the mode: **greenfield** (no manifest: the stack is the user's decision) or
**existing** (manifest found; for Node, commands and checks come from the real `scripts` and
lockfile; anything unknown stays `TBD`).

## Setup

1. **Node 20+**.
2. **Claude Code** for the coordinator, on a `frontier` model. On Orca or a terminal, start it with
   `claude --agent maestro`; on T3, any thread works — coordination commands read
   `.agent-kit/coordinator.md` first.
3. A runtime — **the session you coordinate from decides which one**:
   - **Orca**: run Claude Code in an Orca terminal. Workers are supervised `worker-start` agents
     (Antigravity, Codex, Claude, …) and Orca wakes the coordinator when they finish. Any terminal
     outside T3 also defaults to Orca.
   - **T3 Code**: run the coordinator in T3 with the providers you want enabled.
     `/configurar-worker` reads `orchestrator_capabilities`, so only models your account has are
     offered.

   Both guides are installed; `/configurar-worker` detects the session and switches with
   `agent-kit runtime set`. Quotas are real: tune `maxWorkers` and use the `fast` profile for
   cheap work.
4. Optional **Linear**: `init --tracker linear`. Each repository gets **its own Linear project**
   (`tracker.linear.project`, default: the project name), isolated from other projects' tasks. On
   T3, Linear goes through T3's issue tools; on Orca, through Orca's Linear connection
   (`--linear-team KEY`) — neither needs an API key. The API mode (`LINEAR_API_KEY`) also creates
   the project when missing and can import runs. See [docs/linear.md](docs/linear.md).
5. Run `npx @guilhermednobre/agent-kit init`, open Claude Code in that session, run
   `/configurar-worker`, then `/executar-workflow <objective>`.

## Documentation

- [docs/architecture.md](docs/architecture.md) — layers, state machine, adapters, how to add a runtime
- [docs/autonomy.md](docs/autonomy.md) — every setting in `autonomy.json`, approvals, escalation
- [docs/runtime-t3.md](docs/runtime-t3.md) — T3 Code, Antigravity, model selection, the real integration test
- [docs/linear.md](docs/linear.md) — Linear as the shared task base for T3 and Orca
- [docs/migration.md](docs/migration.md) — upgrading a project from 0.2 (Orca-only)
- [docs/audit.md](docs/audit.md) — the audit of 0.2.0 that motivated this design

## Language

Contracts (`AGENTS.md`, `CLAUDE.md`, `docs/agents/`, runtime guides) are in English. Commands, rules,
templates and briefs are in Portuguese.

## Development

```bash
npm test
```

Zero runtime dependencies. Tests use the built-in `node:test` runner; runtimes and Linear are
exercised through mocks, and [docs/runtime-t3.md](docs/runtime-t3.md) describes the manual
integration test against a real T3 session.

## License

MIT
