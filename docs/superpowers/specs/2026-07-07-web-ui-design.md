# Web UI Design

## Context

`llm-wiki-streamable-http-mcp` currently starts one Node.js service that exposes LLM Wiki tools through the official MCP Streamable HTTP endpoint at `/mcp`. The service already owns configuration, MCP bearer-token authentication, a local LLM Wiki HTTP API client, response formatters, MCP tool registration, and an Express app factory.

The new feature adds a customer-facing Web UI to the same Node service. Starting the MCP server should also start the Web UI and a small JSON API that exposes the same functional surface in a visual form.

## Goals

- Serve a Web UI from the same Node process as the MCP Streamable HTTP server.
- Keep `/mcp` behavior compatible with the existing MCP transport.
- Add Web UI JSON endpoints under `/api/*`.
- Reuse the existing `LlmWikiApiClient` boundary for all LLM Wiki operations.
- Keep authentication behavior aligned with the existing MCP token setting.
- Provide a customer/业务用户 oriented experience, not an MCP tool debugger.
- Avoid introducing a heavy frontend build pipeline unless it becomes necessary.

## Non-Goals

- Do not call LLM providers directly from this MCP server.
- Do not expose the desktop API token to the browser.
- Do not bypass LLM Wiki desktop API permissions or file allow-lists.
- Do not implement a full graph visualization engine in the first version.
- Do not add user accounts, persistent sessions, or server-side login state.
- Do not remove or change the existing stdio-independent MCP endpoint.

## Architecture

The same Express app will serve three surfaces:

```text
GET/POST/DELETE /mcp      MCP Streamable HTTP endpoint
GET /                     Web UI shell
GET /assets/*             Static UI assets
GET/POST /api/*           Web UI JSON API
GET /health               Wrapper health endpoint
```

The Web UI will be a static, build-free frontend served from `src/web/` or copied into `dist/src/web/` by TypeScript when needed. The first version should use plain TypeScript/JavaScript, HTML, and CSS served by Express. This keeps the package easy to install and avoids a separate Vite/React build chain.

Server-side JSON API routes will reuse:

- `parseConfig` for auth configuration.
- `authorizeRequest` for bearer-token checks.
- `LlmWikiApiClient` for all desktop API calls.

## Authentication

Authentication follows the MCP server token setting.

When `requireToken=false`:

- `/` is available without login.
- `/assets/*` is available without login.
- `/api/*` is available without a bearer token.
- `/mcp` remains available without a bearer token, matching existing behavior.

When `requireToken=true`:

- `/` still serves the UI shell so the browser can display a token prompt.
- `/assets/*` remains available so the UI can load.
- `/api/*` requires `Authorization: Bearer <LLM_WIKI_MCP_TOKEN>`.
- `/mcp` keeps requiring `Authorization: Bearer <LLM_WIKI_MCP_TOKEN>`.
- The browser stores the user-entered token in `sessionStorage`.
- The token is sent only to this MCP server's `/api/*` endpoints.

The browser never receives `LLM_WIKI_API_TOKEN`. That token remains server-side and is used only by `LlmWikiApiClient`.

## JSON API

The Web UI API mirrors the existing tool surface but returns structured JSON instead of MCP text content.

Initial endpoints:

- `GET /api/config`
  - Returns `{ requireToken: boolean }`.
- `GET /api/status`
  - Calls `health()` and `projects()`.
- `GET /api/projects`
  - Calls `projects()`.
- `GET /api/projects/:projectId/files?root=wiki&recursive=true&maxFiles=10000`
  - Calls `files()`.
- `GET /api/projects/:projectId/files/content?path=wiki/index.md`
  - Calls `fileContent()`.
- `GET /api/projects/:projectId/reviews?status=unresolved&type=&limit=50`
  - Calls `reviews()`.
- `POST /api/projects/:projectId/search`
  - Body: `{ query: string, topK?: number, includeContent?: boolean }`.
  - Calls `search()`.
- `GET /api/projects/:projectId/graph?q=&nodeType=&limit=100`
  - Calls `graph()`.
- `POST /api/projects/:projectId/sources/rescan`
  - Calls `rescan()`.

All endpoints should normalize `projectId=current` by default when the UI has not selected a specific project.

## Web UI

The UI is a single-page customer-facing workbench.

Layout:

- Header:
  - Product name: `LLM Wiki`
  - API status indicator
  - current project selector
  - token/logout button only when token auth is enabled
- Left navigation:
  - Search
  - Files
  - Reviews
  - Graph
  - Sources
- Main panel:
  - View-specific controls and results

Views:

1. Search
   - Query input, topK input, include content toggle.
   - Results show title, path, score, snippet, and optional content preview.
2. Files
   - Root selector: wiki, sources, all.
   - Recursive toggle and max files input.
   - File tree/list.
   - Selected file content viewer.
3. Reviews
   - Status filter: unresolved, resolved, all.
   - Optional type filter and limit input.
   - Review item list with title, type, resolved state, source path, affected pages, search queries, description, and options.
4. Graph
   - Text filter, node type filter, limit input.
   - Summary counts by node type.
   - Top node list.
5. Sources
   - Rescan button.
   - Last result JSON summary.

The UI should not describe MCP protocol details to customers. It should use business labels such as Search, Files, Reviews, Graph, and Sources.

## Error Handling

- If LLM Wiki desktop API is down, the UI shows an actionable connection error.
- If API access is disabled in LLM Wiki settings, the UI shows the desktop API error message.
- If MCP token auth is enabled and no token is available, the UI shows a token entry screen.
- If token is wrong, `/api/*` returns 401 and the UI prompts for token again.
- Tool/API failures are shown inline in the active view without breaking the whole app.

## Security

- Default listen host remains `127.0.0.1`.
- Users can still explicitly bind to LAN or wildcard addresses with `--host`.
- When exposing the service beyond localhost, token auth is recommended.
- Browser token storage uses `sessionStorage`, not persistent local storage.
- The UI does not add any new file access path; all file reads go through LLM Wiki desktop API.

## Testing Strategy

Use TDD for implementation.

Server-side tests:

- `/api/config` reports `requireToken`.
- `/api/*` is open when `requireToken=false`.
- `/api/*` returns 401 when `requireToken=true` and no token is sent.
- `/api/*` accepts a correct bearer token.
- `/api/status` calls `health()` and `projects()`.
- Search/files/reviews/graph/rescan routes call the expected `LlmWikiApiClient` methods with parsed parameters.
- `/` serves the Web UI shell.
- `/assets/*` serves static assets.

Frontend tests can start with static asset existence and a small browserless smoke check for the main HTML. If a browser verification tool is available during implementation, run a Playwright-style smoke test against the local server to ensure the UI renders and basic status/search interactions work.

## Acceptance Criteria

- Running `npm start -- --host 127.0.0.1 --port 19829` serves both `/mcp` and `/`.
- `/mcp` keeps passing the existing MCP tests.
- `/api/*` exposes the same functional surface as the existing MCP tools.
- Web UI supports status, project selection, search, file browsing/reading, reviews, graph summary, and source rescan.
- Auth behavior matches `requireToken`.
- All package tests pass.
- README documents the Web UI URL, auth behavior, and JSON API surface.
