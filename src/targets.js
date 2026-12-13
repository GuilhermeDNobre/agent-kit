// Install targets beyond `init`: the same role files, delivered where each tool reads them.
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { render } from "./render.js";

export const TARGETS = ["t3", "orca", "global", "openbot"];

function stripFrontmatter(text) {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
}

function frontmatterField(text, field) {
  const match = text.match(new RegExp(`^${field}:\\s*(.+)$`, "m"));
  return match ? match[1].trim() : "";
}

async function roleFiles(templatesDir) {
  const dir = join(templatesDir, "claude", "agents");
  const names = (await readdir(dir)).filter((name) => name.endsWith(".md")).sort();
  return Promise.all(names.map(async (name) => ({ name: name.replace(/\.md$/, ""), text: await readFile(join(dir, name), "utf8") })));
}

async function writeUnlessExists(path, content, { force, dryRun }) {
  const existed = existsSync(path);
  if (existed && !force) return "skipped";
  if (!dryRun) {
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, content, "utf8");
  }
  return existed ? "overwritten" : "created";
}

// ~/.claude/agents: the specialist roles become Claude Code subagents in every project on this
// machine. The maestro stays per project: it needs the project's .agent-kit/coordinator.md.
export async function installGlobal(templatesDir, { home = homedir(), force = false, dryRun = false } = {}) {
  const results = [];
  for (const role of (await roleFiles(templatesDir)).filter((item) => item.name !== "maestro")) {
    const target = join(home, ".claude", "agents", `${role.name}.md`);
    results.push({ target, action: await writeUnlessExists(target, role.text, { force, dryRun }) });
  }
  return results;
}

// OpenBot's short description field holds at most this many characters; the rules go to the
// agent's own AGENTS.md (in OpenBot's data folder, never the repository's).
export const OPENBOT_DESCRIPTION_MAX = 2000;

