import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import { listWorkspaceTree, readTextFile, resolveWorkspaceRoot, searchWorkspace, WorkspaceError } from "../src/utils.js";

const fixtureRoot = path.resolve("tests/fixtures/demo_workspace");

test("resolveWorkspaceRoot returns the real fixture path", async () => {
  const resolved = await resolveWorkspaceRoot(fixtureRoot);
  assert.equal(resolved, fixtureRoot);
});

test("readTextFile reads allowed files inside the workspace", async () => {
  const content = await readTextFile(fixtureRoot, "src/index.ts");
  assert.match(content, /hello fake-cloude/i);
});

test("readTextFile rejects path traversal", async () => {
  await assert.rejects(
    () => readTextFile(fixtureRoot, "../package.json"),
    (error: unknown) => error instanceof WorkspaceError && error.code === "PATH_OUTSIDE_WORKSPACE"
  );
});

test("readTextFile rejects absolute paths outside the workspace", async () => {
  const outsidePath = path.resolve("package.json");
  await assert.rejects(
    () => readTextFile(fixtureRoot, outsidePath),
    (error: unknown) => error instanceof WorkspaceError && error.code === "PATH_OUTSIDE_WORKSPACE"
  );
});

test("listWorkspaceTree includes allowed files only", async () => {
  const tree = await listWorkspaceTree(fixtureRoot);
  const flattened = JSON.stringify(tree);
  assert.match(flattened, /src\/index.ts/);
  assert.doesNotMatch(flattened, /secret.bin/);
});

test("searchWorkspace returns matching lines", async () => {
  const results = await searchWorkspace(fixtureRoot, "TODO_FIXME");
  assert.equal(results.length > 0, true);
  assert.equal(results[0]?.path, "app/main.py");
});
