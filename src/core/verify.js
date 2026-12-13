import { spawn } from "node:child_process";

const OUTPUT_TAIL = 4000;

export function runCommand(command, { cwd, timeoutSeconds = 900, env } = {}) {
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
const WINDOWS_NOT_FOUND = /'([^']+)' is not recognized as an internal or external command/;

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
