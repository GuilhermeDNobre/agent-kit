import { isAbsolute, join } from "node:path";
import { hashBrief } from "../core/briefing.js";

// T3 Code orchestrator adapter. The Node side cannot call T3 tools (they are MCP tools of the
// coordinator session); it produces the exact call the coordinator makes and interprets results.

const T3_ROLES = {
  implementation: "implementation",
  debug: "implementation",
  docs: "general",
  test: "test",
  review: "review",
  research: "research",
  design: "design",
  qa: "test",
  system: "review",
  uiux: "review",
  security: "review",
  "product-owner": "review",
  pm: "design",
  architect: "design",
  release: "general",
  explorer: "research",
  auditor: "review",
  verifier: "test",
};

// Briefs above this size go by file: delegate_task carries a short pointer (absolute path + sha256)
// instead of tens of KB of text. runtimes.t3.briefDelivery: "auto" (default) | "file" | "inline".
export const INLINE_BRIEF_MAX = 12000;

export function briefPointer({ path, brief, title }) {
  return [
    `# ${title}`,
    "",
    "Seu brief completo está num arquivo. **Leia o arquivo inteiro antes de qualquer ação**: ele é todo o seu contexto e prevalece sobre esta mensagem.",
    "",
    `- Arquivo: \`${path}\``,
    `- sha256: \`${hashBrief(brief)}\` (${brief.length} caracteres)`,
    "",
    "Se não conseguir ler o arquivo, não improvise: termine com um bloco `agent-kit-report` com `outcome: \"blocked\"` e o motivo em `blockers`.",
  ].join("\n");
}

function deliverBrief({ root, attempt, brief, title, settings = {} }) {
  const mode = settings.briefDelivery || "auto";
  const max = Number.isInteger(settings.inlineBriefMax) ? settings.inlineBriefMax : INLINE_BRIEF_MAX;
  if (!attempt.briefPath || mode === "inline" || (mode === "auto" && brief.length <= max)) return { text: brief, byFile: false };
  const path = isAbsolute(attempt.briefPath) || !root ? attempt.briefPath : join(root, attempt.briefPath);
  return { text: briefPointer({ path, brief, title }), byFile: true, path };
}

export const t3 = {
  name: "t3",
  description: "T3 Code orchestrator: delegate_task child threads, completion delivered to the parent",

  completionNote: "Sua resposta final é o resultado que o coordenador lê; o bloco `agent-kit-report` precisa estar nela.",

  validateProfile(profile) {
    const errors = [];
    if (!profile.provider) {
      errors.push(`profile "${profile.name}" has no provider; run /configurar-worker (uses orchestrator_capabilities)`);
    } else if (profile.provider !== "coordinator" && !profile.model) {
      errors.push(`profile "${profile.name}" has no model; run /configurar-worker (uses orchestrator_capabilities)`);
    }
    return errors;
  },

  dispatch({ root, run, task, attempt, brief, profile, config }) {
    if (profile.provider === "coordinator") {
      return {
        runtime: "t3",
        kind: "coordinator",
        instruction: `Profile "${profile.name}" runs on the coordinator: do task ${task.id} yourself using the brief at ${attempt.briefPath}, then record the report with agent-kit wf report.`,
      };
    }
    const target = { providerInstanceId: profile.provider, model: profile.model };
    if (profile.options && Object.keys(profile.options).length) target.options = profile.options;
    const title = `${task.id} ${task.title}`.slice(0, 120);
    const delivered = deliverBrief({ root, attempt, brief, title, settings: config.runtimes?.t3 });
    return {
      runtime: "t3",
      kind: "tool-call",
      tool: "delegate_task",
      args: {
        task: delivered.text,
        title,
        role: T3_ROLES[task.role] || "general",
        mode: "async",
        isolation: config.runtimes?.t3?.isolation || "shared",
        clientRequestId: attempt.clientRequestId,
        target,
      },
      then: `agent-kit wf started ${run.id} ${task.id} --ref <taskId returned by delegate_task>`,
      ...(delivered.byFile ? { briefFile: delivered.path } : {}),
      notes: [
        ...(delivered.byFile ? ["The brief goes by file: pass call.args.task exactly as printed (a pointer to the brief file); never paste or trim the brief yourself."] : []),
        "Do not poll task_status; the child's completion wakes the coordinator.",
        "If the dispatch call fails or times out, call it again with the same clientRequestId — it is the retry key.",
      ],
    };
  },

  status({ attempt }) {
    return {
      runtime: "t3",
      kind: "tool-call",
      tool: "task_status",
      args: { taskId: attempt.runtimeRef },
      notes: ["Only on resume or for an overdue task; reading the summary marks it delivered."],
    };
  },

  cancel({ attempt, reason }) {
    return { runtime: "t3", kind: "tool-call", tool: "task_cancel", args: { taskId: attempt.runtimeRef, reason } };
  },

  interpretStatus(status) {
    const state = status?.workState;
    if (state === "result_available") return { finished: true, summary: status.summary || "" };
    if (state === "working" || state === "waiting_for_children") return { finished: false };
    return { finished: false, unknown: true };
  },
};
