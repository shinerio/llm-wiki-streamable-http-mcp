import test from "node:test"
import assert from "node:assert/strict"
import { parseConfig } from "../src/config.js"

test("parseConfig applies defaults", () => {
  const config = parseConfig({ env: {}, argv: [] })
  assert.equal(config.host, "127.0.0.1")
  assert.equal(config.port, 19829)
  assert.equal(config.requireToken, false)
  assert.equal(config.mcpToken, undefined)
  assert.equal(config.apiBaseUrl, "http://127.0.0.1:19828")
  assert.equal(config.apiToken, undefined)
})

test("parseConfig reads environment variables", () => {
  const config = parseConfig({
    env: {
      LLM_WIKI_MCP_HOST: "0.0.0.0",
      LLM_WIKI_MCP_PORT: "19999",
      LLM_WIKI_MCP_REQUIRE_TOKEN: "true",
      LLM_WIKI_MCP_TOKEN: "mcp-secret",
      LLM_WIKI_API_BASE_URL: "http://127.0.0.1:17777/api/v1",
      LLM_WIKI_API_TOKEN: "api-secret",
    },
    argv: [],
  })
  assert.equal(config.host, "0.0.0.0")
  assert.equal(config.port, 19999)
  assert.equal(config.requireToken, true)
  assert.equal(config.mcpToken, "mcp-secret")
  assert.equal(config.apiBaseUrl, "http://127.0.0.1:17777/api/v1")
  assert.equal(config.apiToken, "api-secret")
})

test("parseConfig lets CLI arguments override environment variables", () => {
  const config = parseConfig({
    env: {
      LLM_WIKI_MCP_HOST: "127.0.0.1",
      LLM_WIKI_MCP_PORT: "19829",
      LLM_WIKI_MCP_REQUIRE_TOKEN: "false",
      LLM_WIKI_MCP_TOKEN: "env-token",
      LLM_WIKI_API_BASE_URL: "http://127.0.0.1:19828",
    },
    argv: [
      "--host", "0.0.0.0",
      "--port", "20000",
      "--require-token",
      "--auth-token", "cli-token",
      "--api-base-url", "http://localhost:3000/api/v1",
    ],
  })
  assert.equal(config.host, "0.0.0.0")
  assert.equal(config.port, 20000)
  assert.equal(config.requireToken, true)
  assert.equal(config.mcpToken, "cli-token")
  assert.equal(config.apiBaseUrl, "http://localhost:3000/api/v1")
})

test("parseConfig accepts explicit false boolean CLI values", () => {
  const config = parseConfig({
    env: {
      LLM_WIKI_MCP_REQUIRE_TOKEN: "true",
      LLM_WIKI_MCP_TOKEN: "secret",
    },
    argv: ["--require-token=false"],
  })
  assert.equal(config.requireToken, false)
})

test("parseConfig rejects invalid ports", () => {
  assert.throws(
    () => parseConfig({ env: { LLM_WIKI_MCP_PORT: "70000" }, argv: [] }),
    /LLM_WIKI_MCP_PORT must be an integer between 1 and 65535/,
  )
})

test("parseConfig rejects require-token without a token", () => {
  assert.throws(
    () => parseConfig({ env: { LLM_WIKI_MCP_REQUIRE_TOKEN: "true" }, argv: [] }),
    /LLM_WIKI_MCP_TOKEN is required when token validation is enabled/,
  )
})
