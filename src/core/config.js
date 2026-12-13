import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_PROTECTED_ACTIONS } from "./policy.js";
import { TASK_STATES } from "./states.js";

export const CONFIG_DIR = ".agent-kit";
export const RUNTIMES = ["t3", "orca"];
export const TRACKERS = ["local", "linear"];
export const ROLES = [
  "pm",
  "architect",
  "implementation",
  "docs",
  "test",
  "debug",
  "research",
  "design",
  "qa",
  "system",
  "uiux",
  "security",
  "product-owner",
  "review",
  "release",
  "explorer",
  "auditor",
  "verifier",
];
export const LEVELS = [0, 1, 2, 3];
// Tags that raise a task to per-task review whatever the run level (estrutura-agentes "gatilhos").
export const DEFAULT_TRIGGERS = ["security", "auth", "money", "schema", "migration", "data", "public-contract", "infra"];
export const PROFILE_NAMES = ["coordinator", "fast", "standard", "advanced", "validator"];
// Capability tiers. Profiles name a tier; models are chosen per machine from the runtime's live
// catalogue (/configurar-worker), so the library never hard-codes a model.
export const TIERS = ["frontier", "strong", "standard", "fast"];
const COORDINATOR = "coordinator";

export function defaultConfig({ runtime = "t3", checks = [] } = {}) {
  return {
    version: 1,
    runtime,
    tracker: {
      kind: "local",
      linear: {
        via: runtime === "t3" ? "t3" : "orca",
        apiKeyEnv: "LINEAR_API_KEY",
        teamKey: null,
        project: { name: null, id: null, description: null },
        labels: ["agent-kit"],
        stateMap: {
          pending: "unstarted",
          ready: "unstarted",
          running: "started",
          testing: "started",
          review: "started",
          blocked: "started",
          failed: "started",
          completed: "completed",
          cancelled: "canceled",
        },
      },
    },
    checks,
    profiles: {
      fast: workerProfile("fast", "Cheap, mechanical work: exploration, verification, docs, boilerplate"),
      standard: workerProfile("standard", "Everyday implementation and tests (the builder)"),
      advanced: workerProfile("frontier", "Hard implementation and debugging; the top of the retry ladder"),
      validator: workerProfile("strong", "Independent review: per-task gates and the final audit; a different model from the builders"),
      coordinator: {
        provider: COORDINATOR,
        tier: "frontier",
        model: null,
        options: {},
        description: "The coordinator session itself: runs the step, no delegation",
      },
    },
    roles: {
      pm: "coordinator",
      architect: "coordinator",
      implementation: "standard",
      docs: "fast",
      test: "standard",
      debug: "advanced",
      research: "fast",
      design: "standard",
      qa: "validator",
      system: "validator",
      uiux: "validator",
      security: "validator",
      "product-owner": "validator",
      review: "validator",
      release: "coordinator",
      explorer: "fast",
      auditor: "validator",
      verifier: "fast",
    },
    runtimes: {
      t3: { isolation: "shared", briefDelivery: "auto" },
      orca: { worktree: "current", keepOpen: false },
    },
  };
}

function workerProfile(tier, description) {
  return { provider: null, tier, model: null, options: {}, description };
}

export function defaultAutonomy() {
  return {
    version: 1,
    level: "autonomous",
    maxWorkers: 3,
    maxAttemptsPerTask: 3,
    maxFixCycles: 3,
    taskTimeoutMinutes: 60,
    retry: {
      strategy: "escalate-profile",
      ladder: ["fast", "standard", "advanced"],
    },
    escalation: {
      onBudgetExhausted: "coordinator-takeover",
      askUserFor: [
        "greenfield-stack",
        "product-scope-ambiguity",
        "business-rule-conflict",
        "protected-action",
        "budget-exhausted-after-takeover",
      ],
    },
    permissions: {
      installDevDependencies: true,
      localCommits: false,
      push: false,
      denyWrite: [".env", ".env.*", "**/*.pem", "**/*.key", "**/secrets/**", "**/credentials*.json"],
    },
    protectedActions: {
      decision: "ask",
      allow: [],
      categories: DEFAULT_PROTECTED_ACTIONS,
    },
    completion: {
      requireAllTasks: true,
      requireFinalChecks: true,
      requireIndependentReview: true,
      requireTaskChecks: false,
    },
    recovery: {
      reconcileBeforeRedispatch: true,
      preservePartialResults: true,
    },
  };
}

