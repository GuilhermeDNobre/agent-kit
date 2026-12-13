import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { runWorkflowCommand } from "../src/cli/wf.js";
import { runPolicy, runValidate } from "../src/cli/tools.js";
import { buildConfig } from "../src/generate.js";
import { defaultAutonomy, defaultWorkflow, legacyWorkflow } from "../src/core/config.js";

const WORKER_MODEL = "model-standard";

async function project({ checks = [{ name: "ok", command: "node -e \"process.exit(0)\"", required: true }], tracker = "local", via = null, workflow = legacyWorkflow() } = {}) {
  const root = await mkdtemp(join(tmpdir(), "agent-kit-wf-"));
  const config = buildConfig({ detected: { stack: "Node.js", manifest: "package.json", commands: {} }, answers: { name: "demo", description: "d" }, choices: { runtime: "t3", tracker, linearTeam: tracker === "linear" ? "ENG" : null } });
  config.checks = checks;
  if (via) config.tracker.linear.via = via;
  for (const name of ["fast", "standard", "advanced"]) Object.assign(config.profiles[name], { provider: "antigravity", model: WORKER_MODEL });
  config.profiles.validator = { provider: "claudeAgent", model: "model-validator", options: {} };
  await mkdir(join(root, ".agent-kit"), { recursive: true });
  await writeFile(join(root, ".agent-kit", "config.json"), JSON.stringify(config));
  await writeFile(join(root, ".agent-kit", "autonomy.json"), JSON.stringify(defaultAutonomy()));
  await writeFile(join(root, ".agent-kit", "workflow.json"), JSON.stringify(workflow));
  await mkdir(join(root, "tasks", "prd-x", "itemized-tasks"), { recursive: true });
  await writeFile(join(root, "tasks", "prd-x", "itemized-tasks", "1_task.md"), "# Tarefa 1.0\nDetalhe X");
  await writeFile(
    join(root, "tasks", "prd-x", "plan.json"),
    JSON.stringify({
      feature: "x",
      tasks: [
        { id: "1.0", title: "Core", files: ["src/core/**"], acceptance: ["works"], doc: "tasks/prd-x/itemized-tasks/1_task.md", validation: ["node -e \"process.exit(0)\""] },
        { id: "2.0", title: "Fail", files: ["src/fail/**"], acceptance: ["works"], validation: ["node -e \"process.exit(1)\""] },
      ],
    })
  );
  return root;
}

async function wf(root, ...args) {
  const output = [];
  const code = await runWorkflowCommand(args, { root, out: (text) => output.push(text), env: {} });
  return { code, json: JSON.parse(output.join("\n")) };
}

async function report(root, run, task, outcome = "succeeded") {
  const file = join(root, `${task}.md`);
  await writeFile(file, "Done.\n\n```agent-kit-report\n" + JSON.stringify({ outcome, summary: "did it", filesChanged: [`src/${task}/x.js`] }) + "\n```\n");
  return wf(root, "report", run, task, "--file", file);
}

test("a run goes from plan to completion through the CLI, with briefs, checks and gates on disk", async () => {
  const root = await project();
  const created = await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json", "--objective", "demo");
  assert.deepEqual(created.json.next.dispatch, ["1.0", "2.0"]);

  const dispatched = await wf(root, "dispatch", "r1", "1.0");
  assert.equal(dispatched.json.call.tool, "delegate_task");
  assert.equal(dispatched.json.call.args.target.model, WORKER_MODEL);
  assert.match(dispatched.json.call.args.task, /Detalhe X/);
  assert.ok(existsSync(join(root, dispatched.json.briefPath)));

  await wf(root, "started", "r1", "1.0", "--ref", "t3-task-1");
  assert.equal((await report(root, "r1", "1.0")).json.next, "verify");
  const verified = await wf(root, "verify", "r1", "1.0");
  assert.equal(verified.code, 0);
  assert.equal(verified.json.state, "review");

  const gate = await wf(root, "gate", "r1", "1.0", "qa");
  assert.equal(gate.json.call.args.role, "test");
  assert.equal(gate.json.reviewer, "claudeAgent:model-validator");
  assert.match(gate.json.call.args.task, /Não altere nenhum arquivo/);
  await wf(root, "started", "r1", "1.0", "--gate", "qa", "--ref", "t3-gate-1");
  const reviewFile = join(root, "qa.md");
  await writeFile(reviewFile, "```agent-kit-review\n" + JSON.stringify({ verdict: "approved", findings: [] }) + "\n```");
  await wf(root, "review", "r1", "1.0", "--gate", "qa", "--reviewer", gate.json.reviewer, "--file", reviewFile);
  await wf(root, "review", "r1", "1.0", "--gate", "system", "--reviewer", gate.json.reviewer, "--verdict", "approved");
  const accepted = await wf(root, "review", "r1", "1.0", "--gate", "acceptance", "--reviewer", gate.json.reviewer, "--verdict", "approved");
  assert.equal(accepted.json.state, "completed");

  await wf(root, "cancel", "r1", "2.0", "--reason", "out of scope");
  const notYet = await wf(root, "complete", "r1");
  assert.equal(notYet.code, 3);
  assert.match(notYet.json.missing.join(), /final checks have not run/);
  const final = await wf(root, "verify", "r1", "--final");
  assert.equal(final.json.passed, true);
  const done = await wf(root, "complete", "r1");
  assert.equal(done.code, 0);
  assert.equal(done.json.state, "completed");

  const run = JSON.parse(await readFile(join(root, ".agent-kit", "runs", "r1", "run.json"), "utf8"));
  assert.ok(run.history.length > 10);
  assert.ok(existsSync(join(root, ".agent-kit", "runs", "r1", "checks", "final.json")));
  assert.ok(existsSync(join(root, ".agent-kit", "runs", "r1", "reviews", "1.0.1.qa.md")));
});

