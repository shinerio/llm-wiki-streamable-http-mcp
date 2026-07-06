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

  app.get("/api/projects", async (_req: Request, res: Response) => {
    await sendJson(res, async () => options.apiClientFactory().projects())
  })

  app.get("/api/projects/:projectId/files", async (req: Request, res: Response) => {
    await sendJson(res, async () => options.apiClientFactory().files(projectId(req), {
      root: enumQuery(req.query.root, ["wiki", "sources", "all"] as const, "wiki"),
      recursive: booleanQuery(req.query.recursive, true),
      maxFiles: numberQuery(req.query.maxFiles),
    }))
  })

  app.get("/api/projects/:projectId/files/content", async (req: Request, res: Response) => {
    const path = stringQuery(req.query.path)
    if (!path) {
      res.status(400).json({ error: "path is required" })
      return
    }
    await sendJson(res, async () => options.apiClientFactory().fileContent(projectId(req), path))
  })

  app.get("/api/projects/:projectId/reviews", async (req: Request, res: Response) => {
    await sendJson(res, async () => options.apiClientFactory().reviews(projectId(req), {
      status: enumQuery(req.query.status, ["unresolved", "resolved", "all"] as const, "unresolved"),
      type: stringQuery(req.query.type),
      limit: numberQuery(req.query.limit),
    }))
  })

  app.post("/api/projects/:projectId/search", async (req: Request, res: Response) => {
    const body = asObject(req.body)
    const query = typeof body.query === "string" ? body.query.trim() : ""
    if (!query) {
      res.status(400).json({ error: "query is required" })
      return
    }
    await sendJson(res, async () => options.apiClientFactory().search(projectId(req), query, {
      topK: typeof body.topK === "number" ? body.topK : undefined,
      includeContent: typeof body.includeContent === "boolean" ? body.includeContent : false,
    }))
  })

  app.get("/api/projects/:projectId/graph", async (req: Request, res: Response) => {
    await sendJson(res, async () => options.apiClientFactory().graph(projectId(req), {
      q: stringQuery(req.query.q),
      nodeType: stringQuery(req.query.nodeType),
      limit: numberQuery(req.query.limit),
    }))
  })

  app.post("/api/projects/:projectId/sources/rescan", async (req: Request, res: Response) => {
    await sendJson(res, async () => options.apiClientFactory().rescan(projectId(req)))
  })
}

async function sendJson(res: Response, producer: () => Promise<unknown>): Promise<void> {
  try {
    res.json(await producer())
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function stringQuery(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

function projectId(req: Request): string {
  return stringQuery(req.params.projectId) ?? "current"
}

function numberQuery(value: unknown): number | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === undefined || raw === "") return undefined
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : undefined
}

function booleanQuery(value: unknown, fallback: boolean): boolean {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === undefined || raw === "") return fallback
  return String(raw).toLowerCase() === "true"
}

function enumQuery<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === "string" && allowed.includes(raw as T) ? raw as T : fallback
}
