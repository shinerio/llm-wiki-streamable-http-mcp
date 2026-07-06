import type { Server as HttpServer } from "node:http"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js"
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js"
import express, { type Request, type Response } from "express"
import { LlmWikiApiClient } from "./api-client.js"
import { authorizeRequest } from "./auth.js"
import type { AppConfig } from "./config.js"
import { createLlmWikiMcpServer } from "./mcp.js"
import { registerWebApiRoutes, type WebApiClient } from "./web-api.js"

export interface CreateHttpAppOptions {
  config: AppConfig
  version: string
  apiClientFactory?: () => WebApiClient
}

export function createHttpApp(options: CreateHttpAppOptions) {
  const app = createMcpExpressApp({ host: options.config.host })

  app.get("/health", (_req: Request, res: Response) => {
    res.json({ ok: true, name: "llm-wiki-streamable-http-mcp", version: options.version })
  })

  const apiClientFactory = options.apiClientFactory ?? (() => new LlmWikiApiClient({
    baseUrl: options.config.apiBaseUrl,
    token: options.config.apiToken,
  }))

  registerWebApiRoutes(app, {
    config: options.config,
    apiClientFactory,
  })

  const webDir = join(dirname(fileURLToPath(import.meta.url)), "web")
  app.get("/", (_req: Request, res: Response) => {
    res.sendFile(join(webDir, "index.html"))
  })
  app.use("/assets", express.static(webDir))

  app.post("/mcp", async (req: Request, res: Response) => {
    const auth = authorizeRequest(
      { requireToken: options.config.requireToken, token: options.config.mcpToken },
      req.header("authorization"),
    )
    if (!auth.authorized) {
      res.status(auth.status).json({ error: auth.message })
      return
    }

    const server = createLlmWikiMcpServer({ apiClient: apiClientFactory(), version: options.version })
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })

    try {
      await server.connect(transport)
      await transport.handleRequest(req, res, req.body)
      res.on("close", () => {
        void transport.close()
        void server.close()
      })
    } catch (err) {
      console.error("Error handling MCP request:", err)
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal server error" },
          id: null,
        })
      }
    }
  })

  app.get("/mcp", (_req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    })
  })

  app.delete("/mcp", (_req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    })
  })

  return app
}

export function startHttpServer(options: CreateHttpAppOptions): HttpServer {
  const app = createHttpApp(options)
  return app.listen(options.config.port, options.config.host, () => {
    console.error(`LLM Wiki Streamable HTTP MCP server listening on http://${options.config.host}:${options.config.port}/mcp`)
  })
}
