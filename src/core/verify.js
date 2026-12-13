import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { delimiter, isAbsolute, join, resolve as resolvePath } from "node:path";

const OUTPUT_TAIL = 4000;

export function runCommand(command, { cwd, timeoutSeconds = 900, env } = {}) {
  const missing = missingProgram(command, { cwd, env: env || process.env });
  if (missing) {
    return Promise.resolve({
      command,
      exitCode: null,
      passed: false,
      timedOut: false,
      durationMs: 0,
      output: `not run: "${missing}" was not found on PATH`,
      environmentError: { kind: "command-not-found", missing },
    });
  }
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, { cwd, shell: true, env: env || process.env, windowsHide: true });
    let output = "";
    let timedOut = false;
    const keep = (chunk) => {
      output = (output + chunk.toString()).slice(-OUTPUT_TAIL * 2);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutSeconds * 1000);
    const finish = (exitCode, error) => {
      clearTimeout(timer);
      const text = (error ? `${error.message}\n` : "") + output.slice(-OUTPUT_TAIL);
      const code = timedOut ? null : exitCode;
      const environment = !timedOut && environmentProblem(code, text, error);
      resolve({
        command,
        exitCode: code,
        passed: !timedOut && exitCode === 0,
        timedOut,
        durationMs: Date.now() - started,
        output: text,
        ...(environment ? { environmentError: environment } : {}),
      });
    };
    child.on("error", (error) => finish(null, error));
    child.on("close", (code) => finish(code));
  });
}

// A check that cannot start (the command or the shell is missing) says nothing about the code:
// it is an environment problem the coordinator fixes before verifying again.
// POSIX shells exit 127 for "command not found"; cmd.exe exits 9009 / prints "is not recognized".
const NOT_FOUND = /(?:^|[\s:])([\w@./+-]+): (?:command )?not found\s*$/m;
// cmd.exe exits 1 (not 9009) under `cmd /c` and its message is localized, so on Windows the
// reliable signal is the PATH lookup in missingProgram; these patterns are a second line.
const WINDOWS_NOT_FOUND = /'([^']+)' (?:is not recognized as an internal or external command|não é reconhecido como um comando interno|no se reconoce como un comando interno)/;

// Shell words that are not programs on PATH: never reported as missing.
const SHELL_WORDS = new Set([
  "cd", "echo", "set", "export", "test", "[", "true", "false", "exit", "exec", "env", "source", ".",
  "if", "for", "while", "call", "start", "type", "dir", "copy", "del", "rem", "pushd", "popd", "time", "command",
]);

// The first program of a check, resolved the way the shell would. Returns its name when it is not
// on PATH (and not a path that exists), or null when it is found or cannot be judged safely.
export function missingProgram(command, { cwd = process.cwd(), env = process.env, platform = process.platform } = {}) {
  const words = String(command).trim().split(/\s+/);
  let index = 0;
  while (index < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[index])) index += 1;
  let name = (words[index] || "").replace(/^["']|["']$/g, "");
  if (!name || /[$`(){}<>|&;*?%!]/.test(name) || SHELL_WORDS.has(name.toLowerCase())) return null;
  const isFile = (path) => {
    try {
      return statSync(path).isFile();
    } catch {
      return false;
    }
  };
  const extensions = platform === "win32"
    ? ["", ...String(envValue(env, "PATHEXT") || ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean)]
    : [""];
  const candidates = (base) => extensions.flatMap((ext) => [base + ext, base + ext.toLowerCase()]);
  if (name.includes("/") || name.includes("\\")) {
    const base = isAbsolute(name) ? name : resolvePath(cwd || ".", name);
    return candidates(base).some(isFile) ? null : name;
  }
  const dirs = String(envValue(env, "PATH") || "").split(platform === "win32" ? ";" : delimiter).filter(Boolean);
  if (platform === "win32") dirs.unshift(cwd || ".");
  if (!dirs.length) return null;
  return dirs.some((dir) => candidates(join(dir, name)).some(isFile)) ? null : name;
}

function envValue(env, key) {
  const found = Object.keys(env || {}).find((name) => name.toUpperCase() === key);
  return found ? env[found] : undefined;
}

export function environmentProblem(exitCode, output = "", error = null) {
  if (error && error.code === "ENOENT") return { kind: "shell-missing", detail: error.message };
  const windows = String(output).match(WINDOWS_NOT_FOUND);
  if (exitCode === 127 || exitCode === 9009 || windows) {
    const posix = String(output).match(NOT_FOUND);
    const missing = posix?.[1] || windows?.[1] || null;
    return { kind: "command-not-found", missing };
  }
  return null;
}

export async function runChecks(checks, options = {}) {
  const results = [];
  for (const check of checks) {
    const result = await runCommand(check.command, {
      ...options,
      timeoutSeconds: check.timeoutSeconds || options.timeoutSeconds,
    });
    results.push({ name: check.name || check.command, required: check.required !== false, ...result });
  }
  const passed = results.every((result) => result.passed || !result.required);
  const environmentErrors = results
    .filter((result) => result.required && result.environmentError)
    .map((result) => ({ name: result.name, command: result.command, ...result.environmentError }));
  return { passed, skipped: results.length === 0, results, ...(environmentErrors.length ? { environmentErrors } : {}) };
}

export function taskChecks(task, config) {
  if (task.validation?.length) {
    return task.validation.map((command) => ({ name: command, command, required: true }));
  }
  return (config.checks || []).filter((check) => check.perTask);
}
