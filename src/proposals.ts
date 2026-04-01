import fs from "node:fs/promises";

import { createTwoFilesPatch } from "diff";

import { AppStore } from "./store.js";
import type {
  AssistantProposalDraft,
  BackupEntry,
  ChangeProposal,
  ProposalBackup,
  ProposalOperation,
  ProposalOperationType,
  TaskEvent
} from "./types.js";
import {
  fileExists,
  makeId,
  readTextFile,
  resolveWorkspacePath,
  sha256,
  WorkspaceError,
  writeTextFileAtomic
} from "./utils.js";

function event(type: TaskEvent["type"], title: string, detail: string, status: TaskEvent["status"]): TaskEvent {
  return {
    id: makeId("event"),
    type,
    timestamp: new Date().toISOString(),
    status,
    title,
    detail
  };
}

async function loadCurrentContent(workspaceRoot: string, operation: ProposalOperation): Promise<string> {
  if (operation.type === "create") {
    return "";
  }
  return await readTextFile(workspaceRoot, operation.path);
}

function normalizeDraft(draft: AssistantProposalDraft): AssistantProposalDraft {
  return {
    summary: draft.summary.trim() || "Proposed file changes",
    reason: draft.reason.trim() || "Requested update",
    operations: draft.operations,
    commands: draft.commands ?? []
  };
}

export async function createProposal(
  workspaceRoot: string,
  draftInput: AssistantProposalDraft,
  message: string,
  store: AppStore
): Promise<ChangeProposal> {
  const draft = normalizeDraft(draftInput);
  if (draft.operations.length === 0) {
    throw new WorkspaceError("PROPOSAL_EMPTY", "Proposal does not contain file changes.");
  }

  const diffs = [] as ChangeProposal["diffs"];
  const originalHashes: Record<string, string | null> = {};

  for (const operation of draft.operations) {
    const beforeContent = await loadCurrentContent(workspaceRoot, operation);
    const afterContent = operation.type === "delete" ? "" : operation.content ?? "";
    diffs.push({
      path: operation.path,
      type: operation.type,
      diff: createTwoFilesPatch(operation.path, operation.path, beforeContent, afterContent, "before", "after")
    });
    originalHashes[operation.path] = operation.type === "create" ? null : sha256(beforeContent);
  }

  const proposal: ChangeProposal = {
    id: makeId("proposal"),
    createdAt: new Date().toISOString(),
    status: "proposed",
    summary: draft.summary,
    reason: draft.reason,
    message,
    operations: draft.operations,
    diffs,
    commandSuggestions: draft.commands ?? [],
    originalHashes
  };

  await store.addProposal(proposal);
  await store.addEvent(event("proposal_created", "Proposal created", proposal.summary, "success"));
  return proposal;
}

async function restoreBackup(workspaceRoot: string, backup: ProposalBackup): Promise<void> {
  for (const entry of backup.entries) {
    const resolved = await resolveWorkspacePath(workspaceRoot, entry.path);
    if (!entry.existed) {
      if (await fileExists(resolved)) {
        await fs.rm(resolved, { force: true });
      }
      continue;
    }
    await writeTextFileAtomic(resolved, entry.content);
  }
}

export async function applyProposal(workspaceRoot: string, proposalId: string, store: AppStore): Promise<ChangeProposal> {
  const proposal = store.findProposal(proposalId);
  if (!proposal) {
    throw new WorkspaceError("PROPOSAL_NOT_FOUND", `Proposal not found: ${proposalId}`);
  }
  if (proposal.status !== "proposed") {
    throw new WorkspaceError("PROPOSAL_NOT_APPLICABLE", `Proposal is already ${proposal.status}.`);
  }

  const backupEntries: BackupEntry[] = [];
  for (const operation of proposal.operations) {
    const resolved = await resolveWorkspacePath(workspaceRoot, operation.path);
    const exists = await fileExists(resolved);

    if (operation.type === "create") {
      if (exists) {
        throw new WorkspaceError("FILE_ALREADY_EXISTS", `File already exists: ${operation.path}`);
      }
      backupEntries.push({ path: operation.path, existed: false, content: "" });
      continue;
    }

    if (!exists) {
      throw new WorkspaceError("FILE_NOT_FOUND", `File not found: ${operation.path}`);
    }
    const beforeContent = await fs.readFile(resolved, "utf8");
    const expectedHash = proposal.originalHashes[operation.path];
    if (expectedHash && sha256(beforeContent) !== expectedHash) {
      throw new WorkspaceError("FILE_CHANGED_SINCE_PROPOSAL", `File changed since proposal was created: ${operation.path}`);
    }
    backupEntries.push({ path: operation.path, existed: true, content: beforeContent });
  }

  const backup: ProposalBackup = {
    proposalId: proposal.id,
    createdAt: new Date().toISOString(),
    entries: backupEntries
  };
  const backupFile = await store.saveBackup(backup);

  try {
    for (const operation of proposal.operations) {
      const resolved = await resolveWorkspacePath(workspaceRoot, operation.path);
      if (operation.type === "delete") {
        await fs.rm(resolved, { force: true });
        continue;
      }
      await writeTextFileAtomic(resolved, operation.content ?? "");
    }
  } catch (error) {
    await restoreBackup(workspaceRoot, backup);
    proposal.status = "failed";
    proposal.backupFile = backupFile;
    await store.updateProposal(proposal);
    throw error;
  }

  proposal.status = "applied";
  proposal.backupFile = backupFile;
  await store.updateProposal(proposal);
  await store.setLatestAppliedProposalId(proposal.id);
  await store.addEvent(event("patch_applied", "Patch applied", proposal.summary, "success"));
  return proposal;
}

export async function rejectProposal(proposalId: string, store: AppStore): Promise<ChangeProposal> {
  const proposal = store.findProposal(proposalId);
  if (!proposal) {
    throw new WorkspaceError("PROPOSAL_NOT_FOUND", `Proposal not found: ${proposalId}`);
  }
  proposal.status = "rejected";
  await store.updateProposal(proposal);
  await store.addEvent(event("proposal_rejected", "Proposal rejected", proposal.summary, "success"));
  return proposal;
}

export async function rollbackLatest(workspaceRoot: string, store: AppStore): Promise<ChangeProposal> {
  const state = store.getState();
  const proposalId = state.latestAppliedProposalId;
  if (!proposalId) {
    throw new WorkspaceError("ROLLBACK_NOT_AVAILABLE", "No applied proposal is available to roll back.");
  }

  const proposal = store.findProposal(proposalId);
  if (!proposal || proposal.status !== "applied") {
    throw new WorkspaceError("ROLLBACK_NOT_AVAILABLE", "Latest applied proposal is missing.");
  }

  const backup = await store.loadBackup(proposalId);
  await restoreBackup(workspaceRoot, backup);

  proposal.status = "rolled_back";
  await store.updateProposal(proposal);
  await store.setLatestAppliedProposalId(null);
  await store.addEvent(event("rollback_completed", "Rollback completed", proposal.summary, "success"));
  return proposal;
}
