const STORAGE_KEYS = {
  workspacePath: "fake-cloude.workspacePath",
  provider: "fake-cloude.provider"
};

const elements = {
  appShell: document.querySelector(".app-shell"),
  workspaceStateBadge: document.getElementById("workspace-state-badge"),
  refreshButton: document.getElementById("refresh-button"),
  viewSwitchButtons: Array.from(document.querySelectorAll("[data-view-target]")),
  workbenchView: document.getElementById("workbench-view"),
  activityView: document.getElementById("activity-view"),
  mobilePanelButtons: Array.from(document.querySelectorAll("[data-panel-target]")),
  noticeBanner: document.getElementById("notice-banner"),
  workspaceForm: document.getElementById("workspace-form"),
  workspacePathInput: document.getElementById("workspace-path-input"),
  workspaceSubmitButton: document.getElementById("workspace-submit-button"),
  workspaceRootPill: document.getElementById("workspace-root-pill"),
  workspaceFeedback: document.getElementById("workspace-feedback"),
  providerTypeSelect: document.getElementById("provider-type-select"),
  providerBaseUrlInput: document.getElementById("provider-base-url-input"),
  providerModelInput: document.getElementById("provider-model-input"),
  providerApiKeyInput: document.getElementById("provider-api-key-input"),
  selectedPathCount: document.getElementById("selected-path-count"),
  clearContextButton: document.getElementById("clear-context-button"),
  selectedContextList: document.getElementById("selected-context-list"),
  searchForm: document.getElementById("search-form"),
  searchInput: document.getElementById("search-input"),
  searchStatus: document.getElementById("search-status"),
  searchResults: document.getElementById("search-results"),
  treeStatus: document.getElementById("tree-status"),
  fileTree: document.getElementById("file-tree"),
  chatContextPill: document.getElementById("chat-context-pill"),
  chatThread: document.getElementById("chat-thread"),
  chatForm: document.getElementById("chat-form"),
  chatInput: document.getElementById("chat-input"),
  chatSubmitButton: document.getElementById("chat-submit-button"),
  chatStatus: document.getElementById("chat-status"),
  viewerContextButton: document.getElementById("viewer-context-button"),
  activeFilePath: document.getElementById("active-file-path"),
  fileStatus: document.getElementById("file-status"),
  fileViewer: document.getElementById("file-viewer"),
  proposalStatePill: document.getElementById("proposal-state-pill"),
  viewDiffButton: document.getElementById("view-diff-button"),
  applyButton: document.getElementById("apply-button"),
  rollbackButton: document.getElementById("rollback-button"),
  rejectButton: document.getElementById("reject-button"),
  proposalSummary: document.getElementById("proposal-summary"),
  proposalFiles: document.getElementById("proposal-files"),
  diffViewer: document.getElementById("diff-viewer"),
  commandForm: document.getElementById("command-form"),
  commandInput: document.getElementById("command-input"),
  commandConfirmCheckbox: document.getElementById("command-confirm-checkbox"),
  commandSubmitButton: document.getElementById("command-submit-button"),
  commandStatus: document.getElementById("command-status"),
  commandSuggestions: document.getElementById("command-suggestions"),
  commandHistory: document.getElementById("command-history"),
  tasksStatusPill: document.getElementById("tasks-status-pill"),
  eventsList: document.getElementById("events-list"),
  proposalHistory: document.getElementById("proposal-history")
};

const state = {
  view: "workbench",
  mobilePanel: "chat",
  workspaceRoot: null,
  latestAppliedProposalId: null,
  workspaceDraft: "",
  provider: {
    type: "mock",
    baseUrl: "",
    model: "",
    apiKey: ""
  },
  tree: [],
  treeLoading: false,
  searchQuery: "",
  searchResults: [],
  searchLoading: false,
  selectedPaths: [],
  activeFilePath: "",
  activeFileContent: "",
  activeFileLine: null,
  activeFileLoading: false,
  proposals: [],
  selectedProposalId: "",
  activeDiffPath: "",
  events: [],
  commandRuns: [],
  isRefreshing: false,
  isSendingChat: false,
  isOpeningWorkspace: false,
  isApplying: false,
  isRejecting: false,
  isRollingBack: false,
  isRunningCommand: false,
  tasksLoading: false,
  noticeTimeoutId: null,
  messages: [
    {
      id: makeLocalId("message"),
      role: "assistant",
      content:
        "Open a workspace, pin a few files for context, then ask for analysis or a change proposal. Every patch stays reviewable until you apply it manually.",
      timestamp: new Date().toISOString()
    }
  ]
};

initialize();

function initialize() {
  hydrateLocalSettings();
  bindEvents();
  renderAll();
  refreshAll({ loadTree: true }).catch((error) => {
    showNotice(getErrorMessage(error), "error");
  });
  window.setInterval(() => {
    refreshAll({ silent: true }).catch(() => {});
  }, 20000);
}

