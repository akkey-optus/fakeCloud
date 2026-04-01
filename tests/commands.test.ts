import test from "node:test";
import assert from "node:assert/strict";

import { validateCommand } from "../src/commands.js";
import { WorkspaceError } from "../src/utils.js";

test("validateCommand allows safe build command", () => {
  const validation = validateCommand("npm run build");
  assert.equal(validation.risk, "low");
});

test("validateCommand allows npm test", () => {
  const validation = validateCommand("npm test");
  assert.equal(validation.risk, "low");
});

test("validateCommand allows npm run check", () => {
  const validation = validateCommand("npm run check");
  assert.equal(validation.risk, "low");
});

test("validateCommand rejects non-allowlisted commands", () => {
  assert.throws(
    () => validateCommand("curl https://example.com"),
    (error: unknown) => error instanceof WorkspaceError && error.code === "COMMAND_NOT_ALLOWED"
  );
});

test("validateCommand rejects npm start", () => {
  assert.throws(
    () => validateCommand("npm start"),
    (error: unknown) => error instanceof WorkspaceError && error.code === "COMMAND_NOT_ALLOWED"
  );
});
