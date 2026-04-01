import fs from "node:fs/promises";
import path from "node:path";

import { BACKUP_ROOT, STATE_FILE, STATE_ROOT } from "./config.js";
import { ensureDirectory } from "./utils.js";
import type { AppState, ChangeProposal, ProposalBackup, TaskEvent } from "./types.js";

const DEFAULT_STATE: AppState = {
  workspaceRoot: null,
  proposals: [],
  events: [],
  latestAppliedProposalId: null
};

export class AppStore {
  private state: AppState = { ...DEFAULT_STATE };

  async initialize(): Promise<void> {
    await ensureDirectory(STATE_ROOT);
    await ensureDirectory(BACKUP_ROOT);
    try {
      const raw = await fs.readFile(STATE_FILE, "utf8");
      this.state = JSON.parse(raw) as AppState;
    } catch {
      await this.persist();
    }
  }

  getState(): AppState {
    return structuredClone(this.state);
  }

  async setWorkspaceRoot(workspaceRoot: string): Promise<void> {
    this.state.workspaceRoot = workspaceRoot;
    await this.persist();
  }

  async addProposal(proposal: ChangeProposal): Promise<void> {
    this.state.proposals.unshift(proposal);
    await this.persist();
  }

  async updateProposal(proposal: ChangeProposal): Promise<void> {
    const index = this.state.proposals.findIndex((item) => item.id === proposal.id);
    if (index >= 0) {
      this.state.proposals[index] = proposal;
      await this.persist();
    }
  }

  async setLatestAppliedProposalId(proposalId: string | null): Promise<void> {
    this.state.latestAppliedProposalId = proposalId;
    await this.persist();
  }

  async addEvent(event: TaskEvent): Promise<void> {
    this.state.events.unshift(event);
    this.state.events = this.state.events.slice(0, 500);
    await this.persist();
  }

  findProposal(proposalId: string): ChangeProposal | undefined {
    return this.state.proposals.find((proposal) => proposal.id === proposalId);
  }

  async saveBackup(backup: ProposalBackup): Promise<string> {
    const backupPath = path.join(BACKUP_ROOT, `${backup.proposalId}.json`);
    await fs.writeFile(backupPath, JSON.stringify(backup, null, 2), "utf8");
    return backupPath;
  }

  async loadBackup(proposalId: string): Promise<ProposalBackup> {
    const backupPath = path.join(BACKUP_ROOT, `${proposalId}.json`);
    const raw = await fs.readFile(backupPath, "utf8");
    return JSON.parse(raw) as ProposalBackup;
  }

  private async persist(): Promise<void> {
    await fs.writeFile(STATE_FILE, JSON.stringify(this.state, null, 2), "utf8");
  }
}
