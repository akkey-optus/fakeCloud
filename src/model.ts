import { URL } from "node:url";

import type { AssistantModelResponse, ProviderConfig } from "./types.js";
import { WorkspaceError } from "./utils.js";

function extractJson(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    return fenced[1].trim();
  }
  return raw.trim();
}

function parseResponse(raw: string): AssistantModelResponse {
  const parsed = JSON.parse(extractJson(raw)) as Partial<AssistantModelResponse>;
  return {
    message: typeof parsed.message === "string" ? parsed.message : "",
    proposal: parsed.proposal && typeof parsed.proposal === "object"
      ? {
          summary: typeof parsed.proposal.summary === "string" ? parsed.proposal.summary : "",
          reason: typeof parsed.proposal.reason === "string" ? parsed.proposal.reason : "",
          operations: Array.isArray(parsed.proposal.operations) ? parsed.proposal.operations : [],
          commands: Array.isArray(parsed.proposal.commands)
            ? parsed.proposal.commands.filter((item): item is string => typeof item === "string")
            : []
        }
      : null
  };
}

function joinUrl(baseUrl: string, suffix: string): string {
  return new URL(suffix, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
}

function buildSystemPrompt(context: string): string {
  return [
    "You are fake-cloude, a local AI coding assistant.",
    "Return ONLY valid JSON.",
    "JSON shape:",
    '{"message":"markdown response","proposal":{"summary":"...","reason":"...","operations":[{"type":"create|update|delete","path":"relative/path","content":"full file content for create/update"}],"commands":["npm run build"]} | null}',
    "Rules:",
    "- Never include text outside JSON.",
    "- Only use workspace-relative paths.",
    "- If no file changes are needed, set proposal to null.",
    "- For updates, include the full final file content.",
    "Workspace context:",
    context
  ].join("\n");
}

async function callOpenAiCompatible(
  config: ProviderConfig,
  userPrompt: string,
  context: string
): Promise<AssistantModelResponse> {
  if (!config.baseUrl || !config.model) {
    throw new WorkspaceError("MODEL_CONFIG_INVALID", "OpenAI-compatible provider requires baseUrl and model.");
  }

  const response = await fetch(joinUrl(config.baseUrl, "chat/completions"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {})
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      messages: [
        { role: "system", content: buildSystemPrompt(context) },
        { role: "user", content: userPrompt }
      ]
    })
  });

  if (!response.ok) {
    throw new WorkspaceError("MODEL_REQUEST_FAILED", `Model request failed with status ${response.status}.`);
  }

  const json = await response.json() as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new WorkspaceError("MODEL_RESPONSE_INVALID", "Model returned an empty response.");
  }
  return parseResponse(content);
}

async function callOllama(config: ProviderConfig, userPrompt: string, context: string): Promise<AssistantModelResponse> {
  if (!config.baseUrl || !config.model) {
    throw new WorkspaceError("MODEL_CONFIG_INVALID", "Ollama provider requires baseUrl and model.");
  }

  const response = await fetch(joinUrl(config.baseUrl, "api/chat"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: config.model,
      stream: false,
      format: "json",
      messages: [
        { role: "system", content: buildSystemPrompt(context) },
        { role: "user", content: userPrompt }
      ]
    })
  });

  if (!response.ok) {
    throw new WorkspaceError("MODEL_REQUEST_FAILED", `Ollama request failed with status ${response.status}.`);
  }

  const json = await response.json() as { message?: { content?: string | null } };
  const content = json.message?.content;
  if (!content) {
    throw new WorkspaceError("MODEL_RESPONSE_INVALID", "Ollama returned an empty response.");
  }
  return parseResponse(content);
}

function callMock(userPrompt: string): AssistantModelResponse {
  const lowered = userPrompt.toLowerCase();
  if (lowered.includes("create notes.txt") || lowered.includes("notes.txt")) {
    return {
      message: "I prepared a change proposal for `notes.txt`.",
      proposal: {
        summary: "Create notes.txt",
        reason: "User requested a new notes file.",
        operations: [
          {
            type: "create",
            path: "notes.txt",
            content: "hello\n"
          }
        ],
        commands: []
      }
    };
  }

  return {
    message: "Mock provider response: I can review files, explain errors, and propose edits.",
    proposal: null
  };
}

export async function generateAssistantResponse(
  config: ProviderConfig,
  userPrompt: string,
  context: string
): Promise<AssistantModelResponse> {
  switch (config.type) {
    case "mock":
      return callMock(userPrompt);
    case "openai-compatible":
      return await callOpenAiCompatible(config, userPrompt, context);
    case "ollama":
      return await callOllama(config, userPrompt, context);
    default:
      throw new WorkspaceError("MODEL_PROVIDER_NOT_SUPPORTED", `Unsupported provider: ${String(config.type)}`);
  }
}
