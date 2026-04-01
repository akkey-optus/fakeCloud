import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

import { STATE_ROOT } from "../src/config.js";
import { applyProposal, createProposal, rollbackLatest } from "../src/proposals.js";
import { AppStore } from "../src/store.js";
import { readTextFile } from "../src/utils.js";

const fixtureRoot = path.resolve("tests/fixtures/demo_workspace");

test.beforeEach(async () => {
  await fs.rm(STATE_ROOT, { recursive: true, force: true });
  await fs.writeFile(path.join(fixtureRoot, "notes.txt"), "initial\n", "utf8").catch(() => undefined);
});

test("proposal apply writes changes only after apply and rollback restores bytes", async () => {
  const store = new AppStore();
  await store.initialize();
  await store.setWorkspaceRoot(fixtureRoot);

  const original = await readTextFile(fixtureRoot, "src/index.ts");
  const proposal = await createProposal(
    fixtureRoot,
    {
      summary: "Update greeting",
      reason: "Adjust welcome text",
      operations: [
        {
          type: "update",
          path: "src/index.ts",
          content: original.replace("hello fake-cloude", "hello patched fake-cloude")
        }
      ]
    },
    "Updating greeting",
    store
  );

  const beforeApply = await readTextFile(fixtureRoot, "src/index.ts");
  assert.equal(beforeApply, original);

  await applyProposal(fixtureRoot, proposal.id, store);
  const afterApply = await readTextFile(fixtureRoot, "src/index.ts");
  assert.match(afterApply, /patched/);

  await rollbackLatest(fixtureRoot, store);
  const afterRollback = await readTextFile(fixtureRoot, "src/index.ts");
  assert.equal(afterRollback, original);
});
