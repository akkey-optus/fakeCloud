import { spawn } from "node:child_process";

import { AppStore } from "./store.js";
import type { CommandValidation, TaskEvent } from "./types.js";
import { makeId, parseShellLikeCommand, WorkspaceError } from "./utils.js";

function buildEvent(type: TaskEvent["type"], title: string, detail: string, status: TaskEvent["status"]): TaskEvent {
  return {
    id: makeId("event"),
    type,
    timestamp: new Date().toISOString(),
    status,
    title,
    detail
  };
}

function startsWithArgs(args: string[], prefix: string[]): boolean {
  return prefix.every((part, index) => args[index] === part);
}

export function validateCommand(input: string): CommandValidation {
  const [command, ...args] = parseShellLikeCommand(input);
  const asFull = [command, ...args];

  if (command === "npm" && startsWithArgs(args, ["run", "build"])) {
    return { command, args, risk: "low", reason: "Run project build" };
  }
  if (command === "npm" && args[0] === "test") {
    return { command, args, risk: "low", reason: "Run project test suite" };
  }
  if (command === "npm" && startsWithArgs(args, ["run", "check"])) {
    return { command, args, risk: "low", reason: "Run project type checks" };
  }
  if (command === "npm" && startsWithArgs(args, ["run", "dev"])) {
    return { command, args, risk: "high", reason: "Start local development server" };
  }
  if (command === "npm" && args[0] === "install") {
    return { command, args, risk: "high", reason: "Install dependencies" };
  }
  if (command === "pytest") {
    return { command, args, risk: "low", reason: "Run Python tests" };
  }
  if (command === "uvicorn") {
    return { command, args, risk: "high", reason: "Start Python application server" };
  }
  if (command === "docker" && startsWithArgs(args, ["compose", "up"])) {
    return { command, args, risk: "high", reason: "Start Docker Compose stack" };
  }

  throw new WorkspaceError("COMMAND_NOT_ALLOWED", `Command is not allowlisted: ${asFull.join(" ")}`);
}

export async function runCommand(
  workspaceRoot: string,
  input: string,
  confirmed: boolean,
  store: AppStore
): Promise<{ stdout: string; stderr: string; exitCode: number | null; validation: CommandValidation }> {
  const validation = validateCommand(input);
  if (validation.risk === "high" && !confirmed) {
    throw new WorkspaceError("COMMAND_CONFIRMATION_REQUIRED", `High-risk command requires confirmation: ${input}`);
  }

  await store.addEvent(buildEvent("command_started", "Command started", input, "pending"));

  const stdoutParts: string[] = [];
  const stderrParts: string[] = [];
  const child = spawn(validation.command, validation.args, {
    cwd: workspaceRoot,
    shell: false,
    env: process.env
  });

  child.stdout.on("data", (chunk) => {
    stdoutParts.push(String(chunk));
  });
  child.stderr.on("data", (chunk) => {
    stderrParts.push(String(chunk));
  });

  const exitCode = await new Promise<number | null>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      child.kill();
      reject(new WorkspaceError("COMMAND_TIMEOUT", `Command timed out: ${input}`));
    }, 60_000);

    child.on("error", (error) => {
      clearTimeout(timeoutId);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timeoutId);
      resolve(code);
    });
  });

  const stdout = stdoutParts.join("");
  const stderr = stderrParts.join("");
  const status = exitCode === 0 ? "success" : "error";
  await store.addEvent(
    buildEvent(
      exitCode === 0 ? "command_finished" : "command_failed",
      exitCode === 0 ? "Command finished" : "Command failed",
      `${input}\nexit=${exitCode ?? -1}`,
      status
    )
  );

  return {
    stdout,
    stderr,
    exitCode,
    validation
  };
}