function bindEvents() {
  elements.viewSwitchButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.view = button.dataset.viewTarget || "workbench";
      renderViews();
    });
  });

  elements.mobilePanelButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.mobilePanel = button.dataset.panelTarget || "chat";
      renderViews();
    });
  });

  elements.refreshButton.addEventListener("click", async () => {
    await refreshAll({ loadTree: true });
    showNotice("Workspace state refreshed.");
  });

  elements.workspaceForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await openWorkspace();
  });

  [
    elements.providerTypeSelect,
    elements.providerBaseUrlInput,
    elements.providerModelInput,
    elements.providerApiKeyInput
  ].forEach((input) => {
    input.addEventListener("input", handleProviderFieldChange);
    input.addEventListener("change", handleProviderFieldChange);
  });

  elements.workspacePathInput.addEventListener("input", () => {
    state.workspaceDraft = elements.workspacePathInput.value;
    window.localStorage.setItem(STORAGE_KEYS.workspacePath, state.workspaceDraft);
  });

  elements.clearContextButton.addEventListener("click", () => {
    state.selectedPaths = [];
    renderContextState();
  });

  elements.searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await runSearch();
  });

  elements.chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await sendChatPrompt();
  });

  elements.viewerContextButton.addEventListener("click", () => {
    if (!state.activeFilePath) {
      return;
    }
    toggleSelectedPath(state.activeFilePath);
    renderContextState();
  });

  elements.viewDiffButton.addEventListener("click", () => {
    const proposal = getSelectedProposal();
    if (!proposal) {
      showNotice("No proposal is available to review.", "error");
      return;
    }
    state.view = "workbench";
    state.mobilePanel = "inspector";
    ensureActiveDiff(proposal);
    renderViews();
    renderProposalPanel();
    elements.diffViewer.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  elements.applyButton.addEventListener("click", async () => {
    await applySelectedProposal();
  });

  elements.rejectButton.addEventListener("click", async () => {
    await rejectSelectedProposal();
  });

  elements.rollbackButton.addEventListener("click", async () => {
    await rollbackLastChange();
  });

  elements.commandForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await runCommand();
  });

  elements.fileTree.addEventListener("click", async (event) => {
    const target = event.target.closest("button[data-action]");
    if (!target) {
      return;
    }
    const path = target.dataset.path || "";
    if (target.dataset.action === "open-file") {
      await loadFile(path);
      return;
    }
    if (target.dataset.action === "toggle-context") {
      toggleSelectedPath(path);
      renderContextState();
    }
  });

  elements.selectedContextList.addEventListener("click", (event) => {
    const target = event.target.closest("button[data-remove-path]");
    if (!target) {
      return;
    }
    state.selectedPaths = state.selectedPaths.filter((path) => path !== target.dataset.removePath);
    renderContextState();
  });

  elements.searchResults.addEventListener("click", async (event) => {
    const target = event.target.closest("button[data-result-path]");
    if (!target) {
      return;
    }
    const lineNumber = Number(target.dataset.resultLine || "0");
    await loadFile(target.dataset.resultPath || "", lineNumber || null);
  });

  elements.proposalFiles.addEventListener("click", (event) => {
    const target = event.target.closest("button[data-diff-path]");
    if (!target) {
      return;
    }
    state.activeDiffPath = target.dataset.diffPath || "";
    renderProposalPanel();
  });

  elements.commandSuggestions.addEventListener("click", (event) => {
    const target = event.target.closest("button[data-command-suggestion]");
    if (!target) {
      return;
    }
    elements.commandInput.value = target.dataset.commandSuggestion || "";
    state.view = "activity";
    renderViews();
    elements.commandInput.focus();
  });

  elements.proposalHistory.addEventListener("click", (event) => {
    const target = event.target.closest("button[data-proposal-id]");
    if (!target) {
      return;
    }
    state.selectedProposalId = target.dataset.proposalId || "";
    const proposal = getSelectedProposal();
    if (proposal) {
      ensureActiveDiff(proposal);
    }
    state.view = "workbench";
    state.mobilePanel = "inspector";
    renderAll();
  });
}

function hydrateLocalSettings() {
  const storedWorkspacePath = window.localStorage.getItem(STORAGE_KEYS.workspacePath) || "";
  state.workspaceDraft = storedWorkspacePath;
  elements.workspacePathInput.value = storedWorkspacePath;

  try {
    const storedProvider = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.provider) || "null");
    if (storedProvider && typeof storedProvider === "object") {
      state.provider = {
        type: storedProvider.type || "mock",
        baseUrl: storedProvider.baseUrl || "",
        model: storedProvider.model || "",
        apiKey: storedProvider.apiKey || ""
      };
    }
  } catch {
    state.provider = { type: "mock", baseUrl: "", model: "", apiKey: "" };
  }

  elements.providerTypeSelect.value = state.provider.type;
  elements.providerBaseUrlInput.value = state.provider.baseUrl;
  elements.providerModelInput.value = state.provider.model;
  elements.providerApiKeyInput.value = state.provider.apiKey;
}

function handleProviderFieldChange() {
  state.provider = readProviderForm();
  window.localStorage.setItem(STORAGE_KEYS.provider, JSON.stringify(state.provider));
  renderWorkspaceControls();
}

async function refreshAll(options = {}) {
  const { silent = false, loadTree = false } = options;
  state.isRefreshing = true;
  if (!silent) {
    renderWorkspaceControls();
    renderActivityPanel();
  }

  try {
    const [statusData, tasksData] = await Promise.all([fetchJson("/api/status"), fetchJson("/api/tasks")]);
    const previousRoot = state.workspaceRoot;
    state.workspaceRoot = statusData.workspaceRoot || null;
    state.latestAppliedProposalId = statusData.latestAppliedProposalId || null;
    state.proposals = Array.isArray(tasksData.proposals) ? tasksData.proposals : [];
    state.events = Array.isArray(tasksData.events) ? tasksData.events : [];
    syncSelectedProposal();

    if (state.workspaceRoot) {
      state.workspaceDraft = state.workspaceRoot;
      elements.workspacePathInput.value = state.workspaceRoot;
      window.localStorage.setItem(STORAGE_KEYS.workspacePath, state.workspaceRoot);
    }

    if (previousRoot && state.workspaceRoot && previousRoot !== state.workspaceRoot) {
      clearWorkspaceState();
    }

    if (!state.workspaceRoot) {
      clearWorkspaceState();
    } else if (loadTree || state.tree.length === 0 || previousRoot !== state.workspaceRoot) {
      await loadTreeData({ silent: true });
    }
  } finally {
    state.isRefreshing = false;
    renderAll();
  }
}

