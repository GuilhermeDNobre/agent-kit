import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { projectStatus, environmentDependencies } from "../src/cli/tools.js";
import { planFiles, installFiles } from "../src/install.js";

const TEMPLATES_DIR = fileURLToPath(new URL("../templates/", import.meta.url));

async function installed() {
  const dir = await mkdtemp(join(tmpdir(), "agent-kit-status-"));
  const vars = { PROJECT_NAME: "demo", PROJECT_DESCRIPTION: "d", STACK_MANIFEST: "package.json", CMD_INSTALL: "npm ci", CMD_BUILD: "TBD", CMD_TEST: "npm test", CMD_LINT: "TBD", CMD_TYPECHECK: "TBD", CMD_TEST_ONE: "TBD", RUNTIME: "t3" };
  await installFiles({ files: await planFiles(TEMPLATES_DIR), targetDir: dir, mode: "existing", vars, flags: ["runtime-t3"], resolveConflict: async () => "skip", dryRun: false });
  const { buildConfig } = await import("../src/generate.js");
  const config = buildConfig({ detected: { stack: "Node.js", manifest: "package.json", commands: {} }, answers: { name: "demo", description: "d" }, choices: { runtime: "t3", tracker: "local" } });
  await writeFile(join(dir, ".agent-kit", "config.json"), JSON.stringify(config));
  return { dir, config };
}

test("status says install when agent-kit is missing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "agent-kit-status-empty-"));
  const status = await projectStatus(dir);
  assert.equal(status.installed, false);
  assert.equal(status.next, "install");
});

test("status moves from configure-workers to ready to resume-run", async () => {
  const { dir, config } = await installed();
  let status = await projectStatus(dir);
  assert.equal(status.layout, "0.5");
  assert.equal(status.setupPending, true);
  assert.equal(status.next, "configure-workers");
  assert.ok(status.unconfigured.includes("implementation"));

  for (const name of ["fast", "standard", "advanced", "validator"]) Object.assign(config.profiles[name], { provider: "antigravity", model: `m-${name}` });
  await writeFile(join(dir, ".agent-kit", "config.json"), JSON.stringify(config));
  const coordinator = join(dir, ".agent-kit", "coordinator.md");
  await writeFile(coordinator, (await readFile(coordinator, "utf8")).replace(/<!--WORKER-SETUP-->[\s\S]*?<!--\/WORKER-SETUP-->\n?/, ""));
  status = await projectStatus(dir);
  assert.deepEqual(status.unconfigured, []);
  assert.equal(status.next, "ready");

  await mkdir(join(dir, ".agent-kit", "runs", "r1"), { recursive: true });
  await writeFile(join(dir, ".agent-kit", "runs", "r1", "run.json"), JSON.stringify({ id: "r1", state: "running", objective: "x", updatedAt: "2026-12-13T00:00:00Z", tasks: {}, order: [], events: [] }));
  status = await projectStatus(dir);
  assert.equal(status.runs.length, 1);
  assert.equal(status.next, "resume-run");
});

test("environment dependencies are read from the map's table", () => {
  const map = "# Mapa\n\n## Dependências de ambiente\n\n> nota\n\n| Precisa de | Para quê | Como conferir | Como instalar |\n|---|---|---|---|\n| pnpm | checks | `pnpm -v` | corepack enable |\n| Postgres | integração | `docker ps` | docker compose up -d |\n\n## Territórios\n";
  const deps = environmentDependencies(map);
  assert.equal(deps.listed, true);
  assert.deepEqual(deps.items.map((item) => item.need), ["pnpm", "Postgres"]);
  assert.deepEqual(environmentDependencies("# Mapa\n"), { listed: false, items: [] });
});