async function readJson(path) {
  if (!existsSync(path)) return null;
  const text = await readFile(path, "utf8");
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${error.message}`);
  }
}

function merge(base, override) {
  if (!isObject(base) || !isObject(override)) return override === undefined ? base : override;
  const result = { ...base };
  for (const [key, value] of Object.entries(override)) result[key] = merge(base[key], value);
  return result;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function defaultWorkflow() {
  return {
    version: 2,
    // Ceremony scales with the level; evidence never does. Level 0 never creates a run.
    levels: {
      1: { taskGates: "on-trigger", finalAudit: false, fixRounds: 1, description: "Direct: one builder, no plan; review only when a trigger tag is present" },
      2: { taskGates: "on-trigger", finalAudit: true, fixRounds: 1, description: "Feature: explorer, plan, builders, one audit over the whole diff" },
      3: { taskGates: "all", finalAudit: true, fixRounds: 2, description: "Architectural: spec and plan gates, audit per task plus a final audit" },
    },
    triggers: DEFAULT_TRIGGERS,
    phases: [
      { id: "explore", role: "explorer", levels: [2, 3], output: ".dev/briefings/<slug>.md" },
      { id: "spec", role: "architect", levels: [3], commands: ["/criar-prd", "/criar-techspec"], output: "tasks/prd-<slug>/" },
      { id: "plan", role: "architect", levels: [2, 3], commands: ["/criar-tasks", "/analisar-consistencia"], output: "tasks/prd-<slug>/plan.json" },
      { id: "implement", role: "implementation", levels: [1, 2, 3], commands: ["/executar-task", "/executar-bugfix"] },
      { id: "verify", role: "verifier", levels: [1, 2, 3], output: ".dev/evidencias/<slug>.md" },
      { id: "audit", role: "auditor", levels: [2, 3], output: ".dev/revisoes/<slug>-<n>.md" },
      { id: "release", role: "release", commands: ["/executar-release"], requiresApproval: true },
    ],
    gates: [
      { id: "audit", role: "auditor", when: "always", focus: "Two axes: conformity with the plan (every acceptance criterion, with file:line evidence) and code quality (concrete failure scenario per finding)" },
      { id: "uiux", role: "uiux", when: "tag:ui", focus: "UI states, responsiveness, accessibility (WCAG 2.2), consistency with the design system" },
      { id: "security", role: "security", when: "tag:security", focus: "Authentication, authorization, input validation, secrets, PII and LGPD" },
    ],
    review: { medium: "justify" },
    finalAudit: { role: "auditor", focus: "The whole diff of the run, in two axes: conformity with the plan and the objective, and code quality across tasks (interfaces, duplication, missing tests)" },
  };
}

// The 0.4 pipeline (every gate on every task, no levels). Projects created before 0.5 keep it in
// their own workflow.json; it is also the fixture for the gate-mechanics tests.
export function legacyWorkflow() {
  return {
    version: 1,
    phases: [
      { id: "spec", role: "pm", commands: ["/criar-prd"], output: "tasks/prd-<slug>/prd.md" },
      { id: "plan", role: "architect", commands: ["/criar-techspec", "/criar-tasks", "/analisar-consistencia"], output: "tasks/prd-<slug>/plan.json" },
      { id: "implement", role: "implementation", commands: ["/executar-task", "/executar-bugfix"] },
      { id: "validate", gates: ["qa", "system", "uiux", "security"] },
      { id: "accept", gates: ["acceptance"] },
      { id: "release", role: "release", commands: ["/executar-release"], requiresApproval: true },
    ],
    gates: [
      { id: "qa", role: "qa", when: "always", focus: "Tests and behaviour: run the task's tests, exercise edge cases and, when there is a UI, the browser flows" },
      { id: "system", role: "system", when: "always", focus: "Consistency with the techspec, architecture, contracts and repository conventions" },
      { id: "uiux", role: "uiux", when: "tag:ui", focus: "UI states, responsiveness, accessibility (WCAG 2.2), consistency with the design system" },
      { id: "security", role: "security", when: "tag:security", focus: "Authentication, authorization, input validation, secrets, PII and LGPD" },
      { id: "acceptance", role: "product-owner", when: "always", after: ["qa", "system", "uiux", "security"], focus: "Every acceptance criterion, one by one, with evidence" },
    ],
  };
}

export function levelSettings(workflow, level) {
  if (level === null || level === undefined) return null;
  const entry = workflow?.levels?.[level] ?? workflow?.levels?.[String(level)];
  return entry || defaultWorkflow().levels[level] || null;
}

export async function loadSettings(root) {
  const dir = join(root, CONFIG_DIR);
  const rawConfig = await readJson(join(dir, "config.json"));
  const rawAutonomy = await readJson(join(dir, "autonomy.json"));
  const rawWorkflow = await readJson(join(dir, "workflow.json"));
  const config = merge(defaultConfig({ runtime: rawConfig?.runtime }), rawConfig || {});
  const autonomy = merge(defaultAutonomy(), rawAutonomy || {});
  const workflow = rawWorkflow || defaultWorkflow();
  return {
    config,
    autonomy,
    workflow,
    found: { config: Boolean(rawConfig), autonomy: Boolean(rawAutonomy), workflow: Boolean(rawWorkflow) },
  };
}

export function validateWorkflow(workflow, config) {
  const errors = [];
  for (const [key, level] of Object.entries(workflow?.levels || {})) {
    if (!["1", "2", "3"].includes(String(key))) errors.push(`levels.${key}: only levels 1, 2 and 3 create runs`);
    if (!["all", "on-trigger", "none"].includes(level?.taskGates)) errors.push(`levels.${key}.taskGates must be "all", "on-trigger" or "none"`);
    if (typeof level?.finalAudit !== "boolean") errors.push(`levels.${key}.finalAudit must be true or false`);
    if (level?.fixRounds !== undefined && (!Number.isInteger(level.fixRounds) || level.fixRounds < 0)) errors.push(`levels.${key}.fixRounds must be an integer >= 0`);
  }
  if (workflow?.triggers !== undefined && !Array.isArray(workflow.triggers)) errors.push("triggers must be an array of tags");
  if (workflow?.review?.medium !== undefined && !["justify", "allow"].includes(workflow.review.medium)) errors.push('review.medium must be "justify" or "allow"');
  if (workflow?.finalAudit?.role && !ROLES.includes(workflow.finalAudit.role)) errors.push(`finalAudit has unknown role "${workflow.finalAudit.role}"`);
  const gates = workflow?.gates;
  if (!Array.isArray(gates) || gates.length === 0) return { errors: ["gates must be a non-empty array"], warnings: [] };
  const ids = new Set(gates.map((gate) => gate.id));
  if (ids.size !== gates.length) errors.push("gate ids must be unique");
  for (const gate of gates) {
    if (!gate.id || !gate.role) errors.push("every gate needs an id and a role");
    if (gate.role && !ROLES.includes(gate.role)) errors.push(`gate "${gate.id}" has unknown role "${gate.role}"`);
    if (config && gate.role && !config.roles?.[gate.role]) errors.push(`gate "${gate.id}": role "${gate.role}" has no profile in config.roles`);
    if (!/^(always|tag:[a-z0-9-]+)$/.test(gate.when || "always")) errors.push(`gate "${gate.id}" has invalid when "${gate.when}"`);
    for (const dep of gate.after || []) if (!ids.has(dep)) errors.push(`gate "${gate.id}" runs after unknown gate "${dep}"`);
  }
  return { errors, warnings: [] };
}

export function validateConfig(config) {
  const errors = [];
  const warnings = [];
  if (!RUNTIMES.includes(config.runtime)) errors.push(`runtime must be one of ${RUNTIMES.join(", ")}`);
  if (!TRACKERS.includes(config.tracker?.kind)) errors.push(`tracker.kind must be one of ${TRACKERS.join(", ")}`);
  if (config.tracker?.kind === "linear") validateLinear(config.tracker.linear || {}, errors, config.runtime);
  if (!Array.isArray(config.checks)) errors.push("checks must be an array");
  for (const [index, check] of (config.checks || []).entries()) {
    if (!check?.name || !check?.command) errors.push(`checks[${index}] needs name and command`);
  }
  for (const [name, profile] of Object.entries(config.profiles || {})) {
    if (profile?.tier !== undefined && !TIERS.includes(profile.tier)) errors.push(`profiles.${name}.tier must be one of ${TIERS.join(", ")}`);
    if (!profile?.provider) warnings.push(`profiles.${name}.provider is not set — run /configurar-worker before dispatching`);
    else if (profile.provider !== COORDINATOR && !profile.model && !profile.options?.agentDefaultModel) {
      warnings.push(`profiles.${name}.model is not set — run /configurar-worker before dispatching`);
    }
  }
  for (const [role, profile] of Object.entries(config.roles || {})) {
    if (!config.profiles?.[profile]) errors.push(`roles.${role} points to unknown profile "${profile}"`);
  }
  const delivery = config.runtimes?.t3?.briefDelivery;
  if (delivery !== undefined && !["auto", "file", "inline"].includes(delivery)) errors.push('runtimes.t3.briefDelivery must be "auto", "file" or "inline"');
  const worktree = config.runtimes?.orca?.worktree;
  if (worktree && !["current", "new-child"].includes(worktree)) errors.push('runtimes.orca.worktree must be "current" or "new-child"');
  if (config.runtimes?.orca?.launchCommand) {
    warnings.push("runtimes.orca.launchCommand is obsolete (workers start with worker-start --agent); run /configurar-worker");
  }
  return { errors, warnings };
}

function validateLinear(linear, errors, runtime) {
  const via = linear.via || "api";
  if (!["api", "t3", "orca"].includes(via)) errors.push('tracker.linear.via must be "api", "t3" or "orca"');
  if (via === "t3" && runtime !== "t3") errors.push('tracker.linear.via "t3" needs runtime "t3"; use "orca" or "api" with Orca');
  if (via === "orca" && runtime !== "orca") errors.push('tracker.linear.via "orca" needs runtime "orca"; use "t3" or "api" with T3');
  if (via !== "t3" && !linear.teamKey) errors.push(`tracker.linear.teamKey is required when tracker.linear.via is "${via}"`);
  if (!linear.project?.name && !linear.project?.id && !linear.projectId) {
    errors.push("tracker.linear.project.name is required: every repository keeps its tasks in its own Linear project");
  }
  if (via === "api" && !linear.apiKeyEnv) errors.push("tracker.linear.apiKeyEnv is required");
  for (const state of Object.keys(linear.stateMap || {})) {
    if (!TASK_STATES.includes(state)) errors.push(`tracker.linear.stateMap has unknown task state "${state}"`);
  }
}

export function validateAutonomy(autonomy, config) {
  const errors = [];
  for (const key of ["maxWorkers", "maxAttemptsPerTask", "maxFixCycles", "taskTimeoutMinutes"]) {
    if (!Number.isInteger(autonomy[key]) || autonomy[key] < 1) errors.push(`${key} must be a positive integer`);
  }
  if (!["autonomous", "supervised"].includes(autonomy.level)) {
    errors.push('level must be "autonomous" or "supervised"');
  }
  if (!["escalate-profile", "same-profile"].includes(autonomy.retry?.strategy)) {
    errors.push('retry.strategy must be "escalate-profile" or "same-profile"');
  }
  for (const name of autonomy.retry?.ladder || []) {
    if (config && !config.profiles?.[name]) errors.push(`retry.ladder references unknown profile "${name}"`);
  }
  if (!["coordinator-takeover", "ask-user", "fail"].includes(autonomy.escalation?.onBudgetExhausted)) {
    errors.push('escalation.onBudgetExhausted must be "coordinator-takeover", "ask-user" or "fail"');
  }
  if (!["ask", "deny"].includes(autonomy.protectedActions?.decision)) {
    errors.push('protectedActions.decision must be "ask" or "deny"');
  }
  for (const category of autonomy.protectedActions?.categories || []) {
    for (const pattern of category.patterns || []) {
      try {
        new RegExp(pattern, "i");
      } catch {
        errors.push(`protectedActions category "${category.id}" has an invalid pattern: ${pattern}`);
      }
    }
  }
  return { errors, warnings: [] };
}

export function validatePlan(plan) {
  const errors = [];
  if (!plan || !Array.isArray(plan.tasks) || plan.tasks.length === 0) {
    return ["plan.tasks must be a non-empty array"];
  }
  for (const [index, task] of plan.tasks.entries()) {
    const label = task?.id ? `task "${task.id}"` : `tasks[${index}]`;
    if (!task?.id || typeof task.id !== "string") errors.push(`${label} needs a string id`);
    if (!task?.title) errors.push(`${label} needs a title`);
    if (task?.role && !ROLES.includes(task.role)) errors.push(`${label} has unknown role "${task.role}"`);
    if (!Array.isArray(task?.files) || task.files.length === 0) {
      errors.push(`${label} must list the files it owns (files)`);
    }
    if (!Array.isArray(task?.acceptance) || task.acceptance.length === 0) {
      errors.push(`${label} needs at least one acceptance criterion`);
    }
    for (const field of ["dependsOn", "validation", "context", "tags"]) {
      if (task?.[field] !== undefined && !Array.isArray(task[field])) errors.push(`${label}.${field} must be an array`);
    }
  }
  return errors;
}

export function profileForTask(task, config, override) {
  const name = override || task.profile || config.roles?.[task.role || "implementation"] || "standard";
  const profile = config.profiles?.[name];
  if (!profile) throw new Error(`Unknown profile "${name}" for task ${task.id}`);
  return { name, ...profile };
}

export function executorId(profile) {
  if (profile.provider === COORDINATOR) return COORDINATOR;
  return `${profile.provider}:${profile.model || "unset"}`;
}

export function isCoordinatorProfile(profile) {
  return profile.provider === COORDINATOR;
}