test("failing checks are observed independently and trigger a fix attempt with an escalated profile", async () => {
  const root = await project();
  await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json");
  await wf(root, "dispatch", "r1", "2.0");
  await report(root, "r1", "2.0");
  const verified = await wf(root, "verify", "r1", "2.0");
  assert.equal(verified.code, 3);
  assert.equal(verified.json.next, "redispatch");
  assert.equal(verified.json.results[0].exitCode, 1);
  const again = await wf(root, "dispatch", "r1", "2.0");
  assert.equal(again.json.attempt, 2);
  assert.equal(again.json.profile, "advanced");
  assert.match(again.json.call.args.task, /## CORREÇÃO/);
});

test("an unconfirmed dispatch is re-issued with the same retry key instead of a new attempt", async () => {
  const root = await project();
  await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json");
  const first = await wf(root, "dispatch", "r1", "1.0");
  const second = await wf(root, "dispatch", "r1", "1.0");
  assert.equal(second.json.redispatch, true);
  assert.equal(second.json.call.args.clientRequestId, first.json.call.args.clientRequestId);
  const resume = await wf(root, "resume", "r1");
  assert.equal(resume.json.redispatchSameKey[0].id, "1.0");
  await wf(root, "started", "r1", "1.0", "--ref", "t3-1");
  const reconciled = await wf(root, "resume", "r1");
  assert.deepEqual(reconciled.json.reconcile[0].call.args, { taskId: "t3-1" });
});

test("dispatch refuses an unconfigured profile and wf new refuses a duplicate run", async () => {
  const root = await project();
  const configPath = join(root, ".agent-kit", "config.json");
  const config = JSON.parse(await readFile(configPath, "utf8"));
  config.profiles.standard.model = null;
  await writeFile(configPath, JSON.stringify(config));
  await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json");
  await assert.rejects(wf(root, "dispatch", "r1", "1.0"), /has no model/);
  await assert.rejects(wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json"), /already exists/);
});

test("takeover lets the coordinator implement a failed task, still subject to the gates", async () => {
  const root = await project();
  const autonomyPath = join(root, ".agent-kit", "autonomy.json");
  await writeFile(autonomyPath, JSON.stringify({ ...defaultAutonomy(), maxAttemptsPerTask: 1 }));
  await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json");
  await wf(root, "dispatch", "r1", "1.0");
  const failed = await report(root, "r1", "1.0", "failed");
  assert.equal(failed.json.next, "coordinator-takeover");
  const takeover = await wf(root, "takeover", "r1", "1.0");
  assert.equal(takeover.json.call.kind, "coordinator");
  const status = await wf(root, "status", "r1");
  assert.equal(status.json.tasks[0].profile, "coordinator");
});

test("Linear through T3 prints the issue tool calls, binds keys and acknowledges events", async () => {
  const root = await project({ tracker: "linear", via: "t3" });
  const created = await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json", "--objective", "demo");
  assert.deepEqual(created.json.published.operations.map((op) => op.bind), ["_parent"]);
  await wf(root, "tracker-bind", "r1", "_parent", "--key", "ANY-10");
  const children = (await wf(root, "sync", "r1")).json;
  assert.match(children.note, /Create and bind the issues first/);
  assert.deepEqual(children.operations.map((op) => op.bind), ["1.0", "2.0"]);
  assert.ok(children.operations.every((op) => op.tool === "create_issue"));
  assert.match(children.operations[0].args.title, /^\[r1\] 1\.0 Core/);
  assert.match(children.operations[0].args.body, /^Parte de ANY-10\.\n\nTarefa/);
  assert.match(children.operations[0].args.body, /```agent-kit-task/);
  await wf(root, "tracker-bind", "r1", "1.0", "--key", "ANY-11");
  await wf(root, "tracker-bind", "r1", "2.0", "--key", "ANY-12");

  const dispatched = await wf(root, "dispatch", "r1", "1.0");
  assert.equal(dispatched.json.tracker.via, "t3");
  assert.ok(dispatched.json.tracker.unsyncedEvents > 0);
  const sync = await wf(root, "sync", "r1");
  assert.deepEqual(sync.json.operations[0], { tool: "set_issue_state", args: { key: "ANY-11", state: "In Progress" } });
  assert.equal(sync.json.operations[1].tool, "comment_on_issue");
  assert.match(sync.json.operations[1].args.body, /ready → running/);
  const acked = await wf(root, "sync", "r1", "--ack", sync.json.ack.join(","));
  assert.equal(acked.json.unsyncedEvents, 0);
  assert.deepEqual((await wf(root, "sync", "r1")).json.operations, []);

  await wf(root, "cancel", "r1", "1.0", "--reason", "stop");
  await wf(root, "cancel", "r1", "2.0", "--reason", "stop");
  await wf(root, "verify", "r1", "--final");
  await wf(root, "complete", "r1");
  const closing = (await wf(root, "sync", "r1")).json.operations;
  assert.ok(closing.some((op) => op.tool === "set_issue_state" && op.args.key === "ANY-10" && op.args.state === "Done"));
  assert.ok(closing.some((op) => op.tool === "set_issue_state" && op.args.key === "ANY-11" && op.args.state === "Canceled"));
});

test("a Linear outage never loses state: events stay queued", async () => {
  const root = await project({ tracker: "linear", via: "api" });
  const created = await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json");
  assert.match(created.json.published.error, /API key is missing/);
  assert.match(created.json.tracker.error, /API key is missing/);
  const status = await wf(root, "status", "r1");
  assert.ok(status.json.unsyncedEvents > 0);
});

test("validate and policy report through exit codes", async () => {
  const root = await project();
  const out = [];
  assert.equal(await runValidate(["--plan", "tasks/prd-x/plan.json"], { root, out: (text) => out.push(text) }), 0);
  assert.deepEqual(JSON.parse(out[0]).waves, [["1.0", "2.0"]]);
  await writeFile(join(root, "bad.json"), JSON.stringify({ tasks: [{ id: "a", title: "a", files: ["x"], acceptance: ["y"], dependsOn: ["a"] }] }));
  assert.equal(await runValidate(["--plan", "bad.json"], { root, out: () => {} }), 1);
  assert.equal(await runPolicy(["check", "--", "npm", "test"], { root, out: () => {} }), 0);
  assert.equal(await runPolicy(["check", "--", "npm", "publish"], { root, out: () => {} }), 3);
  assert.equal(await runPolicy(["check", "--path", ".env"], { root, out: () => {} }), 3);
});

test("level 2: tasks without trigger tags skip per-task gates; one final audit over the diff closes the run", async () => {
  const root = await project({ workflow: defaultWorkflow() });
  const created = await wf(root, "new", "r2", "--plan", "tasks/prd-x/plan.json", "--level", "2", "--objective", "demo");
  assert.equal(created.json.level, 2);
  await wf(root, "dispatch", "r2", "1.0");
  await wf(root, "started", "r2", "1.0", "--ref", "t3-task-1");
  await report(root, "r2", "1.0");
  const verified = await wf(root, "verify", "r2", "1.0");
  assert.equal(verified.json.state, "completed");
  assert.equal(verified.json.next, "continue");
  await wf(root, "cancel", "r2", "2.0", "--reason", "out of scope");

  let next = await wf(root, "next", "r2");
  assert.equal(next.json.finalAudit.state, "ready");
  assert.match(next.json.completion.missing.join(), /final audit not approved/);

  const audit = await wf(root, "audit", "r2");
  assert.equal(audit.json.call.tool, "delegate_task");
  assert.equal(audit.json.call.args.role, "review");
  assert.match(audit.json.call.args.task, /Auditoria final/);
  assert.equal(audit.json.reviewer, "claudeAgent:model-validator");
  await wf(root, "started", "r2", "--final", "--ref", "t3-audit-1");

  await assert.rejects(() => wf(root, "review", "r2", "--final", "--reviewer", "antigravity:model-standard", "--verdict", "approved"), /independent/);
  const rejected = await wf(root, "review", "r2", "--final", "--reviewer", audit.json.reviewer, "--verdict", "rejected", "--finding", "src/core/x.js:3 falta validar entrada");
  assert.equal(rejected.json.next, "dispatch");
  assert.equal(rejected.json.task, "fix-1");
  const fix = await wf(root, "dispatch", "r2", "fix-1");
  assert.match(fix.json.call.args.task, /falta validar entrada/);
  await wf(root, "started", "r2", "fix-1", "--ref", "t3-fix-1");
  await report(root, "r2", "fix-1");
  assert.equal((await wf(root, "verify", "r2", "fix-1")).json.state, "completed");

  await wf(root, "audit", "r2");
  const again = await wf(root, "review", "r2", "--final", "--reviewer", audit.json.reviewer, "--verdict", "rejected", "--finding", "ainda falta");
  assert.equal(again.json.next, "ruling");
  await wf(root, "ruling", "r2", "--text", "achado restante é cosmético; aceito");
  await wf(root, "verify", "r2", "--final");
  const done = await wf(root, "complete", "r2");
  assert.equal(done.code, 0);
  assert.equal(done.json.state, "completed");
});

test("level 2: a task with a trigger tag still gets per-task gates", async () => {
  const root = await project({ workflow: defaultWorkflow() });
  const plan = { tasks: [{ id: "1.0", title: "Login", tags: ["auth"], files: ["src/auth/**"], acceptance: ["works"], validation: ["node -e \"process.exit(0)\""] }] };
  await writeFile(join(root, "plan-auth.json"), JSON.stringify(plan));
  await wf(root, "new", "r3", "--plan", "plan-auth.json", "--level", "2");
  await wf(root, "dispatch", "r3", "1.0");
  await wf(root, "started", "r3", "1.0", "--ref", "x");
  await report(root, "r3", "1.0");
  const verified = await wf(root, "verify", "r3", "1.0");
  assert.equal(verified.json.state, "review");
  const next = await wf(root, "next", "r3");
  assert.deepEqual(next.json.awaitingReview[0].ready, ["audit"]);
});

test("level 0 never creates a run", async () => {
  const root = await project({ workflow: defaultWorkflow() });
  await assert.rejects(() => wf(root, "new", "r0", "--plan", "tasks/prd-x/plan.json", "--level", "0"), /Nível 0 não cria run/);
});

test("briefs inline the role file, so any provider works under the same role", async () => {
  const root = await project({ workflow: defaultWorkflow() });
  await mkdir(join(root, ".claude", "agents"), { recursive: true });
  await writeFile(join(root, ".claude", "agents", "construtor.md"), "---\nname: construtor\ntools: Read\n---\n\nVocê é o **Construtor**. Teste primeiro.\n");
  await wf(root, "new", "r4", "--plan", "tasks/prd-x/plan.json", "--level", "2");
  const dispatched = await wf(root, "dispatch", "r4", "1.0");
  assert.match(dispatched.json.call.args.task, /## PAPEL — construtor/);
  assert.match(dispatched.json.call.args.task, /Teste primeiro/);
  assert.doesNotMatch(dispatched.json.call.args.task, /tools: Read/);
});

test("the final audit diff includes the full content of files the workers created", async () => {
  const root = await project({ workflow: defaultWorkflow() });
  const git = (...args) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  git("init", "-q");
  git("-c", "user.email=t@t", "-c", "user.name=t", "add", "-A");
  git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
  await wf(root, "new", "r5", "--plan", "tasks/prd-x/plan.json", "--level", "2");
  await wf(root, "dispatch", "r5", "1.0");
  await wf(root, "started", "r5", "1.0", "--ref", "x");
  await mkdir(join(root, "src", "core"), { recursive: true });
  await writeFile(join(root, "src", "core", "novo.js"), "export const marcador = 42;\n");
  await report(root, "r5", "1.0");
  await wf(root, "verify", "r5", "1.0");
  await wf(root, "cancel", "r5", "2.0", "--reason", "x");
  const audit = await wf(root, "audit", "r5");
  const diff = await readFile(join(root, audit.json.diffPath), "utf8");
  assert.match(diff, /marcador = 42/);
  assert.doesNotMatch(diff, /\.agent-kit\/runs\//);
});

test("a check that cannot start is an environment error: exit 4, nothing recorded, no attempt spent", async () => {
  const root = await project({ checks: [{ name: "test", command: "agent-kit-no-such-tool-xyz --run", required: true, perTask: true }] });
  const plan = JSON.parse(await readFile(join(root, "tasks", "prd-x", "plan.json"), "utf8"));
  plan.tasks[0].validation = [];
  await writeFile(join(root, "tasks", "prd-x", "plan.json"), JSON.stringify(plan));
  await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json");
  await wf(root, "dispatch", "r1", "1.0");
  await report(root, "r1", "1.0");
  const verified = await wf(root, "verify", "r1", "1.0");
  assert.equal(verified.code, 4);
  assert.equal(verified.json.environment, true);
  assert.equal(verified.json.next, "fix-environment");
  assert.match(verified.json.hint, /Dependências de ambiente/);
  assert.deepEqual(verified.json.missing, ["agent-kit-no-such-tool-xyz"]);
  const status = await wf(root, "status", "r1");
  const task = status.json.tasks?.find?.((entry) => entry.id === "1.0") || status.json.tasks?.["1.0"];
  assert.equal(task.state, "testing");
  const final = await wf(root, "verify", "r1", "--final");
  assert.equal(final.code, 4);
  assert.equal(final.json.final, true);
});

test("an approval that carries an unjustified medium finding is recorded as a rejection", async () => {
  const root = await project();
  await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json");
  await wf(root, "dispatch", "r1", "1.0");
  await report(root, "r1", "1.0");
  await wf(root, "verify", "r1", "1.0");
  const next = await wf(root, "next", "r1");
  const gate = next.json.awaitingReview[0].ready[0];
  await wf(root, "gate", "r1", "1.0", gate);
  const file = join(root, "review.md");
  await writeFile(file, "```agent-kit-review\n" + JSON.stringify({ verdict: "approved", findings: [{ severity: "medium", title: "Safari", detail: "copy after await" }] }) + "\n```\n");
  const reviewed = await wf(root, "review", "r1", "1.0", "--gate", gate, "--reviewer", "claudeAgent:model-validator", "--file", file);
  assert.equal(reviewed.json.verdict, "rejected");
  assert.match(reviewed.json.downgraded, /medium/);
});

test("a long brief goes to T3 by file: the call carries a pointer with the absolute path and hash", async () => {
  const root = await project();
  await writeFile(join(root, "tasks", "prd-x", "itemized-tasks", "1_task.md"), "# Tarefa 1.0\n" + "detalhe ".repeat(1400));
  await wf(root, "new", "r1", "--plan", "tasks/prd-x/plan.json");
  const dispatched = await wf(root, "dispatch", "r1", "1.0");
  const brief = await readFile(join(root, dispatched.json.briefPath), "utf8");
  assert.ok(brief.length > 12000);
  assert.equal(dispatched.json.call.briefFile, join(root, dispatched.json.briefPath));
  assert.match(dispatched.json.call.args.task, /Leia o arquivo inteiro/);
  assert.ok(dispatched.json.call.args.task.includes(join(root, dispatched.json.briefPath)));
  assert.ok(dispatched.json.call.args.task.length < 1000);
});

test("a missing program is found by a PATH lookup, so localized shells and cmd.exe exit codes do not matter", async () => {
  const { missingProgram } = await import("../src/core/verify.js");
  const root = await mkdtemp(join(tmpdir(), "agent-kit-path-"));
  await mkdir(join(root, "bin"));
  await writeFile(join(root, "bin", "pnpm.CMD"), "@echo off\n");
  await writeFile(join(root, "bin", "tool"), "#!/bin/sh\n");
  const win = { cwd: root, platform: "win32", env: { Path: join(root, "bin"), PATHEXT: ".EXE;.CMD" } };
  assert.equal(missingProgram("pnpm test --filter api", win), null);
  assert.equal(missingProgram("pnpmx test", win), "pnpmx");
  assert.equal(missingProgram("echo ok", win), null);
  const posix = { cwd: root, platform: "linux", env: { PATH: join(root, "bin") } };
  assert.equal(missingProgram("tool --run", posix), null);
  assert.equal(missingProgram("CI=1 tool", posix), null);
  assert.equal(missingProgram("./bin/tool", posix), null);
  assert.equal(missingProgram("./bin/nope", posix), "./bin/nope");
  assert.equal(missingProgram("$TOOL run", posix), null);
});
