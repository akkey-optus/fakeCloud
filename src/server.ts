import express from "express";
import path from "node:path";

import { DEFAULT_PORT, PUBLIC_ROOT } from "./config.js";
import { runCommand } from "./commands.js";
import { generateAssistantResponse } from "./model.js";
import { applyProposal, createProposal, rejectProposal, rollbackLatest } from "./proposals.js";
import { AppStore } from "./store.js";
import type { ProviderConfig, TaskEvent } from "./types.js";
import {
  listWorkspaceTree,
  makeId,
  readTextFile,
  resolveWorkspaceRoot,
  searchWorkspace,
  WorkspaceError
} from "./utils.js";

const app = express();
const store = new AppStore();

function getWorkspaceRoot(): string {
  const root = store.getState().workspaceRoot;
  if (!root) {
    throw new WorkspaceError("WORKSPACE_NOT_SELECTED", "Select a workspace first.");
  }
  return root;
}

function taskEvent(type: TaskEvent["type"], title: string, detail: string): TaskEvent {
  return {
    id: makeId("event"),
    type,
    timestamp: new Date().toISOString(),
    status: "success",
    title,
    detail
  };
}

async function buildContext(root: string, selectedPaths: string[]): Promise<string> {
  const tree = await listWorkspaceTree(root);
  const selectedContents: string[] = [];
  for (const selectedPath of selectedPaths.slice(0, 5)) {
    const content = await readTextFile(root, selectedPath);
    selectedContents.push(`FILE: ${selectedPath}\n${content.slice(0, 12_000)}`);
  }
  return [
    `Workspace root: ${root}`,
    `Tree: ${JSON.stringify(tree).slice(0, 12_000)}`,
    ...selectedContents
  ].join("\n\n");
}

function respondError(error: unknown, response: express.Response): void {
  if (error instanceof WorkspaceError) {
    response.status(400).json({ error: error.code, message: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : "Unknown server error";
  response.status(500).json({ error: "INTERNAL_SERVER_ERROR", message });
}

app.use(express.json({ limit: "2mb" }));

app.get("/api/status", (_request, response) => {
  response.json(store.getState());
});

app.post("/api/workspace/open", async (request, response) => {
  try {
    const root = await resolveWorkspaceRoot(String(request.body.path ?? ""));
    await store.setWorkspaceRoot(root);
    await store.addEvent(taskEvent("workspace_opened", "Workspace opened", root));
    response.json({ workspaceRoot: root });
  } catch (error) {
    respondError(error, response);
  }
});

app.get("/api/workspace/tree", async (_request, response) => {
  try {
    const root = getWorkspaceRoot();
    response.json({ tree: await listWorkspaceTree(root) });
  } catch (error) {
    respondError(error, response);
  }
});

app.get("/api/files/content", async (request, response) => {
  try {
    const root = getWorkspaceRoot();
    const filePath = String(request.query.path ?? "");
    const content = await readTextFile(root, filePath);
    await store.addEvent(taskEvent("file_read", "File viewed", filePath));
    response.json({ path: filePath, content });
  } catch (error) {
    respondError(error, response);
  }
});

app.get("/api/files/search", async (request, response) => {
  try {
    const root = getWorkspaceRoot();
    const query = String(request.query.q ?? "");
    const results = await searchWorkspace(root, query);
    await store.addEvent(taskEvent("search_run", "Search executed", query));
    response.json({ query, results });
  } catch (error) {
    respondError(error, response);
  }
});

app.post("/api/chat", async (request, response) => {
  try {
    const root = getWorkspaceRoot();
    const prompt = String(request.body.prompt ?? "").trim();
    const provider = request.body.provider as ProviderConfig | undefined;
    const selectedPaths = Array.isArray(request.body.selectedPaths)
      ? request.body.selectedPaths.filter((value: unknown): value is string => typeof value === "string")
      : [];

    if (!prompt) {
      throw new WorkspaceError("PROMPT_REQUIRED", "Prompt cannot be empty.");
    }
    if (!provider?.type) {
      throw new WorkspaceError("MODEL_CONFIG_INVALID", "Provider type is required.");
    }

    const modelResponse = await generateAssistantResponse(provider, prompt, await buildContext(root, selectedPaths));
    const proposal = modelResponse.proposal
      ? await createProposal(root, modelResponse.proposal, modelResponse.message, store)
      : null;
    response.json({ message: modelResponse.message, proposal });
  } catch (error) {
    respondError(error, response);
  }
});

app.post("/api/proposals/:proposalId/apply", async (request, response) => {
  try {
    const root = getWorkspaceRoot();
    const confirmed = Boolean(request.body.confirmed);
    if (!confirmed) {
      throw new WorkspaceError("WRITE_CONFIRMATION_REQUIRED", "Manual confirmation is required before applying changes.");
    }
    const proposal = await applyProposal(root, request.params.proposalId, store);
    response.json({ proposal });
  } catch (error) {
    respondError(error, response);
  }
});

app.post("/api/proposals/:proposalId/reject", async (request, response) => {
  try {
    const proposal = await rejectProposal(request.params.proposalId, store);
    response.json({ proposal });
  } catch (error) {
    respondError(error, response);
  }
});

app.post("/api/rollback/last", async (_request, response) => {
  try {
    const root = getWorkspaceRoot();
    const proposal = await rollbackLatest(root, store);
    response.json({ proposal });
  } catch (error) {
    respondError(error, response);
  }
});

app.post("/api/commands/run", async (request, response) => {
  try {
    const root = getWorkspaceRoot();
    const command = String(request.body.command ?? "");
    const confirmed = Boolean(request.body.confirmed);
    const result = await runCommand(root, command, confirmed, store);
    response.json(result);
  } catch (error) {
    respondError(error, response);
  }
});

app.get("/api/tasks", (_request, response) => {
  response.json({ events: store.getState().events, proposals: store.getState().proposals });
});

app.use(express.static(PUBLIC_ROOT));
app.get("*", (_request, response) => {
  response.sendFile(path.join(PUBLIC_ROOT, "index.html"));
});

async function start(): Promise<void> {
  await store.initialize();
  app.listen(DEFAULT_PORT, "127.0.0.1", () => {
    console.log(`fake-cloude is running at http://127.0.0.1:${DEFAULT_PORT}`);
  });
}

start().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
