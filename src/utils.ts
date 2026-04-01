import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { MAX_FILE_SIZE_BYTES } from "./config.js";
import type { FileTreeNode, SearchResult } from "./types.js";

const ALLOWED_EXTENSIONS = new Set([
  ".py",
  ".js",
  ".ts",
  ".tsx",
  ".json",
  ".md",
  ".yml",
  ".yaml",
  ".log"
]);

const IGNORED_DIRECTORIES = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".fake-cloude-state"
]);

export class WorkspaceError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export async function ensureDirectory(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function resolveWorkspaceRoot(rootPath: string): Promise<string> {
  const absolute = path.resolve(rootPath);
  let realRoot: string;
  try {
    realRoot = await fs.realpath(absolute);
  } catch {
    throw new WorkspaceError("WORKSPACE_NOT_FOUND", `Workspace does not exist: ${rootPath}`);
  }

  const stat = await fs.stat(realRoot);
  if (!stat.isDirectory()) {
    throw new WorkspaceError("WORKSPACE_NOT_DIRECTORY", `Workspace is not a directory: ${rootPath}`);
  }
  return realRoot;
}

export function isAllowedTextFile(filePath: string): boolean {
  return ALLOWED_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

export async function resolveWorkspacePath(workspaceRoot: string, relativePath: string): Promise<string> {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const candidate = path.resolve(workspaceRoot, normalized);
  const rootPrefix = workspaceRoot.endsWith(path.sep) ? workspaceRoot : `${workspaceRoot}${path.sep}`;

  if (candidate !== workspaceRoot && !candidate.startsWith(rootPrefix)) {
    throw new WorkspaceError("PATH_OUTSIDE_WORKSPACE", `Path escapes workspace: ${relativePath}`);
  }

  if (await fileExists(candidate)) {
    const realTarget = await fs.realpath(candidate);
    if (realTarget !== workspaceRoot && !realTarget.startsWith(rootPrefix)) {
      throw new WorkspaceError("PATH_OUTSIDE_WORKSPACE", `Path escapes workspace: ${relativePath}`);
    }
    return realTarget;
  }

  const parent = path.dirname(candidate);
  let realParent: string;
  try {
    realParent = await fs.realpath(parent);
  } catch {
    throw new WorkspaceError("PATH_OUTSIDE_WORKSPACE", `Path is not available: ${relativePath}`);
  }

  const resolved = path.join(realParent, path.basename(candidate));
  if (resolved !== workspaceRoot && !resolved.startsWith(rootPrefix)) {
    throw new WorkspaceError("PATH_OUTSIDE_WORKSPACE", `Path escapes workspace: ${relativePath}`);
  }
  return resolved;
}

export async function readTextFile(workspaceRoot: string, relativePath: string): Promise<string> {
  const resolved = await resolveWorkspacePath(workspaceRoot, relativePath);
  if (!isAllowedTextFile(resolved)) {
    throw new WorkspaceError("FILE_TYPE_NOT_ALLOWED", `File type is not allowed: ${relativePath}`);
  }

  const stats = await fs.stat(resolved);
  if (!stats.isFile()) {
    throw new WorkspaceError("FILE_NOT_FOUND", `File not found: ${relativePath}`);
  }
  if (stats.size > MAX_FILE_SIZE_BYTES) {
    throw new WorkspaceError("FILE_TOO_LARGE", `File exceeds limit: ${relativePath}`);
  }
  return await fs.readFile(resolved, "utf8");
}

export async function writeTextFileAtomic(destinationPath: string, content: string): Promise<void> {
  await ensureDirectory(path.dirname(destinationPath));
  const tempPath = `${destinationPath}.${Date.now()}.tmp`;
  await fs.writeFile(tempPath, content, "utf8");
  await fs.rename(tempPath, destinationPath);
}

async function buildTreeInternal(workspaceRoot: string, currentDir: string): Promise<FileTreeNode[]> {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  const nodes: FileTreeNode[] = [];

  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.isDirectory() && IGNORED_DIRECTORIES.has(entry.name)) {
      continue;
    }

    const absolutePath = path.join(currentDir, entry.name);
    const relativePath = path.relative(workspaceRoot, absolutePath).replace(/\\/g, "/");

    if (entry.isDirectory()) {
      const children = await buildTreeInternal(workspaceRoot, absolutePath);
      if (children.length > 0) {
        nodes.push({
          name: entry.name,
          path: relativePath,
          type: "directory",
          children
        });
      }
      continue;
    }

    if (entry.isFile() && isAllowedTextFile(absolutePath)) {
      nodes.push({
        name: entry.name,
        path: relativePath,
        type: "file"
      });
    }
  }

  return nodes;
}

export async function listWorkspaceTree(workspaceRoot: string): Promise<FileTreeNode[]> {
  return await buildTreeInternal(workspaceRoot, workspaceRoot);
}

export async function searchWorkspace(workspaceRoot: string, query: string): Promise<SearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const results: SearchResult[] = [];
  const tree = await listWorkspaceTree(workspaceRoot);
  const stack = [...tree];

  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) {
      continue;
    }
    if (node.type === "directory") {
      stack.push(...(node.children ?? []));
      continue;
    }

    const content = await readTextFile(workspaceRoot, node.path);
    const lines = content.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (line.toLowerCase().includes(trimmed.toLowerCase())) {
        results.push({
          path: node.path,
          lineNumber: index + 1,
          line: line.slice(0, 300)
        });
      }
    });
  }

  return results.slice(0, 200);
}

export function parseShellLikeCommand(input: string): string[] {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new WorkspaceError("COMMAND_EMPTY", "Command cannot be empty.");
  }
  if (/[;&|><`$]/.test(trimmed)) {
    throw new WorkspaceError("COMMAND_NOT_ALLOWED", "Shell metacharacters are not allowed.");
  }
  return trimmed.split(/\s+/);
}
