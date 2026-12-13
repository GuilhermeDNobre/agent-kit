@AGENTS.md

# CLAUDE.md

Facts that hold for **every** agent in this repository — the coordinator, its subagents and the
workers. No routing lives here: roles are in `.claude/agents/`, and only the coordinator reads
`.agent-kit/coordinator.md`. If you received a brief, you are a worker: follow
`docs/agents/worker.md` and the brief.

## Project memory (`.dev/`)

- `.dev/mapa.md` — repository map: commands, territories, conventions, pitfalls. Read it before exploring.
- `.dev/glossario.md` — domain terms. Use these names in code and documents.
- `.dev/adr/` — decisions already made. Do not reopen one without a new fact.
- Artifacts go to `.dev/` in the format of `.dev/README.md`: a `## Resumo` of at most 10 lines
  first, then the body. No pasted code (cite `file:line`), no praise.

## Rules for any task

- Never claim something passes, works or is fixed without the output of the command that proves it
  in the same message.
- Grep before reading; read only what the task needs.
- Library, framework or CLI questions: read the installed version's documentation (Context7 or the
  package's docs) before relying on memory.
- Stay inside the files your task owns. Out-of-scope problems go in your report, not in the diff.
