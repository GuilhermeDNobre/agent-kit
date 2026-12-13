# Changelog

## Unreleased

### Added

- **`agent-kit status`**: the project's state as JSON — installed or not, layout, git branch and
  uncommitted changes, runtime, each role's model and whether it is configured, validation errors,
  runs (open or not), the environment dependencies listed in `.dev/mapa.md`, and `next`:
  `install`, `upgrade`, `fix-config`, `configure-workers`, `resume-run` or `ready`, with a `hint`.
- The OpenBot porter prepares a project through a T3 thread: it runs `agent-kit status` there and,
  with the user's yes, installs agent-kit, runs `/configurar-worker` (relaying its questions) or
  offers to resume an open run.
- **OpenBot porter.** `install --target openbot` writes `.agent-kit/openbot/porteiro/`: `descricao.md`
  (fits OpenBot's 2 000-character description) and `AGENTS.md` (the rules), one porter per project.
  The porter opens the maestro's T3 threads over MCP with `runtimeMode: "full-access"`, follows them
  in 40-second waits, relays questions and plan approvals verbatim and never approves for the user.
  The project folder comes from the directory (`--workspace` when T3 sees another path) and the
  maestro's model from the project's `.agent-kit/config.json`, never from the template.

## 0.5.0 — 2026-12-13

Inspired by the *estrutura-agentes* method: ceremony proportional to the work, specialist roles,
and agents that talk through files.

### Added

- **Levels 0–3.** The coordinator classifies every request and announces it. `wf new --level 1|2|3`
  (level 0 never creates a run). `workflow.json` → `levels` sets, per level, whether tasks get
  per-task gates (`all`, `on-trigger`, `none`), whether the run needs a final audit, and how many
  fix rounds it allows. Trigger tags (`auth`, `security`, `money`, `schema`, `migration`, `data`,
  `public-contract`, `infra`) give a task per-task gates at any level.
- **Final audit.** `wf audit <run>` (diff file + brief + runtime call), `wf started <run> --final`,
  `wf review <run> --final`, `wf ruling <run>`. A rejection adds one `fix-<n>` task with every
  finding; after `fixRounds`, a recorded ruling or a replan. `wf complete` requires an approved or
  ruled audit at levels 2–3.
- **Six roles** in `.claude/agents/`: maestro, explorador, arquiteto, construtor, auditor,
  verificador. Claude subagents by name; for any other provider the CLI inlines the role into the
  brief (`## PAPEL`).
- **Capability tiers.** Profiles carry `tier` (`frontier`, `strong`, `standard`, `fast`) and no
  provider or model by default; `/configurar-worker` suggests models per tier from the runtime's
  live catalogue. `agent-kit roles` prints role → profile → tier → model.
- **`.dev/` project memory**: `README.md` (artifact contract, `## Resumo` ≤ 10 lines), `mapa.md`,
  `glossario.md`, `adr/`, and `trabalho/` ignored by git.
- **`agent-kit install --target t3|orca|global|openbot`**: init for a runtime (Orca also gets
  `orca.yaml`), the specialist roles in `~/.claude/agents`, or paste-ready OpenBot agent
  instructions in `.agent-kit/openbot/`.

### Changed

- **`CLAUDE.md` is neutral.** The coordinator contract moved to `.agent-kit/coordinator.md`, read
  only by the coordinator (the maestro agent and every coordination command read it first).
  Claude workers in the same checkout no longer load coordinator instructions. No `agent` setting
  is written: it would turn those workers into coordinators too.
- `agent-kit runtime set` updates the runtime line of `.agent-kit/coordinator.md` (and of
  `CLAUDE.md` only in 0.4 projects that still import it).
- Default gates: `audit` (two axes: conformity and quality), `uiux` (tag `ui`), `security`
  (tag `security`). The 0.4 pipeline (`qa`, `system`, `acceptance`) is `legacyWorkflow()` and keeps
  working in projects whose `workflow.json` has it.
- Templates ship `.gitignore` files as `gitignore` (npm drops `.gitignore` from packages).

### From the first pilot (cv-adapter)

- **Environment errors are not check failures.** A check that cannot start (exit 127 / 9009,
  "command not found") makes `wf verify` exit **4** with `next: "fix-environment"` and the missing
  tool; nothing is recorded and no fix attempt is spent. Fix the machine and verify again.
  The first program of each check is looked up on PATH before it runs (PATHEXT on Windows), so
  this works with localized shells and with `cmd /c`, which exits 1 for an unknown command.
- **Briefs by file on T3.** Briefs over `runtimes.t3.inlineBriefMax` (12 000 characters) reach
  `delegate_task` as a short pointer (absolute path + sha256); the call prints `briefFile`.
  `runtimes.t3.briefDelivery`: `auto` (default), `file`, `inline`. Task documents are inlined up to
  12 000 characters each and 24 000 in total; larger ones are listed for the agent to read.
- **Medium findings block approvals.** An approval may keep a `medium` finding only with an
  `accepted` justification; otherwise it is recorded as a rejection (`workflow.json` →
  `review.medium`: `justify`, default, or `allow` for the previous behaviour).
- **`.agent-kit/runs/` is ignored by git** (a `.gitignore` inside it); force-add a run to move it
  between machines.
- `.dev/mapa.md` gains *Dependências de ambiente*; the coordinator checks it before the first
  dispatch and the explorer fills it. `/configurar-worker` keeps `perTask` checks free of external
  services and forbids absolute paths in `checks`.
- `public-contract` means consumed from outside the repository; an endpoint only the project's own
  front end calls is internal.
- `/configurar-worker` orders models within a family (Claude Opus > Sonnet > Haiku; Gemini 4
  Carbon > Neon > Hydrogen) and honours a model the user excludes.


## 0.4.0 — 2026-11-25

### Changed

- **Orca is a first-class runtime again.** The Orca adapter now dispatches one supervised
  `orca orchestration worker-start --spec-file <brief> --agent --model --effort` per task, records
  the dispatch id, and lets Orca wake the coordinator with `worker_done` / `question` /
  `escalation`. Status, cancel and resume use `worker-show`, `worker-read` and `worker-stop`. The
  old terminal recipe (`terminal create` + `dispatch` + `terminal send`) and the polling Monitor —
  which Orca forbids, because a script's `check` swallows the coordinator's mail — are gone.
  Attempts recorded with the old `<terminal>|<task>` ref still get the old status/cancel commands.
- **The session decides the runtime.** `init` installs both runtime guides and detects the
  runtime (T3 session → `t3`; Orca terminal → `orca`; any other terminal → `orca`).
  `/configurar-worker` confirms it with `agent-kit runtime detect` and switches with
  `agent-kit runtime set <t3|orca>` (config, `CLAUDE.md` import, Linear route).
- `/configurar-worker` covers both runtimes in one file; on Orca, profiles store the Orca agent id
  as `provider`, the model, and `options.effort`; smoke tests are real `worker-start` workers.
- `runtimes.orca` is now `{ worktree: "current" | "new-child", keepOpen }`; `launchCommand` and
  `readiness` are obsolete (`agent-kit validate` warns).

### Added

- **Linear through Orca** (`tracker.linear.via: "orca"`, default on Orca): no API key; the CLI runs
  `orca linear create/relation/status/comment` itself — real sub-issues, `blocks` relations and
  automatic sync.
- **One Linear project per repository** on every route (`t3`, `orca`, `api`):
  `tracker.linear.project.name` (default: the project name, `init --linear-project` overrides) is
  required, and every issue is created in it. The API route finds the project in the team or
  creates it; the Orca route creates it through the API when a key is available, otherwise asks
  the user to create it once; the T3 route passes `project` on every `create_issue`.
- `agent-kit runtime detect [--t3-tools]` and `agent-kit runtime set <t3|orca>`.

## 0.3.0 — 2026-11-23

### Added

- Runtime-independent core (`src/core`): configuration and plan validation, task/workflow state
  machine with history, DAG scheduler (dependencies, waves, `maxWorkers`, file ownership),
  retry/escalation, coordinator takeover, blocked/unblock, replan, resume, completion criteria.
- `agent-kit wf` — the coordinator's workflow CLI: `new`, `next`, `dispatch`, `started`, `touch`,
  `report`, `verify` (task and `--final`), `gate`, `review`, `lost`, `takeover`, `unblock`,
  `cancel`, `replan`, `status`, `resume`, `complete`, `sync`, `list`.
- Self-contained, hashed briefs for implementers and validators.
- Worker and validator report protocols (`agent-kit-report`, `agent-kit-review`).
- Role pipeline (`.agent-kit/workflow.json`): PM → architect → dev → QA / system / UI/UX / security
  gates → product owner → release on demand. Reviewer independence enforced.
- Model profiles per role (`fast`, `standard`, `advanced`, `validator`, `coordinator`).
- Runtime adapters: **T3 Code** (default; `delegate_task` calls with retry keys) and Orca (legacy
  recipe), plus `registerAdapter` for new runtimes.
- Linear tracker, two ways: **through T3** (`via: "t3"`, default on T3 — no API key; the CLI prints
  `create_issue` / `set_issue_state` / `comment_on_issue` calls, `wf tracker-bind` and
  `wf sync --ack` close the loop; tested live) and **through the API** (`via: "api"` — sub-issues,
  `blocks` relations, automatic sync, import with `wf new --from-linear`). Failures queue instead
  of blocking.
- Autonomy policy (`.agent-kit/autonomy.json`) with protected-action categories, write protection,
  `agent-kit policy check`, and a Claude Code PreToolUse hook enforcing it; SessionStart hook that
  surfaces unfinished runs.
- Commands `/executar-workflow`, `/status-workflow`, `/retomar-workflow`, `/replanejar-workflow`,
  `/executar-release`; autonomous mode in the planning commands; `plan.json` output in
  `/criar-tasks`.
- `init --runtime t3|orca`, `--tracker local|linear`, `--linear-team`; `.agent-kit/` generation with
  checks derived from the detected commands; Node `typecheck` detection.
- `agent-kit validate`, `agent-kit runtimes`.
- Docs: audit, architecture, autonomy, T3 runtime (with the real integration run), Linear,
  migration.

### Changed

- `CLAUDE.md` is runtime-neutral and imports `.agent-kit/runtime/<runtime>.md`; the Orca recipe
  moved there.
- `docs/agents/worker.md` covers implementers and validators and the new report protocol.
- `/executar-review` became the gate command; `/executar-task` and `/executar-bugfix` no longer
  depend on Orca; `/configurar-worker` configures profiles from the runtime's live catalogue.
- The template guard test now forbids model ids everywhere and tool names outside runtime-specific
  files.

## 0.2.0

- First session chooses the worker agent; shared, orchestrator and worker contracts split.
