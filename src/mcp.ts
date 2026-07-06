import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import * as z from "zod/v4"
import { LlmWikiApiClient } from "./api-client.js"
import {
  DEFAULT_PROJECT_ID,
  MAX_TEXT_BYTES,
  formatFileTree,
  formatGraph,
  formatReviews,
  formatSearchResults,
  textResult,
  truncateText,
} from "./formatters.js"

export interface LlmWikiMcpServerOptions {
  apiClient: Pick<LlmWikiApiClient, "health" | "projects" | "files" | "fileContent" | "reviews" | "search" | "graph" | "rescan">
  version: string
}

const optionalProjectId = z.string().optional().describe("Project UUID, project path, or 'current'. Defaults to current.")

export function createLlmWikiMcpServer(options: LlmWikiMcpServerOptions): McpServer {
  const server = new McpServer(
    { name: "llm-wiki-streamable-http", version: options.version },
    { capabilities: { tools: {} } },
  )
  const api = options.apiClient

  server.registerTool("llm_wiki_status", {
    description: "Check whether the LLM Wiki desktop local API is reachable and list the current project.",
    inputSchema: {},
  }, async () => {
    const [health, projects] = await Promise.all([
      api.health(),
      api.projects().catch(() => ({ projects: [], currentProject: null })),
    ])
    return textResult(JSON.stringify({ ...health, ...projects }, null, 2))
  })

  server.registerTool("llm_wiki_projects", {
    description: "List known LLM Wiki projects. The response includes currentProject when the desktop app has an active project.",
    inputSchema: {},
  }, async () => textResult(JSON.stringify(await api.projects(), null, 2)))

  server.registerTool("llm_wiki_files", {
    description: "List files from a project using the desktop app's API permissions. project_id may be a UUID, filesystem path, or 'current'.",
    inputSchema: {
      project_id: optionalProjectId,
      root: z.enum(["wiki", "sources", "all"]).optional().describe("Tree root to list. Defaults to wiki."),
      recursive: z.boolean().optional().describe("Whether to list recursively. Defaults to true."),
      max_files: z.number().optional().describe("Maximum files returned by the local API. Max 10000."),
    },
  }, async ({ project_id, root, recursive, max_files }) => {
    const response = await api.files(project_id ?? DEFAULT_PROJECT_ID, { root: root ?? "wiki", recursive: recursive ?? true, maxFiles: max_files })
    return textResult(formatFileTree(response.files, response.truncated))
  })

  server.registerTool("llm_wiki_read_file", {
    description: "Read a text file from a project through the desktop app API.",
    inputSchema: {
      project_id: optionalProjectId,
      path: z.string().min(1).describe("Project-relative file path, for example wiki/index.md."),
    },
  }, async ({ project_id, path }) => {
    const file = await api.fileContent(project_id ?? DEFAULT_PROJECT_ID, path)
    return textResult(`# ${file.path}\n\n${truncateText(file.content, MAX_TEXT_BYTES)}`)
  })

  server.registerTool("llm_wiki_reviews", {
    description: "List Review tab items from a project. Defaults to unresolved items.",
    inputSchema: {
      project_id: optionalProjectId,
      status: z.enum(["unresolved", "resolved", "all"]).optional().describe("Review status filter. Defaults to unresolved."),
      type: z.string().optional().describe("Optional Review item type filter."),
      limit: z.number().optional().describe("Maximum review items returned."),
    },
  }, async ({ project_id, status, type, limit }) => textResult(formatReviews(await api.reviews(project_id ?? DEFAULT_PROJECT_ID, { status: status ?? "unresolved", type, limit }))))

  server.registerTool("llm_wiki_search", {
    description: "Search a project using the same backend keyword/vector retrieval used by the desktop API.",
    inputSchema: {
      project_id: optionalProjectId,
      query: z.string().min(1).describe("Search query."),
      top_k: z.number().optional().describe("Maximum results."),
      include_content: z.boolean().optional().describe("Include full page content in results when supported by the API."),
    },
  }, async ({ project_id, query, top_k, include_content }) => textResult(formatSearchResults(query, await api.search(project_id ?? DEFAULT_PROJECT_ID, query, { topK: top_k, includeContent: include_content ?? false }))))

  server.registerTool("llm_wiki_graph", {
    description: "Query the project knowledge graph through the desktop app API.",
    inputSchema: {
      project_id: optionalProjectId,
      q: z.string().optional().describe("Optional text filter."),
      node_type: z.string().optional().describe("Optional node type filter."),
      limit: z.number().optional().describe("Maximum nodes."),
    },
  }, async ({ project_id, q, node_type, limit }) => {
    const graph = await api.graph(project_id ?? DEFAULT_PROJECT_ID, { q, nodeType: node_type, limit })
    return textResult(formatGraph(graph.nodes, graph.edges))
  })

  server.registerTool("llm_wiki_rescan_sources", {
    description: "Trigger the desktop app's source folder rescan for a project.",
    inputSchema: { project_id: optionalProjectId },
  }, async ({ project_id }) => textResult(JSON.stringify(await api.rescan(project_id ?? DEFAULT_PROJECT_ID), null, 2)))

  return server
}
