import test from "node:test"
import assert from "node:assert/strict"
import { AddressInfo } from "node:net"
import { createHttpApp } from "../src/server.js"
import type { LlmWikiApiClient } from "../src/api-client.js"

test("GET /api/config reports whether token auth is required", async () => {
  const listener = await listenWithConfig({ requireToken: true, mcpToken: "secret" })
  try {
    const response = await fetch(`${listener.url}/api/config`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { requireToken: true })
  } finally {
    await listener.close()
  }
})

test("GET /api/status is open when token auth is disabled", async () => {
  const calls: unknown[] = []
  const listener = await listenWithConfig({ requireToken: false }, calls)
  try {
    const response = await fetch(`${listener.url}/api/status`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      ok: true,
      mcpEnabled: true,
      projects: [{ id: "current", name: "Demo", isCurrent: true }],
      currentProject: { id: "current", name: "Demo", isCurrent: true },
    })
    assert.deepEqual(calls, ["health", "projects"])
  } finally {
    await listener.close()
  }
})

test("GET /api/status returns 401 when token auth is enabled and token is missing", async () => {
  const listener = await listenWithConfig({ requireToken: true, mcpToken: "secret" })
  try {
    const response = await fetch(`${listener.url}/api/status`)
    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: "Unauthorized" })
  } finally {
    await listener.close()
  }
})

test("GET /api/status accepts a correct bearer token", async () => {
  const calls: unknown[] = []
  const listener = await listenWithConfig({ requireToken: true, mcpToken: "secret" }, calls)
  try {
    const response = await fetch(`${listener.url}/api/status`, {
      headers: { Authorization: "Bearer secret" },
    })
    assert.equal(response.status, 200)
    const json = await response.json()
    assert.equal(json.ok, true)
    assert.equal(json.mcpEnabled, true)
    assert.deepEqual(calls, ["health", "projects"])
  } finally {
    await listener.close()
  }
})

test("GET /api/projects/:projectId/files parses query parameters", async () => {
  const calls: unknown[] = []
  const listener = await listenWithConfig({ requireToken: false }, calls)
  try {
    const response = await fetch(`${listener.url}/api/projects/current/files?root=all&recursive=false&maxFiles=25`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { files: [], truncated: false })
    assert.deepEqual(calls.at(-1), ["files", "current", { root: "all", recursive: false, maxFiles: 25 }])
  } finally {
    await listener.close()
  }
})

test("GET /api/projects/:projectId/files/content reads a file path", async () => {
  const calls: unknown[] = []
  const listener = await listenWithConfig({ requireToken: false }, calls)
  try {
    const response = await fetch(`${listener.url}/api/projects/current/files/content?path=wiki%2Findex.md`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { path: "wiki/index.md", content: "hello" })
    assert.deepEqual(calls.at(-1), ["fileContent", "current", "wiki/index.md"])
  } finally {
    await listener.close()
  }
})

test("GET /api/projects/:projectId/reviews parses filters", async () => {
  const calls: unknown[] = []
  const listener = await listenWithConfig({ requireToken: false }, calls)
  try {
    const response = await fetch(`${listener.url}/api/projects/current/reviews?status=all&type=missing-page&limit=5`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { status: "unresolved", count: 0, reviews: [] })
    assert.deepEqual(calls.at(-1), ["reviews", "current", { status: "all", type: "missing-page", limit: 5 }])
  } finally {
    await listener.close()
  }
})

test("POST /api/projects/:projectId/search parses JSON body", async () => {
  const calls: unknown[] = []
  const listener = await listenWithConfig({ requireToken: false }, calls)
  try {
    const response = await fetch(`${listener.url}/api/projects/current/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "wiki", topK: 3, includeContent: true }),
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { results: [], mode: "keyword", tokenHits: 0, vectorHits: 0 })
    assert.deepEqual(calls.at(-1), ["search", "current", "wiki", { topK: 3, includeContent: true }])
  } finally {
    await listener.close()
  }
})

test("GET /api/projects/:projectId/graph parses query filters", async () => {
  const calls: unknown[] = []
  const listener = await listenWithConfig({ requireToken: false }, calls)
  try {
    const response = await fetch(`${listener.url}/api/projects/current/graph?q=agent&nodeType=page&limit=10`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { nodes: [], edges: [] })
    assert.deepEqual(calls.at(-1), ["graph", "current", { q: "agent", nodeType: "page", limit: 10 }])
  } finally {
    await listener.close()
  }
})

test("POST /api/projects/:projectId/sources/rescan triggers rescan", async () => {
  const calls: unknown[] = []
  const listener = await listenWithConfig({ requireToken: false }, calls)
  try {
    const response = await fetch(`${listener.url}/api/projects/current/sources/rescan`, { method: "POST" })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ok: true })
    assert.deepEqual(calls.at(-1), ["rescan", "current"])
  } finally {
    await listener.close()
  }
})

async function listenWithConfig(
  auth: { requireToken: boolean; mcpToken?: string },
  calls: unknown[] = [],
): Promise<{ url: string; close: () => Promise<void> }> {
  const app = createHttpApp({
    config: {
      host: "127.0.0.1",
      port: 0,
      requireToken: auth.requireToken,
      mcpToken: auth.mcpToken,
      apiBaseUrl: "http://127.0.0.1:19828",
    },
    version: "test",
    apiClientFactory: () => fakeApiClient(calls),
  })
  const server = app.listen(0, "127.0.0.1")
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve)
    server.once("error", reject)
  })
  const port = (server.address() as AddressInfo).port
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}

function fakeApiClient(calls: unknown[]): Pick<LlmWikiApiClient, "health" | "projects" | "files" | "fileContent" | "reviews" | "search" | "graph" | "rescan"> {
  return {
    async health() {
      calls.push("health")
      return { ok: true, mcpEnabled: true }
    },
    async projects() {
      calls.push("projects")
      return {
        projects: [{ id: "current", name: "Demo", isCurrent: true }],
        currentProject: { id: "current", name: "Demo", isCurrent: true },
      }
    },
    async files(projectId, args) {
      calls.push(["files", projectId, args])
      return { files: [], truncated: false }
    },
    async fileContent(projectId, path) {
      calls.push(["fileContent", projectId, path])
      return { path: "wiki/index.md", content: "hello" }
    },
    async reviews(projectId, args) {
      calls.push(["reviews", projectId, args])
      return { status: "unresolved", count: 0, reviews: [] }
    },
    async search(projectId, query, args) {
      calls.push(["search", projectId, query, args])
      return { results: [], mode: "keyword", tokenHits: 0, vectorHits: 0 }
    },
    async graph(projectId, args) {
      calls.push(["graph", projectId, args])
      return { nodes: [], edges: [] }
    },
    async rescan(projectId) {
      calls.push(["rescan", projectId])
      return { ok: true }
    },
  }
}