function clearWorkspaceState() {
  state.tree = [];
  state.searchResults = [];
  state.activeFilePath = "";
  state.activeFileContent = "";
  state.activeFileLine = null;
  state.selectedPaths = [];
}

async function openWorkspace() {
  const path = elements.workspacePathInput.value.trim();
  if (!path) {
    showNotice("Enter a workspace path first.", "error");
    return;
  }

  state.isOpeningWorkspace = true;
  renderWorkspaceControls();

  try {
    const data = await fetchJson("/api/workspace/open", {
      method: "POST",
      body: { path }
    });
    state.workspaceRoot = data.workspaceRoot;
    state.workspaceDraft = data.workspaceRoot;
    window.localStorage.setItem(STORAGE_KEYS.workspacePath, data.workspaceRoot);
    clearWorkspaceState();
    await refreshAll({ loadTree: true });
    showNotice(`Workspace opened: ${data.workspaceRoot}`);
  } catch (error) {
    showNotice(getErrorMessage(error), "error");
  } finally {
    state.isOpeningWorkspace = false;
    renderWorkspaceControls();
  }
}

async function loadTreeData(options = {}) {
  const { silent = false } = options;
  if (!state.workspaceRoot) {
    return;
  }

  state.treeLoading = true;
  if (!silent) {
    renderExplorerPanel();
  }

  try {
    const data = await fetchJson("/api/workspace/tree");
    state.tree = Array.isArray(data.tree) ? data.tree : [];
  } catch (error) {
    state.tree = [];
    showNotice(getErrorMessage(error), "error");
  } finally {
    state.treeLoading = false;
    renderExplorerPanel();
  }
}

async function runSearch() {
  if (!state.workspaceRoot) {
    showNotice("Open a workspace before running search.", "error");
    return;
  }

  const query = elements.searchInput.value.trim();
  state.searchQuery = query;
  if (!query) {
    state.searchResults = [];
    renderExplorerPanel();
    return;
  }

  state.searchLoading = true;
  renderExplorerPanel();

  try {
    const data = await fetchJson(`/api/files/search?q=${encodeURIComponent(query)}`);
    state.searchResults = Array.isArray(data.results) ? data.results : [];
    await refreshTasksData();
  } catch (error) {
    state.searchResults = [];
    showNotice(getErrorMessage(error), "error");
  } finally {
    state.searchLoading = false;
    renderExplorerPanel();
  }
}

async function loadFile(path, lineNumber = null) {
  if (!state.workspaceRoot) {
    showNotice("Open a workspace before viewing files.", "error");
    return;
  }
  if (!path) {
    return;
  }

  state.activeFileLoading = true;
  state.activeFilePath = path;
  state.activeFileLine = lineNumber;
  state.mobilePanel = "inspector";
  renderViews();
  renderViewerPanel();
  renderExplorerPanel();

  try {
    const data = await fetchJson(`/api/files/content?path=${encodeURIComponent(path)}`);
    state.activeFilePath = data.path || path;
    state.activeFileContent = typeof data.content === "string" ? data.content : "";
    await refreshTasksData();
  } catch (error) {
    state.activeFileContent = "";
    showNotice(getErrorMessage(error), "error");
  } finally {
    state.activeFileLoading = false;
    renderViewerPanel();
    renderExplorerPanel();
  }
}

async function sendChatPrompt() {
  if (!state.workspaceRoot) {
    showNotice("Open a workspace before chatting.", "error");
    return;
  }

  const prompt = elements.chatInput.value.trim();
  if (!prompt) {
    showNotice("Enter a prompt before sending.", "error");
    return;
  }

  const provider = readProviderForm();
  const selectedPaths = getChatSelectedPaths();
  const userMessage = {
    id: makeLocalId("message"),
    role: "user",
    content: prompt,
    timestamp: new Date().toISOString()
  };
  const assistantMessage = {
    id: makeLocalId("message"),
    role: "assistant",
    content: "Working on your request...",
    timestamp: new Date().toISOString(),
    pending: true
  };

  state.messages.push(userMessage, assistantMessage);
  state.isSendingChat = true;
  elements.chatInput.value = "";
  renderChatPanel();

  try {
    const data = await fetchJson("/api/chat", {
      method: "POST",
      body: {
        prompt,
        provider,
        selectedPaths
      }
    });

    assistantMessage.content = typeof data.message === "string" ? data.message : "Assistant response received.";
    assistantMessage.pending = false;

    if (data.proposal && typeof data.proposal === "object") {
      state.selectedProposalId = data.proposal.id || "";
      state.activeDiffPath = Array.isArray(data.proposal.diffs) && data.proposal.diffs[0] ? data.proposal.diffs[0].path : "";
      state.mobilePanel = "inspector";
      state.view = "workbench";
      showNotice("Proposal generated. Review the diff before applying changes.");
    }

    await refreshAll();
  } catch (error) {
    assistantMessage.content = getErrorMessage(error);
    assistantMessage.pending = false;
    assistantMessage.role = "system";
    showNotice(getErrorMessage(error), "error");
  } finally {
    state.isSendingChat = false;
    renderAll();
    scrollChatToBottom();
  }
}

