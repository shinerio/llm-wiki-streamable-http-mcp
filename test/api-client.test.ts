import test from "node:test"
import assert from "node:assert/strict"
import { LlmWikiApiClient } from "../src/api-client.js"

test("health calls /api/v1/health without auth", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const client = new LlmWikiApiClient({
    baseUrl: "http://127.0.0.1:19828",
    token: "api-secret",
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} })
      return jsonResponse({ ok: true, mcpEnabled: true })
    },
  })

  const health = await client.health()

  assert.equal(health.mcpEnabled, true)
  assert.equal(calls[0].url, "http://127.0.0.1:19828/api/v1/health")
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, undefined)
})

test("projects sends API bearer token", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const client = new LlmWikiApiClient({
    baseUrl: "http://localhost:3000/api/v1",
    token: "api-secret",
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} })
      return jsonResponse({ projects: [], currentProject: null })
    },
  })

  await client.projects()

  assert.equal(calls[0].url, "http://localhost:3000/api/v1/projects")
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, "Bearer api-secret")
})

test("search posts JSON body", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const client = new LlmWikiApiClient({
    baseUrl: "http://127.0.0.1:19828",
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} })
      return jsonResponse({ results: [], mode: "keyword", tokenHits: 0, vectorHits: 0 })
    },
  })

  await client.search("current", "auth", { topK: 5, includeContent: true })

  assert.equal(calls[0].url, "http://127.0.0.1:19828/api/v1/projects/current/search")
  assert.equal(calls[0].init.method, "POST")
  assert.equal((calls[0].init.headers as Record<string, string>)["Content-Type"], "application/json")
  assert.equal(calls[0].init.body, JSON.stringify({ query: "auth", topK: 5, includeContent: true }))
})

test("request reports non-JSON responses", async () => {
  const client = new LlmWikiApiClient({
    baseUrl: "http://127.0.0.1:19828",
    fetchImpl: async () => new Response("not json", { status: 500, statusText: "Server Error" }),
  })

  await assert.rejects(() => client.projects(), /LLM Wiki API returned non-JSON response/)
})

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}
