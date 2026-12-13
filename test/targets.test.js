import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { installGlobal, installOpenBot, installOrcaYaml } from "../src/targets.js";

const TEMPLATES_DIR = fileURLToPath(new URL("../templates/", import.meta.url));
const fresh = (prefix) => mkdtemp(join(tmpdir(), prefix));

test("global installs the five specialist roles in ~/.claude/agents, never the maestro, and keeps existing files", async () => {
  const home = await fresh("agent-kit-home-");
  await mkdir(join(home, ".claude", "agents"), { recursive: true });
  await writeFile(join(home, ".claude", "agents", "auditor.md"), "MINE");
  const results = await installGlobal(TEMPLATES_DIR, { home });
  assert.deepEqual(results.map((r) => r.target.split(/[\\/]/).pop()).sort(), ["arquiteto.md", "auditor.md", "construtor.md", "explorador.md", "verificador.md"]);
  assert.equal(results.find((r) => r.target.endsWith("auditor.md")).action, "skipped");
  assert.equal(await readFile(join(home, ".claude", "agents", "auditor.md"), "utf8"), "MINE");
  assert.ok(!existsSync(join(home, ".claude", "agents", "maestro.md")));
});

test("openbot writes one paste-ready instruction file per role, without frontmatter, pointing to the T3 MCP", async () => {
  const dir = await fresh("agent-kit-openbot-");
  await installOpenBot(TEMPLATES_DIR, dir);
  const text = await readFile(join(dir, ".agent-kit", "openbot", "construtor.md"), "utf8");
  assert.match(text, /t3_thread_launch/);
  assert.match(text, /Você é o \*\*Construtor\*\*/);
  assert.doesNotMatch(text, /^tools:/m);
});

test("orca.yaml gets the detected install command, or a commented placeholder, and is never overwritten", async () => {
  const dir = await fresh("agent-kit-orca-yaml-");
  await installOrcaYaml(dir, { installCommand: "npm ci" });
  assert.match(await readFile(join(dir, "orca.yaml"), "utf8"), /setup: \|\n {4}npm ci/);
  assert.equal((await installOrcaYaml(dir, { installCommand: "pnpm i" }))[0].action, "skipped");
  const other = await fresh("agent-kit-orca-yaml2-");
  await installOrcaYaml(other, { installCommand: "TBD" });
  assert.match(await readFile(join(other, "orca.yaml"), "utf8"), /^# scripts:/m);
});

test("openbot writes the porter: a short description within OpenBot's limit and full rules with the project's folder and model", async () => {
  const dir = await fresh("agent-kit-porter-");
  await mkdir(join(dir, ".agent-kit"), { recursive: true });
  await writeFile(join(dir, ".agent-kit", "config.json"), JSON.stringify({
    project: { name: "cv-adapter" },
    profiles: { coordinator: { provider: "coordinator", tier: "frontier" }, advanced: { provider: "antigravity", model: "gemini-4-neon", tier: "frontier", options: { thought_level: "high" } } },
  }));
  await installOpenBot(TEMPLATES_DIR, dir, { workspace: "/home/ubuntu/temp/cv-adapter" });
  const description = await readFile(join(dir, ".agent-kit", "openbot", "porteiro", "descricao.md"), "utf8");
  const rules = await readFile(join(dir, ".agent-kit", "openbot", "porteiro", "AGENTS.md"), "utf8");
  assert.ok(description.trim().length <= 2000);
  assert.match(description, /Porteiro do projeto cv-adapter/);
  assert.match(rules, /`\/home\/ubuntu\/temp\/cv-adapter`/);
  assert.match(rules, /`antigravity` \/ `gemini-4-neon`, opções `\{"thought_level":"high"\}`/);
  assert.match(rules, /runtimeMode: "full-access"/);
  assert.match(rules, /timeoutMs: 40000/);
  assert.doesNotMatch(rules, /\{\{[A-Z_]+\}\}/);
  assert.doesNotMatch(rules + description, /Guilherme/);
});

test("without a configured model the porter asks instead of guessing", async () => {
  const dir = await fresh("agent-kit-porter2-");
  await installOpenBot(TEMPLATES_DIR, dir);
  const rules = await readFile(join(dir, ".agent-kit", "openbot", "porteiro", "AGENTS.md"), "utf8");
  assert.match(rules, /não configurado no projeto/);
  assert.ok(rules.includes(dir));
});
