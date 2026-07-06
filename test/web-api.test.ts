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
    async files() {
      calls.push("files")
      return { files: [], truncated: false }
    },
    async fileContent() {
      calls.push("fileContent")
      return { path: "wiki/index.md", content: "hello" }
    },
    async reviews() {
      calls.push("reviews")
      return { status: "unresolved", count: 0, reviews: [] }
    },
    async search() {
      calls.push("search")
      return { results: [], mode: "keyword", tokenHits: 0, vectorHits: 0 }
    },
    async graph() {
      calls.push("graph")
      return { nodes: [], edges: [] }
    },
    async rescan() {
      calls.push("rescan")
      return { ok: true }
    },
  }
}