async function readJsonIfAny(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

// The maestro's model comes from the project's own config, never from the template: the coordinator
// profile when it names a model, else the frontier ("advanced") profile, else ask.
export function maestroModelLine(config) {
  const profiles = config?.profiles || {};
  const usable = (profile) => profile && profile.provider && profile.provider !== "coordinator" && profile.model;
  const chosen = usable(profiles.coordinator) ? profiles.coordinator : usable(profiles.advanced) ? profiles.advanced : null;
  if (!chosen) {
    return "não configurado no projeto. Use `orchestrator_capabilities`, sugira o modelo mais forte disponível (nível `frontier`) e pergunte antes de gravar na sua memória.";
  }
  const options = chosen.options && Object.keys(chosen.options).length ? `, opções \`${JSON.stringify(chosen.options)}\`` : "";
  return `\`${chosen.provider}\` / \`${chosen.model}\`${options} (nível \`${chosen.tier || "frontier"}\`, de \`.agent-kit/config.json\`).`;
}

// The porter: one OpenBot agent per project that talks to the maestro's T3 threads over MCP.
export async function installOpenBotPorter(targetDir, { workspace = null, force = false, dryRun = false } = {}) {
  const sourceDir = new URL("../targets/openbot/", import.meta.url);
  const config = await readJsonIfAny(join(targetDir, ".agent-kit", "config.json"));
  const vars = {
    PROJECT_NAME: config?.project?.name || basename(resolve(targetDir)),
    WORKSPACE_ROOT: workspace || resolve(targetDir),
    MAESTRO_MODEL: maestroModelLine(config),
  };
  const results = [];
  for (const [source, target] of [["porteiro-descricao.md", "descricao.md"], ["porteiro-AGENTS.md", "AGENTS.md"]]) {
    const text = render(await readFile(new URL(source, sourceDir), "utf8"), "existing", vars);
    if (target === "descricao.md" && text.trim().length > OPENBOT_DESCRIPTION_MAX) {
      throw new Error(`OpenBot description is ${text.trim().length} characters; the limit is ${OPENBOT_DESCRIPTION_MAX}`);
    }
    const path = join(targetDir, ".agent-kit", "openbot", "porteiro", target);
    results.push({ target: path, action: await writeUnlessExists(path, text, { force, dryRun }) });
  }
  return results;
}

// OpenBot agents are configured in its app: the porter, plus one paste-ready file per role.
export async function installOpenBot(templatesDir, targetDir, { force = false, dryRun = false, workspace = null } = {}) {
  const results = await installOpenBotPorter(targetDir, { workspace, force, dryRun });
  for (const role of await roleFiles(templatesDir)) {
    const description = frontmatterField(role.text, "description");
    const body = [
      `# OpenBot — agente "${role.name}"`,
      "",
      "Cole o bloco abaixo nas instruções de um agente do OpenBot. Ajuste o modelo pelo nível do papel (`agent-kit roles`).",
      description ? `\n> ${description}\n` : "",
      "Contexto: o código vive na VM, nos projetos do T3 Code. Para trabalhar num projeto, use o MCP do T3 Code",
      "(`t3_project_list`, `t3_thread_launch`, `t3_thread_wait`, `t3_thread_read`) em vez de editar arquivos por conta própria,",
      "e siga o `AGENTS.md` e o `.dev/` do repositório.",
      "",
      "---",
      "",
      stripFrontmatter(role.text),
      "",
    ].join("\n");
    const target = join(targetDir, ".agent-kit", "openbot", `${role.name}.md`);
    results.push({ target, action: await writeUnlessExists(target, body, { force, dryRun }) });
  }
  return results;
}

// orca.yaml: setup script for each new worktree (only when missing).
export async function installOrcaYaml(targetDir, { installCommand, force = false, dryRun = false } = {}) {
  const command = installCommand && installCommand !== "TBD" ? installCommand : null;
  const content = [
    "# orca.yaml — read by Orca when it creates a worktree of this repository.",
    "# scripts.setup runs in every new worktree. Generated by agent-kit; edit freely.",
    command ? "scripts:\n  setup: |\n    " + command : "# scripts:\n#   setup: |\n#     <command that installs the project's dependencies>",
    "",
  ].join("\n");
  const target = join(targetDir, "orca.yaml");
  return [{ target, action: await writeUnlessExists(target, content, { force, dryRun }) }];
}

export function nextStepsFor(target) {
  const steps = {
    t3: [
      "Open the project in T3 Code (environment: your VM) and start a thread with Claude as the coordinator.",
      "Run /configurar-worker in that thread: it reads orchestrator_capabilities and suggests a model per tier.",
      "Every coordination command reads .agent-kit/coordinator.md first; no agent setting is needed.",
    ],
    orca: [
      "In Orca, add the repository (or the SSH host) and create a worktree from the branch that has these files committed.",
      "Start the coordinator with `claude --agent maestro` in the worktree terminal, then /configurar-worker.",
      "Fill scripts.setup in orca.yaml if it is commented out.",
    ],
    global: [
      "The five specialist roles are now Claude Code subagents in every project of this machine (~/.claude/agents); the maestro stays per project.",
      "Per-project copies in .claude/agents/ win over the global ones.",
    ],
    openbot: [
      "Connect OpenBot to the T3 Code MCP server with OAuth in full-access mode (an auto-only grant cannot write to full-access threads).",
      "Create one OpenBot agent per project, the porter: paste .agent-kit/openbot/porteiro/descricao.md into its description and .agent-kit/openbot/porteiro/AGENTS.md into its rules. A light model is enough.",
      "If the folder T3 sees differs from this one (e.g. the VM path), rerun with --workspace <path> --force.",
      "Optional: .agent-kit/openbot/<role>.md are paste-ready role agents; with the porter, the maestro in T3 already runs them.",
    ],
  };
  return steps[target] || [];
}