async function applySelectedProposal() {
  const proposal = getSelectedProposal();
  if (!proposal || proposal.status !== "proposed") {
    showNotice("Choose a pending proposal before applying changes.", "error");
    return;
  }

  state.isApplying = true;
  renderProposalPanel();

  try {
    await fetchJson(`/api/proposals/${encodeURIComponent(proposal.id)}/apply`, {
      method: "POST",
      body: { confirmed: true }
    });
    await refreshAll({ loadTree: true });
    showNotice(`Applied proposal: ${proposal.summary}`);
  } catch (error) {
    showNotice(getErrorMessage(error), "error");
  } finally {
    state.isApplying = false;
    renderProposalPanel();
  }
}

async function rejectSelectedProposal() {
  const proposal = getSelectedProposal();
  if (!proposal || proposal.status !== "proposed") {
    showNotice("Choose a pending proposal before dismissing it.", "error");
    return;
  }

  state.isRejecting = true;
  renderProposalPanel();

  try {
    await fetchJson(`/api/proposals/${encodeURIComponent(proposal.id)}/reject`, {
      method: "POST"
    });
    await refreshAll();
    showNotice(`Dismissed proposal: ${proposal.summary}`);
  } catch (error) {
    showNotice(getErrorMessage(error), "error");
  } finally {
    state.isRejecting = false;
    renderProposalPanel();
  }
}

async function rollbackLastChange() {
  if (!state.workspaceRoot) {
    showNotice("Open a workspace before rolling back changes.", "error");
    return;
  }

  state.isRollingBack = true;
  renderProposalPanel();

  try {
    await fetchJson("/api/rollback/last", {
      method: "POST"
    });
    await refreshAll({ loadTree: true });
    showNotice("Rolled back the last applied proposal.");
  } catch (error) {
    showNotice(getErrorMessage(error), "error");
  } finally {
    state.isRollingBack = false;
    renderProposalPanel();
  }
}

async function runCommand() {
  if (!state.workspaceRoot) {
    showNotice("Open a workspace before running commands.", "error");
    return;
  }

  const command = elements.commandInput.value.trim();
  if (!command) {
    showNotice("Enter a command first.", "error");
    return;
  }

  state.isRunningCommand = true;
  renderActivityPanel();

  try {
    const result = await fetchJson("/api/commands/run", {
      method: "POST",
      body: {
        command,
        confirmed: elements.commandConfirmCheckbox.checked
      }
    });

    state.commandRuns.unshift({
      id: makeLocalId("command"),
      command,
      timestamp: new Date().toISOString(),
      status: result.exitCode === 0 ? "success" : "error",
      stdout: result.stdout || "",
      stderr: result.stderr || "",
      exitCode: result.exitCode,
      validation: result.validation || null
    });
    elements.commandInput.value = "";
    elements.commandConfirmCheckbox.checked = false;
    await refreshTasksData();
    showNotice(`Command finished: ${command}`);
  } catch (error) {
    state.commandRuns.unshift({
      id: makeLocalId("command"),
      command,
      timestamp: new Date().toISOString(),
      status: "error",
      stdout: "",
      stderr: getErrorMessage(error),
      exitCode: null,
      validation: null
    });
    showNotice(getErrorMessage(error), "error");
  } finally {
    state.isRunningCommand = false;
    renderActivityPanel();
  }
}

async function refreshTasksData() {
  state.tasksLoading = true;
  renderActivityPanel();

  try {
    const tasksData = await fetchJson("/api/tasks");
    state.proposals = Array.isArray(tasksData.proposals) ? tasksData.proposals : [];
    state.events = Array.isArray(tasksData.events) ? tasksData.events : [];
    syncSelectedProposal();
  } finally {
    state.tasksLoading = false;
    renderAll();
  }
}

function syncSelectedProposal() {
  const selected = state.proposals.find((proposal) => proposal.id === state.selectedProposalId);
  if (!selected) {
    const fallback = state.proposals.find((proposal) => proposal.status === "proposed") || state.proposals[0] || null;
    state.selectedProposalId = fallback ? fallback.id : "";
  }

  const proposal = getSelectedProposal();
  if (proposal) {
    ensureActiveDiff(proposal);
  } else {
    state.activeDiffPath = "";
  }
}

function ensureActiveDiff(proposal) {
  const diffExists = proposal.diffs.some((diff) => diff.path === state.activeDiffPath);
  if (!diffExists) {
    state.activeDiffPath = proposal.diffs[0] ? proposal.diffs[0].path : "";
  }
}

function getSelectedProposal() {
  return state.proposals.find((proposal) => proposal.id === state.selectedProposalId) || null;
}

function getChatSelectedPaths() {
  const paths = [...state.selectedPaths];
  if (state.activeFilePath && !paths.includes(state.activeFilePath)) {
    paths.unshift(state.activeFilePath);
  }
  return paths.slice(0, 5);
}

function toggleSelectedPath(path) {
  if (!path) {
    return;
  }
  if (state.selectedPaths.includes(path)) {
    state.selectedPaths = state.selectedPaths.filter((item) => item !== path);
    return;
  }
  state.selectedPaths = [...state.selectedPaths, path];
}

