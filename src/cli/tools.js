import { parseArgs } from "node:util";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { CONFIG_DIR, RUNTIMES, TIERS, loadSettings, validateAutonomy, validateConfig, validateWorkflow } from "../core/config.js";
import { assertPlan } from "../core/engine.js";
import { listRuns } from "../core/store.js";
import { classifyCommand, classifyWrite } from "../core/policy.js";
import { executionWaves } from "../core/dag.js";
import { listAdapters } from "../runtimes/index.js";
import { detectRuntime } from "../runtimes/detect.js";

export async function runValidate(argv, { root = process.cwd(), out = console.log } = {}) {
  const { values } = parseArgs({ args: argv, options: { plan: { type: "string" } }, allowPositionals: false });
  const { config, autonomy, workflow, found } = await loadSettings(root);
  const configResult = validateConfig(config);
  const autonomyResult = validateAutonomy(autonomy, config);
  const workflowResult = validateWorkflow(workflow, config);
  const errors = [...configResult.errors, ...autonomyResult.errors, ...workflowResult.errors];
  const warnings = [...configResult.warnings];
  if (!found.workflow) warnings.push(".agent-kit/workflow.json not found; using the default role pipeline");
  if (!found.config) warnings.push(".agent-kit/config.json not found; using defaults");
  if (!found.autonomy) warnings.push(".agent-kit/autonomy.json not found; using defaults");
  let waves;
  if (values.plan) {
    try {
      const plan = JSON.parse(await readFile(resolve(root, values.plan), "utf8"));
      assertPlan(plan);
      waves = executionWaves(plan.tasks);
    } catch (error) {
      errors.push(error.message);
    }
  }
  out(JSON.stringify({ valid: errors.length === 0, errors, warnings, waves }, null, 2));
  return errors.length === 0 ? 0 : 1;
}

export async function runPolicy(argv, { root = process.cwd(), out = console.log } = {}) {
  const { values, positionals } = parseArgs({
    args: argv,
    options: { path: { type: "string" } },
    allowPositionals: true,
  });
  if (positionals[0] !== "check") throw new Error("Usage: agent-kit policy check -- <command> | --path <path>");
  const { autonomy } = await loadSettings(root);
  const verdict = values.path ? classifyWrite(values.path, autonomy) : classifyCommand(positionals.slice(1).join(" "), autonomy);
  out(JSON.stringify(verdict, null, 2));
  return verdict.decision === "allow" ? 0 : 3;
}

export async function runRoles(_argv, { root = process.cwd(), out = console.log } = {}) {
  const { config } = await loadSettings(root);
  const rows = Object.entries(config.roles || {}).map(([role, profileName]) => {
    const profile = config.profiles?.[profileName] || {};
    return { role, profile: profileName, tier: profile.tier || null, provider: profile.provider || null, model: profile.model || null, options: profile.options || {} };
  });
  out(JSON.stringify({ tiers: TIERS, roles: rows }, null, 2));
  return 0;
}

// One machine-readable answer to "what state is this project in?", for a porter or a coordinator
// that has to decide whether to install, configure, resume or simply start.
export async function runStatus(_argv, { root = process.cwd(), out = console.log } = {}) {
  out(JSON.stringify(await projectStatus(root), null, 2));
  return 0;
}

const OPEN_RUN_STATES = ["planning", "running", "blocked", "failed"];

export async function projectStatus(root) {
  const cli = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8")).version;
  const dir = join(root, CONFIG_DIR);
  const installed = existsSync(join(dir, "config.json"));
  const coordinatorPath = join(dir, "coordinator.md");
  const layout = existsSync(coordinatorPath) ? "0.5" : installed ? "pre-0.5" : null;
  const status = { root: resolve(root), cli, installed, layout, git: gitState(root) };
  if (!installed) return { ...status, next: "install", hint: "agent-kit não está instalado: npx -y @guilhermednobre/agent-kit install --target <t3|orca>" };

  const { config, autonomy, workflow } = await loadSettings(root);
  const setupPending = layout === "0.5" && (await readFile(coordinatorPath, "utf8")).includes("<!--WORKER-SETUP-->");
  const roles = Object.entries(config.roles || {}).map(([role, profileName]) => {
    const profile = config.profiles?.[profileName] || {};
    const configured = Boolean(profile.provider && (profile.provider === "coordinator" || profile.model));
    return { role, profile: profileName, tier: profile.tier || null, provider: profile.provider || null, model: profile.model || null, configured };
  });
  const errors = [...validateConfig(config).errors, ...validateAutonomy(autonomy, config).errors, ...validateWorkflow(workflow, config).errors];
  const warnings = validateConfig(config).warnings;
  const runs = (await listRuns(root)).map((run) => ({ ...run, open: OPEN_RUN_STATES.includes(run.state) }));
  const mapPath = join(root, ".dev", "mapa.md");
  const environment = existsSync(mapPath) ? environmentDependencies(await readFile(mapPath, "utf8")) : null;

  let next = "ready";
  let hint = "Pronto: /executar-workflow <objetivo>.";
  const unconfigured = roles.filter((role) => !role.configured).map((role) => role.role);
  const open = runs.filter((run) => run.open);
  if (layout !== "0.5") [next, hint] = ["upgrade", "Projeto de uma versão anterior: veja docs/migration.md (0.4 → 0.5)."];
  else if (errors.length) [next, hint] = ["fix-config", `Configuração inválida: ${errors[0]}`];
  else if (setupPending || unconfigured.length) [next, hint] = ["configure-workers", "Modelos dos agentes não configurados: rode /configurar-worker."];
  else if (open.length) [next, hint] = ["resume-run", `Run aberto: ${open[0].id} (${open[0].state}). /retomar-workflow ou /status-workflow.`];

  return {
    ...status,
    project: config.project?.name || null,
    runtime: config.runtime,
    tracker: config.tracker?.kind || null,
    setupPending,
    roles,
    unconfigured,
    valid: errors.length === 0,
    errors,
    warnings,
    runs,
    environment,
    next,
    hint,
  };
}

