import type { Express, NextFunction, Request, Response } from "express"
import { LlmWikiApiClient } from "./api-client.js"
import { authorizeRequest } from "./auth.js"
import type { AppConfig } from "./config.js"

export type WebApiClient = Pick<LlmWikiApiClient, "health" | "projects" | "files" | "fileContent" | "reviews" | "search" | "graph" | "rescan">

export interface RegisterWebApiRoutesOptions {
  config: AppConfig
  apiClientFactory: () => WebApiClient
}

export function registerWebApiRoutes(app: Express, options: RegisterWebApiRoutesOptions): void {
  app.get("/api/config", (_req: Request, res: Response) => {
    res.json({ requireToken: options.config.requireToken })
  })

  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    const auth = authorizeRequest(
      { requireToken: options.config.requireToken, token: options.config.mcpToken },
      req.header("authorization"),
    )
    if (!auth.authorized) {
      res.status(auth.status).json({ error: auth.message })
      return
    }
    next()
  })

  app.get("/api/status", async (_req: Request, res: Response) => {
    await sendJson(res, async () => {
      const client = options.apiClientFactory()
      const [health, projects] = await Promise.all([
        client.health(),
        client.projects().catch(() => ({ projects: [], currentProject: null })),
      ])
      return { ...health, ...projects }
    })
  })
}

async function sendJson(res: Response, producer: () => Promise<unknown>): Promise<void> {
  try {
    res.json(await producer())
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
}
