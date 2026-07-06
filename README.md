# LLM Wiki Streamable HTTP MCP Server

This package exposes the running LLM Wiki desktop app as an MCP server over the official Streamable HTTP transport.

It is independent from the stdio MCP package. It does not scan project folders directly and does not import LLM Wiki desktop or stdio MCP source code. All tools call the LLM Wiki local HTTP API.

## Requirements

- Node.js 20+
- LLM Wiki desktop app running
- Settings -> API + MCP -> Enable local HTTP API
- Settings -> API + MCP -> Enable MCP access
- Either Settings -> API + MCP -> Allow access without a token, or `LLM_WIKI_API_TOKEN` set to the configured desktop API token

## Build

```bash
npm install
npm run build
```

## Run

With MCP-layer token validation:

```bash
LLM_WIKI_MCP_REQUIRE_TOKEN=true \
LLM_WIKI_MCP_TOKEN=client-secret \
LLM_WIKI_API_TOKEN=desktop-api-token \
npm start -- --host 127.0.0.1 --port 19829
```

Without MCP-layer token validation:

```bash
npm start -- --host 127.0.0.1 --port 19829
```

## Configuration

Command-line arguments override environment variables.

| Setting | CLI | Environment | Default |
| --- | --- | --- | --- |
| Listen host | `--host` | `LLM_WIKI_MCP_HOST` | `127.0.0.1` |
| Listen port | `--port` | `LLM_WIKI_MCP_PORT` | `19829` |
| Require MCP token | `--require-token` | `LLM_WIKI_MCP_REQUIRE_TOKEN` | `false` |
| MCP token | `--auth-token` | `LLM_WIKI_MCP_TOKEN` | none |
| LLM Wiki API base URL | `--api-base-url` | `LLM_WIKI_API_BASE_URL` | `http://127.0.0.1:19828` |
| LLM Wiki API token | none | `LLM_WIKI_API_TOKEN` | none |

`LLM_WIKI_MCP_TOKEN` protects the Streamable HTTP MCP endpoint. `LLM_WIKI_API_TOKEN` is forwarded to the LLM Wiki desktop API.

If token validation is enabled without a configured MCP token, startup fails.

## Endpoint

```text
http://127.0.0.1:19829/mcp
```

When MCP token validation is enabled, clients must send:

```http
Authorization: Bearer <LLM_WIKI_MCP_TOKEN>
```

The wrapper health endpoint is:

```text
http://127.0.0.1:19829/health
```

## Tools

- `llm_wiki_status`
- `llm_wiki_projects`
- `llm_wiki_files`
- `llm_wiki_read_file`
- `llm_wiki_reviews`
- `llm_wiki_search`
- `llm_wiki_graph`
- `llm_wiki_rescan_sources`

## Security Notes

- The default listen host is `127.0.0.1`.
- Binding to LAN or wildcard addresses requires explicit `--host` or `LLM_WIKI_MCP_HOST`.
- Prefer environment variables for tokens so they do not appear in shell history.
- File reads go through the LLM Wiki desktop API allow-list.