function readProviderForm() {
  return {
    type: elements.providerTypeSelect.value || "mock",
    baseUrl: elements.providerBaseUrlInput.value.trim(),
    model: elements.providerModelInput.value.trim(),
    apiKey: elements.providerApiKeyInput.value.trim()
  };
}

function renderAll() {
  renderViews();
  renderWorkspaceControls();
  renderContextState();
  renderExplorerPanel();
  renderChatPanel();
  renderViewerPanel();
  renderProposalPanel();
  renderActivityPanel();
}

function renderViews() {
  elements.appShell.dataset.view = state.view;
  elements.appShell.dataset.mobilePanel = state.mobilePanel;
  elements.workbenchView.classList.toggle("view-active", state.view === "workbench");
  elements.activityView.classList.toggle("view-active", state.view === "activity");

  elements.viewSwitchButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.viewTarget === state.view);
  });
  elements.mobilePanelButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.panelTarget === state.mobilePanel);
  });
}

function renderWorkspaceControls() {
  const hasWorkspace = Boolean(state.workspaceRoot);
  elements.workspaceStateBadge.textContent = hasWorkspace ? "Workspace ready" : "Workspace offline";
  elements.workspaceStateBadge.className = `badge ${hasWorkspace ? "badge-success" : "badge-muted"}`;
  elements.workspaceRootPill.textContent = state.workspaceRoot || "No workspace selected";
  elements.workspaceFeedback.textContent = state.isOpeningWorkspace
    ? "Resolving workspace path..."
    : hasWorkspace
      ? `Using ${state.workspaceRoot}`
      : "Point this UI at the project root you want the assistant to read.";
  elements.workspaceSubmitButton.textContent = state.isOpeningWorkspace ? "Opening..." : "Open Workspace";
  elements.workspaceSubmitButton.disabled = state.isOpeningWorkspace;
  elements.refreshButton.disabled = state.isRefreshing;

  const provider = readProviderForm();
  const providerLabel = provider.type === "mock" ? "Mock responses" : `Ready for ${provider.type}`;
  elements.chatStatus.textContent = state.isSendingChat
    ? "Asking the assistant to inspect the workspace and respond..."
    : `${providerLabel}. The assistant uses the current workspace plus any pinned files.`;
}

function renderContextState() {
  const selectedCount = state.selectedPaths.length;
  elements.selectedPathCount.textContent = `${selectedCount} context file${selectedCount === 1 ? "" : "s"}`;
  elements.chatContextPill.textContent = selectedCount > 0 ? `${selectedCount} pinned for chat` : "No context selected";

  if (selectedCount === 0) {
    elements.selectedContextList.className = "chip-list empty-state-inline";
    elements.selectedContextList.textContent = "No files pinned for chat context yet.";
  } else {
    elements.selectedContextList.className = "chip-list";
    elements.selectedContextList.innerHTML = state.selectedPaths
      .map(
        (path) =>
          `<span class="context-chip"><span>${escapeHtml(path)}</span><button type="button" class="text-button" data-remove-path="${escapeAttribute(path)}">Remove</button></span>`
      )
      .join("");
  }

  renderExplorerPanel();
  renderChatPanel();
  renderViewerPanel();
}

function renderExplorerPanel() {
  elements.searchStatus.textContent = state.searchLoading
    ? "Searching..."
    : state.searchQuery
      ? `${state.searchResults.length} result${state.searchResults.length === 1 ? "" : "s"}`
      : "Idle";
  elements.treeStatus.textContent = state.treeLoading
    ? "Loading tree..."
    : state.workspaceRoot
      ? `${countTreeFiles(state.tree)} file${countTreeFiles(state.tree) === 1 ? "" : "s"}`
      : "Waiting for workspace";

  renderSearchResults();
  renderFileTree();
}

function renderSearchResults() {
  if (state.searchLoading) {
    elements.searchResults.className = "results-list empty-state-inline";
    elements.searchResults.textContent = "Searching the workspace...";
    return;
  }

  if (state.searchResults.length === 0) {
    elements.searchResults.className = "results-list empty-state-inline";
    elements.searchResults.textContent = state.searchQuery
      ? "No matches found for that query."
      : "Run a workspace search to surface files and lines here.";
    return;
  }

  elements.searchResults.className = "results-list";
  elements.searchResults.innerHTML = state.searchResults
    .map(
      (result) => `
        <button type="button" class="search-result" data-result-path="${escapeAttribute(result.path)}" data-result-line="${escapeAttribute(String(result.lineNumber))}">
          <span class="search-result-top">
            <span class="search-result-path">${escapeHtml(result.path)}</span>
            <span class="search-result-line">Line ${escapeHtml(String(result.lineNumber))}</span>
          </span>
          <span class="search-result-snippet">${escapeHtml(result.line.trim() || "(empty line)")}</span>
        </button>
      `
    )
    .join("");
}

function renderFileTree() {
  if (!state.workspaceRoot) {
    elements.fileTree.className = "tree-root empty-state-inline";
    elements.fileTree.textContent = "Open a workspace to browse files.";
    return;
  }

  if (state.treeLoading) {
    elements.fileTree.className = "tree-root empty-state-inline";
    elements.fileTree.textContent = "Loading workspace tree...";
    return;
  }

  if (state.tree.length === 0) {
    elements.fileTree.className = "tree-root empty-state-inline";
    elements.fileTree.textContent = "No supported files were found in this workspace.";
    return;
  }

  elements.fileTree.className = "tree-root";
  elements.fileTree.innerHTML = `<ul class="tree-list">${state.tree.map((node) => renderTreeNode(node, 0)).join("")}</ul>`;
}

