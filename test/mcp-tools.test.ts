import test from "node:test"
import assert from "node:assert/strict"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { createLlmWikiMcpServer } from "../src/mcp.js"

test("server lists llm wiki tools", async () => {
  const server = createLlmWikiMcpServer({ apiClient: fakeApiClient(), version: "test" })
  const client = new Client({ name: "test-client", version: "1.0.0" })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  await client.connect(clientTransport)

  const response = await client.listTools()
  const names = response.tools.map((tool) => tool.name).sort()

  assert.deepEqual(names, [
    "llm_wiki_files",
    "llm_wiki_graph",
    "llm_wiki_projects",
    "llm_wiki_read_file",
    "llm_wiki_rescan_sources",
    "llm_wiki_reviews",
    "llm_wiki_search",
    "llm_wiki_status",
  ])

  await client.close()
  await server.close()
})

test("llm_wiki_status combines health and project data", async () => {
  const server = createLlmWikiMcpServer({ apiClient: fakeApiClient(), version: "test" })
  const client = new Client({ name: "test-client", version: "1.0.0" })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  await client.connect(clientTransport)

  const result = await client.callTool({ name: "llm_wiki_status", arguments: {} })
  const content = result.content as Array<{ type: string; text: string }>
  assert.equal(content[0].type, "text")
  assert.match(content[0].text, /"mcpEnabled": true/)
  assert.match(content[0].text, /"currentProject"/)

  await client.close()
  await server.close()
})

test("llm_wiki_search passes project and query arguments to API client", async () => {
  const calls: unknown[] = []
  const server = createLlmWikiMcpServer({ apiClient: fakeApiClient({ calls }), version: "test" })
  const client = new Client({ name: "test-client", version: "1.0.0" })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  await client.connect(clientTransport)

  const result = await client.callTool({
    name: "llm_wiki_search",
    arguments: { project_id: "current", query: "streamable", top_k: 3, include_content: true },
  })
  const content = result.content as Array<{ type: string; text: string }>

  assert.match(content[0].text, /Search results for "streamable"/)
  assert.deepEqual(calls[0], ["search", "current", "streamable", { topK: 3, includeContent: true }])

  await client.close()
  await server.close()
})

function fakeApiClient(options: { calls?: unknown[] } = {}) {
  const calls = options.calls ?? []
  return {
    async health() {
      calls.push(["health"])
      return { ok: true, mcpEnabled: true }
    },
    async projects() {
      calls.push(["projects"])
      return {
        projects: [{ id: "current", name: "Demo", isCurrent: true }],
        currentProject: { id: "current", name: "Demo", isCurrent: true },
      }
    },
    async files(projectId: string, args: unknown) {
      calls.push(["files", projectId, args])
      return { files: [{ name: "index.md", path: "wiki/index.md", isDir: false }], truncated: false }
    },
    async fileContent(projectId: string, path: string) {
      calls.push(["fileContent", projectId, path])
      return { path, content: "hello" }
    },
    async reviews(projectId: string, args: unknown) {
      calls.push(["reviews", projectId, args])
      return { status: "unresolved" as const, count: 0, reviews: [] }
    },
    async search(projectId: string, query: string, args: unknown) {
      calls.push(["search", projectId, query, args])
      return {
        results: [{ title: "Result", path: "wiki/result.md", score: 1, snippet: "match" }],
        mode: "keyword",
        tokenHits: 1,
        vectorHits: 0,
      }
    },
    async graph(projectId: string, args: unknown) {
      calls.push(["graph", projectId, args])
      return { nodes: [{ id: "1", label: "Node", type: "page", linkCount: 0 }], edges: [] }
    },
    async rescan(projectId: string) {
      calls.push(["rescan", projectId])
      return { ok: true }
    },
  }
}
