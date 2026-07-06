import test from "node:test"
import assert from "node:assert/strict"
import { AddressInfo } from "node:net"
import { createHttpApp } from "../src/server.js"

test("GET /health reports wrapper status", async () => {
  const app = createHttpApp({
    config: {
      host: "127.0.0.1",
      port: 0,
      requireToken: false,
      apiBaseUrl: "http://127.0.0.1:19828",
    },
    version: "test",
  })
  const listener = app.listen(0, "127.0.0.1")
  try {
    await onceListening(listener)
    const response = await fetch(`http://127.0.0.1:${(listener.address() as AddressInfo).port}/health`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ok: true, name: "llm-wiki-streamable-http-mcp", version: "test" })
  } finally {
    listener.close()
  }
})

test("POST /mcp rejects missing bearer token when token validation is enabled", async () => {
  const app = createHttpApp({
    config: {
      host: "127.0.0.1",
      port: 0,
      requireToken: true,
      mcpToken: "secret",
      apiBaseUrl: "http://127.0.0.1:19828",
    },
    version: "test",
  })
  const listener = app.listen(0, "127.0.0.1")
  try {
    await onceListening(listener)
    const response = await fetch(`http://127.0.0.1:${(listener.address() as AddressInfo).port}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 1 }),
    })
    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: "Unauthorized" })
  } finally {
    listener.close()
  }
})

test("POST /mcp reaches MCP transport when bearer token is valid", async () => {
  const app = createHttpApp({
    config: {
      host: "127.0.0.1",
      port: 0,
      requireToken: true,
      mcpToken: "secret",
      apiBaseUrl: "http://127.0.0.1:19828",
    },
    version: "test",
  })
  const listener = app.listen(0, "127.0.0.1")
  try {
    await onceListening(listener)
    const response = await fetch(`http://127.0.0.1:${(listener.address() as AddressInfo).port}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: "Bearer secret",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "initialize",
        id: 1,
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" },
        },
      }),
    })
    assert.equal(response.status, 200)
    const text = await response.text()
    assert.match(text, /llm-wiki-streamable-http/)
  } finally {
    listener.close()
  }
})

function onceListening(server: import("node:http").Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("listening", resolve)
    server.once("error", reject)
  })
}