function renderTreeNode(node, depth) {
  if (node.type === "directory") {
    const children = Array.isArray(node.children) ? node.children : [];
    return `
      <li>
        <details class="tree-directory" ${depth < 2 ? "open" : ""}>
          <summary>${escapeHtml(node.name)}</summary>
          <ul>
            ${children.map((child) => renderTreeNode(child, depth + 1)).join("")}
          </ul>
        </details>
      </li>
    `;
  }

  const isPinned = state.selectedPaths.includes(node.path);
  const isActive = state.activeFilePath === node.path;
  return `
    <li>
      <div class="tree-row">
        <button
          type="button"
          class="tree-file-button ${isActive ? "is-active" : ""}"
          data-action="open-file"
          data-path="${escapeAttribute(node.path)}"
        >
          ${escapeHtml(node.name)}
        </button>
        <button
          type="button"
          class="tree-context-button ${isPinned ? "is-active" : ""}"
          data-action="toggle-context"
          data-path="${escapeAttribute(node.path)}"
          aria-label="${isPinned ? "Remove from" : "Add to"} context"
        >
          ${isPinned ? "Pin" : "+"}
        </button>
      </div>
    </li>
  `;
}

function renderChatPanel() {
  elements.chatSubmitButton.disabled = state.isSendingChat || !state.workspaceRoot;
  elements.chatSubmitButton.textContent = state.isSendingChat ? "Sending..." : "Send to assistant";
  elements.chatThread.innerHTML = state.messages.map(renderMessageCard).join("");
  scrollChatToBottom();
}

function renderMessageCard(message) {
  const timestamp = formatTime(message.timestamp);
  const roleLabel = message.pending ? "Assistant" : capitalize(message.role);
  return `
    <article class="message message-${escapeAttribute(message.role)}">
      <div class="message-header">
        <span class="message-role">${escapeHtml(roleLabel)}</span>
        <span>${escapeHtml(timestamp)}</span>
      </div>
      <div class="message-body">${renderMarkdown(message.content)}</div>
    </article>
  `;
}

function renderViewerPanel() {
  elements.activeFilePath.textContent = state.activeFilePath || "No file selected";
  elements.fileStatus.textContent = state.activeFileLoading
    ? "Loading file..."
    : state.activeFilePath
      ? state.activeFileLine
        ? `Viewing line ${state.activeFileLine}`
        : "Ready"
      : "Idle";

  const isPinned = state.activeFilePath && state.selectedPaths.includes(state.activeFilePath);
  elements.viewerContextButton.disabled = !state.activeFilePath;
  elements.viewerContextButton.textContent = isPinned ? "Unpin File" : "Pin File";

  if (!state.activeFilePath) {
    elements.fileViewer.className = "code-view empty-state-inline";
    elements.fileViewer.textContent = "Choose a file from the tree or a search result.";
    return;
  }

  if (state.activeFileLoading) {
    elements.fileViewer.className = "code-view empty-state-inline";
    elements.fileViewer.textContent = "Loading file content...";
    return;
  }

  elements.fileViewer.className = "code-view";
  elements.fileViewer.innerHTML = renderCodeLines(state.activeFileContent, state.activeFileLine);
  if (state.activeFileLine) {
    const lineNode = elements.fileViewer.querySelector(`[data-line-number="${state.activeFileLine}"]`);
    if (lineNode) {
      lineNode.scrollIntoView({ block: "center" });
    }
  }
}

function renderProposalPanel() {
  const proposal = getSelectedProposal();
  const canApply = Boolean(proposal && proposal.status === "proposed");
  elements.applyButton.disabled = !canApply || state.isApplying;
  elements.applyButton.textContent = state.isApplying ? "Applying..." : "Apply Changes";
  elements.rejectButton.disabled = !canApply || state.isRejecting;
  elements.rejectButton.textContent = state.isRejecting ? "Dismissing..." : "Dismiss pending proposal";
  elements.rollbackButton.disabled = state.isRollingBack || !state.latestAppliedProposalId;
  elements.rollbackButton.textContent = state.isRollingBack ? "Rolling back..." : "Rollback Last Change";

  if (!proposal) {
    elements.proposalStatePill.textContent = "No pending proposal";
    elements.proposalStatePill.className = "pill";
    elements.proposalSummary.className = "proposal-summary empty-state-inline";
    elements.proposalSummary.textContent = "When the assistant proposes file edits, the unified diff will appear here for manual review.";
    elements.proposalFiles.innerHTML = "";
    elements.diffViewer.className = "diff-view empty-state-inline";
    elements.diffViewer.textContent = "No diff selected.";
    return;
  }

  elements.proposalStatePill.textContent = proposal.status === "proposed" ? "Pending approval" : capitalize(proposal.status.replaceAll("_", " "));
  elements.proposalStatePill.className = `pill ${proposal.status === "proposed" ? "badge-pending" : ""}`.trim();

  elements.proposalSummary.className = "proposal-summary";
  elements.proposalSummary.innerHTML = `
    <div class="proposal-summary-card">
      <div class="history-card-header">
        <h3>${escapeHtml(proposal.summary)}</h3>
        ${renderStatusBadge(proposal.status)}
      </div>
      <p>${escapeHtml(proposal.reason)}</p>
      <div class="proposal-meta">
        <span>${escapeHtml(formatDateTime(proposal.createdAt))}</span>
        <span>${escapeHtml(String(proposal.operations.length))} file operation${proposal.operations.length === 1 ? "" : "s"}</span>
      </div>
    </div>
    <div class="proposal-summary-card">
      <h3>Assistant note</h3>
      <div class="message-body">${renderMarkdown(proposal.message)}</div>
    </div>
  `;

  elements.proposalFiles.innerHTML = proposal.diffs
    .map(
      (diff) =>
        `<button type="button" class="tab-button ${state.activeDiffPath === diff.path ? "is-active" : ""}" data-diff-path="${escapeAttribute(diff.path)}">${escapeHtml(diff.path)}</button>`
    )
    .join("");

  const activeDiff = proposal.diffs.find((diff) => diff.path === state.activeDiffPath) || proposal.diffs[0] || null;
  if (!activeDiff) {
    elements.diffViewer.className = "diff-view empty-state-inline";
    elements.diffViewer.textContent = "No diff selected.";
    return;
  }

  elements.diffViewer.className = "diff-view";
  elements.diffViewer.innerHTML = renderDiff(activeDiff.diff);
}

