# fake-cloude

`fake-cloude` is a local web-based AI coding assistant. It lets you open a project folder in the browser, inspect files, chat with a model using workspace context, review diffs before writing anything, apply changes manually, roll them back, and run a small allowlisted set of development commands.

## What it does today

- Opens one local workspace at a time
- Lists allowed text files and searches their contents
- Sends your prompt plus selected workspace context to a model
- Shows proposed file changes as diffs before any write happens
- Applies, rejects, or rolls back the latest approved change
- Runs allowlisted verification and dev commands inside the workspace

## Why use it

This project is not trying to be an all-powerful autonomous agent. Its main strengths are the parts that stay under your control:

- local-first server bound to `127.0.0.1`
- workspace-scoped file access instead of whole-machine access
- reviewable patch proposals before writes
- rollback support for the latest applied proposal
- explicit command allowlisting instead of unrestricted shell access
- simple provider wiring that works with `mock`, `ollama`, and `openai-compatible`

Compared with many coding agents, the advantage here is not “more autonomy.” The advantage is a tighter human-review loop: inspect context, ask for a change, review the diff, then decide whether it should touch the filesystem.

## Stack

- Node.js 18.18+ and TypeScript
- Express backend
- Static browser UI served from the same process
- Provider adapters in `src/model.ts`

## Quick start

Install dependencies, build the app, and start the local server:

```bash
npm install
npm run build
npm start
```

Then open:

```text
http://127.0.0.1:4317
```

## How to use it

1. Start the server and open the browser UI.
2. In the workspace panel, enter the project root you want the assistant to inspect.
3. In the provider panel, choose a model backend and fill in its connection details.
4. Browse files, search the workspace, and pin a few files as chat context.
5. Ask a question or request a change.
6. If the model proposes edits, review the diff in the inspector.
7. Apply the proposal only if you want those exact changes written.
8. Use rollback if you want to restore the latest applied proposal.

## Supported model connections

The app currently supports three provider types in the UI and backend:

- `mock`
- `ollama`
- `openai-compatible`

These are defined in `src/types.ts`, surfaced in `public/index.html`, sent from `public/app.js`, and executed through `src/model.ts`.

### `mock`

Use this when you want to test the product flow without calling a real model. It returns canned responses and can generate a demo proposal.

### `ollama`

Use this when you have a local Ollama server running.

Typical settings:

```text
Provider type: ollama
Base URL: http://127.0.0.1:11434
Model: llama3.1
API key: leave empty
```

The backend calls Ollama through `POST /api/chat` on the configured base URL.

### `openai-compatible`

Use this for any backend that exposes an OpenAI-compatible chat completions API.

Typical settings:

```text
Provider type: openai-compatible
Base URL: http://127.0.0.1:1234/v1
Model: gpt-4.1-mini
API key: your key if the endpoint requires one
```

The backend calls `chat/completions` on the configured base URL.

## How to connect other models

There are two supported ways to connect other models today.

### 1. Use an existing supported protocol

This is the easiest path.

- If your model is exposed through an OpenAI-compatible server, choose `openai-compatible` and enter that server's base URL and model name.
- If your model is exposed by Ollama, choose `ollama` and enter the Ollama base URL and model name.

In practice, this means you can use many different models without changing this codebase, as long as they are served behind one of those two protocols.

### 2. Add a new provider to the codebase

If the model backend is not OpenAI-compatible and not Ollama-based, add a new provider in these places:

- `src/types.ts` - add the new provider type and any extra config fields
- `src/model.ts` - add a new adapter function and route it from `generateAssistantResponse()`
- `public/index.html` - add or adjust provider input fields if the new backend needs them
- `public/app.js` - send the new provider settings to `/api/chat`

The current architecture keeps provider selection simple: the browser posts a `provider` object, and the server routes it through `generateAssistantResponse()`.

## Command runner

The activity view can run a small allowlisted set of commands inside the opened workspace.

Currently allowed commands include:

- `npm run build`
- `npm run check`
- `npm test`
- `npm run dev` (high risk, requires confirmation)
- `npm install` (high risk, requires confirmation)
- `pytest`
- `uvicorn ...` (high risk, requires confirmation)
- `docker compose up` (high risk, requires confirmation)

High-risk commands require the confirmation checkbox in the UI before they can run.

## Safety model

- The server binds to `127.0.0.1` only.
- File access is restricted to the selected workspace.
- Path traversal outside the workspace is rejected.
- Only allowed text file types are exposed for reading in the UI.
- File changes are proposed first and applied only after manual confirmation.
- The latest applied proposal can be rolled back from backup state.
- Shell commands must match the backend allowlist.

## Project structure

```text
src/
  commands.ts    command allowlist and execution
  config.ts      runtime paths and defaults
  model.ts       provider adapters and model request routing
  proposals.ts   diff, apply, reject, rollback flow
  server.ts      API routes and app startup
  store.ts       persisted app state and backups
  types.ts       shared domain types
  utils.ts       workspace safety and file helpers
public/
  app.js         browser-side state and API calls
  index.html     UI layout
  styles.css     UI styling
tests/
  *.test.ts      workspace, proposal, and command coverage
```

## Development checks

These commands are part of the current project scripts and were kept aligned with the in-app command runner:

```bash
npm run build
npm run check
npm test
```

## Current limits

- The app keeps only the latest applied proposal as a rollback target.
- Provider credentials are stored in browser local storage, not in an encrypted secret store.
- The model response format is intentionally strict: providers must return JSON the backend can parse into a message plus an optional proposal.
- The command runner is intentionally narrow and does not allow arbitrary shell access.

## Verified code paths behind the docs

- Provider routing: `src/model.ts`
- Chat API: `src/server.ts`
- Provider UI and browser persistence: `public/index.html`, `public/app.js`
- Workspace safety: `src/utils.ts`
- Proposal lifecycle: `src/proposals.ts`
- Command allowlist: `src/commands.ts`
