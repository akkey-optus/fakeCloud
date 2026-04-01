export type ProviderType = "mock" | "openai-compatible" | "ollama";

export interface ProviderConfig {
  type: ProviderType;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: FileTreeNode[];
}

export interface SearchResult {
  path: string;
  lineNumber: number;
  line: string;
}

export type ProposalOperationType = "create" | "update" | "delete";

export interface ProposalOperation {
  type: ProposalOperationType;
  path: string;
  content?: string;
}

export interface ProposalDiff {
  path: string;
  type: ProposalOperationType;
  diff: string;
}

export type ProposalStatus = "proposed" | "applied" | "rejected" | "rolled_back" | "failed";

export interface ChangeProposal {
  id: string;
  createdAt: string;
  status: ProposalStatus;
  summary: string;
  reason: string;
  message: string;
  operations: ProposalOperation[];
  diffs: ProposalDiff[];
  commandSuggestions: string[];
  originalHashes: Record<string, string | null>;
  backupFile?: string;
}

export interface BackupEntry {
  path: string;
  existed: boolean;
  content: string;
}

export interface ProposalBackup {
  proposalId: string;
  createdAt: string;
  entries: BackupEntry[];
}

export type TaskEventType =
  | "workspace_opened"
  | "file_read"
  | "search_run"
  | "proposal_created"
  | "proposal_rejected"
  | "patch_applied"
  | "rollback_completed"
  | "command_started"
  | "command_finished"
  | "command_failed";

export interface TaskEvent {
  id: string;
  type: TaskEventType;
  timestamp: string;
  status: "success" | "pending" | "error";
  title: string;
  detail: string;
  meta?: Record<string, string | number | boolean | null>;
}

export interface AppState {
  workspaceRoot: string | null;
  proposals: ChangeProposal[];
  events: TaskEvent[];
  latestAppliedProposalId: string | null;
}

export interface AssistantProposalDraft {
  summary: string;
  reason: string;
  operations: ProposalOperation[];
  commands?: string[];
}

export interface AssistantModelResponse {
  message: string;
  proposal: AssistantProposalDraft | null;
}

export interface CommandValidation {
  command: string;
  args: string[];
  risk: "low" | "high";
  reason: string;
}