function renderActivityPanel() {
  elements.tasksStatusPill.textContent = state.tasksLoading || state.isRefreshing
    ? "Syncing..."
    : `${state.events.length} event${state.events.length === 1 ? "" : "s"}`;
  elements.commandSubmitButton.disabled = state.isRunningCommand || !state.workspaceRoot;
  elements.commandSubmitButton.textContent = state.isRunningCommand ? "Running..." : "Run Command";
  elements.commandStatus.textContent = state.isRunningCommand
    ? "Executing command in the current workspace..."
    : "Only allowlisted commands can run in the current workspace.";

  renderCommandSuggestions();
  renderCommandHistory();
  renderEvents();
  renderProposalHistory();
}

function renderCommandSuggestions() {
  const suggestions = getCommandSuggestions();
  if (suggestions.length === 0) {
    elements.commandSuggestions.className = "chip-list empty-state-inline";
    elements.commandSuggestions.textContent = "No command suggestions yet.";
    return;
  }

  elements.commandSuggestions.className = "chip-list";
  elements.commandSuggestions.innerHTML = suggestions
    .map(
      (command) =>
        `<button type="button" class="chip-button" data-command-suggestion="${escapeAttribute(command)}">${escapeHtml(command)}</button>`
    )
    .join("");
}

function renderCommandHistory() {
  if (state.commandRuns.length === 0) {
    elements.commandHistory.className = "history-list empty-state-inline";
    elements.commandHistory.textContent = "Run a command to inspect stdout and stderr here.";
    return;
  }

  elements.commandHistory.className = "history-list";
  elements.commandHistory.innerHTML = state.commandRuns
    .map(
      (run) => `
        <article class="history-card">
          <div class="history-card-header">
            <strong>${escapeHtml(run.command)}</strong>
            ${renderStatusBadge(run.status)}
          </div>
          <div class="proposal-meta">
            <span>${escapeHtml(formatDateTime(run.timestamp))}</span>
            <span>exit=${escapeHtml(String(run.exitCode ?? "pending"))}</span>
            <span>${escapeHtml(run.validation ? `${run.validation.risk} risk` : "validation unavailable")}</span>
          </div>
          ${run.validation ? `<div class="history-card-label">${escapeHtml(run.validation.reason)}</div>` : ""}
          ${run.stdout ? `<div class="history-card-label">stdout</div><pre>${escapeHtml(run.stdout)}</pre>` : ""}
          ${run.stderr ? `<div class="history-card-label">stderr</div><pre>${escapeHtml(run.stderr)}</pre>` : ""}
        </article>
      `
    )
    .join("");
}

function renderEvents() {
  if (state.events.length === 0) {
    elements.eventsList.className = "timeline empty-state-inline";
    elements.eventsList.textContent = "No task events yet.";
    return;
  }

  elements.eventsList.className = "timeline";
  elements.eventsList.innerHTML = state.events
    .map(
      (event) => `
        <article class="timeline-row ${event.status === "error" ? "is-error" : event.status === "pending" ? "is-pending" : ""}">
          <div class="timeline-row-header">
            <strong>${escapeHtml(event.title)}</strong>
            ${renderStatusBadge(event.status)}
          </div>
          <div class="timeline-meta">${escapeHtml(formatDateTime(event.timestamp))} - ${escapeHtml(event.type)}</div>
          <div>${escapeHtml(event.detail)}</div>
        </article>
      `
    )
    .join("");
}

function renderProposalHistory() {
  if (state.proposals.length === 0) {
    elements.proposalHistory.className = "history-list empty-state-inline";
    elements.proposalHistory.textContent = "No proposals have been created yet.";
    return;
  }

  elements.proposalHistory.className = "history-list";
  elements.proposalHistory.innerHTML = state.proposals
    .map(
      (proposal) => `
        <article class="proposal-card ${proposal.id === state.selectedProposalId ? "is-selected" : ""}">
          <div class="history-card-header">
            <strong>${escapeHtml(proposal.summary)}</strong>
            ${renderStatusBadge(proposal.status)}
          </div>
          <div class="proposal-card-meta">${escapeHtml(formatDateTime(proposal.createdAt))}</div>
          <div>${escapeHtml(proposal.reason)}</div>
          <div class="proposal-meta">
            <span>${escapeHtml(String(proposal.operations.length))} operation${proposal.operations.length === 1 ? "" : "s"}</span>
            <span>${escapeHtml(String(proposal.diffs.length))} diff${proposal.diffs.length === 1 ? "" : "s"}</span>
          </div>
          <div class="proposal-actions">
            <button type="button" class="button button-secondary button-small" data-proposal-id="${escapeAttribute(proposal.id)}">Inspect Diff</button>
          </div>
        </article>
      `
    )
    .join("");
}