function gitState(root) {
  try {
    const run = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    let branch;
    try {
      branch = run(["symbolic-ref", "--short", "HEAD"]);
    } catch {
      branch = run(["rev-parse", "--short", "HEAD"]);
    }
    const changes = run(["status", "--porcelain"]).split("\n").filter(Boolean).length;
    return { branch, uncommittedChanges: changes };
  } catch {
    return null;
  }
}

// Rows of the "Dependências de ambiente" table in .dev/mapa.md: what the checks need on this machine.
export function environmentDependencies(text) {
  const section = String(text).split(/^## /m).find((part) => part.startsWith("Dependências de ambiente"));
  if (!section) return { listed: false, items: [] };
  const rows = section.split("\n").filter((line) => /^\|/.test(line) && !/^\|\s*-/.test(line)).slice(1);
  const items = rows.map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim())).filter((cells) => cells[0]).map(([need, purpose, check]) => ({ need, purpose: purpose || "", check: check || "" }));
  return { listed: true, items };
}

export async function runRuntimes(_argv, { out = console.log } = {}) {
  out(JSON.stringify(listAdapters(), null, 2));
  return 0;
}

const RUNTIME_IMPORT = /^@\.agent-kit\/runtime\/[a-z0-9-]+\.md$/;

export async function runRuntime(argv, { root = process.cwd(), out = console.log, env = process.env } = {}) {
  const { values, positionals } = parseArgs({ args: argv, options: { "t3-tools": { type: "boolean", default: false } }, allowPositionals: true });
  const [action, name] = positionals;
  if (action === "detect") {
    const configPath = join(root, CONFIG_DIR, "config.json");
    const configured = existsSync(configPath) ? JSON.parse(await readFile(configPath, "utf8")).runtime || null : null;
    const detected = detectRuntime(env, { t3Tools: values["t3-tools"] });
    out(JSON.stringify({ ...detected, configured, matches: configured === detected.runtime }, null, 2));
    return 0;
  }
  if (action === "set") return setRuntime(root, name, out);
  throw new Error("Usage: agent-kit runtime detect [--t3-tools] | agent-kit runtime set <t3|orca>");
}

function withRuntimeImport(text, name) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const line = `@.agent-kit/runtime/${name}.md`;
  const index = lines.findIndex((item) => RUNTIME_IMPORT.test(item));
  if (index >= 0) lines[index] = line;
  else lines.splice(lines[0] === "@AGENTS.md" ? 1 : 0, 0, line);
  return lines.join(eol);
}

async function setRuntime(root, name, out) {
  if (!RUNTIMES.includes(name)) throw new Error(`Unknown runtime "${name}". Use ${RUNTIMES.join(" or ")}.`);
  const configPath = join(root, CONFIG_DIR, "config.json");
  if (!existsSync(configPath)) throw new Error(`${configPath} not found; run agent-kit init first`);
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const previous = config.runtime || null;
  config.runtime = name;
  const notes = [];
  const via = config.tracker?.linear?.via;
  if ((via === "t3" || via === "orca") && via !== name) {
    config.tracker.linear.via = name;
    notes.push(`tracker.linear.via changed from "${via}" to "${name}": Linear is reached through the runtime's own connection`);
    if (name === "orca" && !config.tracker.linear.teamKey) notes.push("set tracker.linear.teamKey (orca linear team list) — Linear through Orca needs it");
  }
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  // 0.5+: the guide is referenced by the coordinator contract. 0.4 projects import it from CLAUDE.md.
  const coordinatorPath = join(root, CONFIG_DIR, "coordinator.md");
  const claudePath = join(root, "CLAUDE.md");
  let coordinator = "missing";
  let claudeMd = "unchanged";
  if (existsSync(coordinatorPath)) {
    const text = await readFile(coordinatorPath, "utf8");
    const next = withRuntimeImport(text, name);
    coordinator = next === text ? "unchanged" : "updated";
    if (next !== text) await writeFile(coordinatorPath, next, "utf8");
  }
  if (existsSync(claudePath)) {
    const text = await readFile(claudePath, "utf8");
    const hasImport = text.split(/\r?\n/).some((line) => RUNTIME_IMPORT.test(line));
    if (hasImport || coordinator === "missing") {
      const next = withRuntimeImport(text, name);
      claudeMd = next === text ? "unchanged" : "updated";
      if (next !== text) await writeFile(claudePath, next, "utf8");
    }
  } else if (coordinator === "missing") claudeMd = "missing";
  const guide = join(CONFIG_DIR, "runtime", `${name}.md`);
  if (!existsSync(join(root, guide))) notes.push(`${guide} is missing; run agent-kit init again (existing files are kept) to write it`);
  out(JSON.stringify({ runtime: name, previous, coordinator, claudeMd, notes }, null, 2));
  return 0;
}