function renderCodeLines(content, highlightLine) {
  const lines = String(content).split("\n");
  return `
    <ol class="code-lines">
      ${lines
        .map(
          (line, index) => `
            <li class="code-line ${highlightLine === index + 1 ? "is-highlighted" : ""}" data-line-number="${index + 1}">
              <span class="line-number">${index + 1}</span>
              <span class="line-text">${escapeHtml(line || " ")}</span>
            </li>
          `
        )
        .join("")}
    </ol>
  `;
}

function renderDiff(diffText) {
  const lines = String(diffText).split("\n");
  return `
    <pre class="diff-lines">${lines
      .map((line) => {
        const className = getDiffLineClass(line);
        return `<div class="diff-line ${className}">${escapeHtml(line || " ")}</div>`;
      })
      .join("")}</pre>
  `;
}

function getDiffLineClass(line) {
  if (line.startsWith("@@")) {
    return "diff-line-meta";
  }
  if (line.startsWith("+++") || line.startsWith("---")) {
    return "diff-line-header";
  }
  if (line.startsWith("+")) {
    return "diff-line-add";
  }
  if (line.startsWith("-")) {
    return "diff-line-delete";
  }
  return "";
}

function renderMarkdown(text) {
  const normalized = String(text || "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const blocks = [];
  let paragraph = [];
  let listItems = [];
  let codeLines = [];
  let inCode = false;

  function flushParagraph() {
    if (paragraph.length === 0) {
      return;
    }
    blocks.push(`<p>${renderInline(paragraph.join(" "))}</p>`);
    paragraph = [];
  }

  function flushList() {
    if (listItems.length === 0) {
      return;
    }
    blocks.push(`<ul>${listItems.map((item) => `<li>${renderInline(item)}</li>`).join("")}</ul>`);
    listItems = [];
  }

  function flushCode() {
    if (codeLines.length === 0) {
      return;
    }
    blocks.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
    codeLines = [];
  }

  lines.forEach((line) => {
    if (line.startsWith("```")) {
      flushParagraph();
      flushList();
      if (inCode) {
        flushCode();
      }
      inCode = !inCode;
      return;
    }

    if (inCode) {
      codeLines.push(line);
      return;
    }

    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      flushParagraph();
      listItems.push(line.replace(/^\s*[-*]\s+/, "").replace(/^\s*\d+\.\s+/, ""));
      return;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
      return;
    }

    flushList();
    paragraph.push(line.trim());
  });

  flushParagraph();
  flushList();
  flushCode();
  return blocks.join("") || `<p>${renderInline(normalized)}</p>`;
}

function renderInline(text) {
  return escapeHtml(text).replace(/`([^`]+)`/g, "<code>$1</code>");
}

function renderStatusBadge(status) {
  const classes = {
    success: "badge-success",
    applied: "badge-success",
    rolled_back: "badge-success",
    error: "badge-error",
    failed: "badge-error",
    pending: "badge-pending",
    proposed: "badge-pending",
    rejected: "badge-muted"
  };
  const label = capitalize(String(status).replaceAll("_", " "));
  return `<span class="badge ${classes[status] || "badge-muted"}">${escapeHtml(label)}</span>`;
}

function getCommandSuggestions() {
  const uniqueCommands = new Set();
  state.proposals.forEach((proposal) => {
    (proposal.commandSuggestions || []).forEach((command) => {
      uniqueCommands.add(command);
    });
  });
  return Array.from(uniqueCommands);
}

function countTreeFiles(nodes) {
  return nodes.reduce((count, node) => {
    if (node.type === "file") {
      return count + 1;
    }
    return count + countTreeFiles(Array.isArray(node.children) ? node.children : []);
  }, 0);
}

function scrollChatToBottom() {
  elements.chatThread.scrollTop = elements.chatThread.scrollHeight;
}

function showNotice(message, type = "success") {
  elements.noticeBanner.textContent = message;
  elements.noticeBanner.className = `notice notice-${type}`;
  if (state.noticeTimeoutId) {
    window.clearTimeout(state.noticeTimeoutId);
  }
  state.noticeTimeoutId = window.setTimeout(() => {
    elements.noticeBanner.className = "notice hidden";
    elements.noticeBanner.textContent = "";
  }, 5000);
}

async function fetchJson(url, options = {}) {
  const fetchOptions = {
    method: options.method || "GET",
    headers: {},
    body: undefined
  };

  if (options.body !== undefined) {
    fetchOptions.headers["Content-Type"] = "application/json";
    fetchOptions.body = JSON.stringify(options.body);
  }

  const response = await fetch(url, fetchOptions);
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : await response.text();

  if (!response.ok) {
    const message = typeof data === "object" && data ? data.message || data.error : response.statusText;
    throw new Error(message || "Request failed.");
  }

  return data;
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

function formatTime(value) {
  try {
    return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return value;
  }
}

function formatDateTime(value) {
  try {
    return new Date(value).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return value;
  }
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function makeLocalId(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}
