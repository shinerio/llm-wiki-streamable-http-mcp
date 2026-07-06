export interface LlmWikiApiClientOptions {
  baseUrl?: string
  token?: string
  fetchImpl?: typeof fetch
}

export interface ApiHealth {
  ok?: boolean
  status?: string
  enabled?: boolean
  mcpEnabled?: boolean
  authRequired?: boolean
  [key: string]: unknown
}

export interface ApiProject {
  id: string
  name: string
  path?: string
  isCurrent?: boolean
}

export interface ApiFileNode {
  name: string
  path: string
  isDir: boolean
  children?: ApiFileNode[]
}

export interface ApiSearchResult {
  title: string
  path: string
  score: number
  vectorScore?: number
  snippet?: string
  content?: string
  images?: Array<{ url: string }>
}

export interface ApiReviewItem {
  id: string
  type: string
  title?: string
  description?: string
  resolved: boolean
  sourcePath?: string
  affectedPages?: string[]
  searchQueries?: string[]
  options?: Array<{ label?: string; action: string }>
}

export type ApiReviewStatus = "unresolved" | "resolved" | "all"

export interface ApiReviewsResponse {
  projectId?: string
  status: ApiReviewStatus
  count: number
  reviews: ApiReviewItem[]
}

export interface ApiGraphNode {
  id: string
  label: string
  type: string
  path?: string
  linkCount?: number
}

export interface ApiGraphEdge {
  source: string
  target: string
  weight?: number
}

export class LlmWikiApiClient {
  private readonly baseUrl: string
  private readonly token?: string
  private readonly fetchImpl: typeof fetch

  constructor(options: LlmWikiApiClientOptions = {}) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? "http://127.0.0.1:19828")
    this.token = options.token
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  async health(): Promise<ApiHealth> {
    return this.request("/health", { auth: false }) as Promise<ApiHealth>
  }

  async projects(): Promise<{ projects: ApiProject[]; currentProject: ApiProject | null }> {
    const json = await this.request("/projects")
    return {
      projects: Array.isArray(json.projects) ? json.projects.map(parseProject) : [],
      currentProject: json.currentProject ? parseProject(json.currentProject) : null,
    }
  }

  async files(projectId = "current", options: { root?: "wiki" | "sources" | "all"; recursive?: boolean; maxFiles?: number } = {}) {
    const params = new URLSearchParams()
    params.set("root", options.root ?? "wiki")
    if (options.recursive !== undefined) params.set("recursive", String(options.recursive))
    if (options.maxFiles !== undefined) params.set("maxFiles", String(options.maxFiles))
    const json = await this.request(`/projects/${encodeURIComponent(projectId)}/files?${params.toString()}`)
    return {
      files: Array.isArray(json.files) ? json.files.map(parseFileNode) : [],
      truncated: json.truncated === true,
    }
  }

  async fileContent(projectId = "current", path: string): Promise<{ path: string; content: string }> {
    const params = new URLSearchParams({ path })
    const json = await this.request(`/projects/${encodeURIComponent(projectId)}/files/content?${params.toString()}`)
    return {
      path: typeof json.path === "string" ? json.path : path,
      content: typeof json.content === "string" ? json.content : "",
    }
  }

  async reviews(projectId = "current", options: { status?: ApiReviewStatus; type?: string; limit?: number } = {}): Promise<ApiReviewsResponse> {
    const params = new URLSearchParams()
    if (options.status) params.set("status", options.status)
    if (options.type) params.set("type", options.type)
    if (options.limit !== undefined) params.set("limit", String(options.limit))
    const suffix = params.toString() ? `?${params.toString()}` : ""
    const json = await this.request(`/projects/${encodeURIComponent(projectId)}/reviews${suffix}`)
    const reviews = Array.isArray(json.reviews) ? json.reviews.map(parseReviewItem) : []
    return {
      projectId: typeof json.projectId === "string" ? json.projectId : undefined,
      status: parseReviewStatus(json.status),
      count: numberOrUndefined(json.count) ?? reviews.length,
      reviews,
    }
  }

  async search(projectId = "current", query: string, options: { topK?: number; includeContent?: boolean } = {}) {
    const json = await this.request(`/projects/${encodeURIComponent(projectId)}/search`, {
      method: "POST",
      body: { query, topK: options.topK, includeContent: options.includeContent },
    })
    return {
      results: Array.isArray(json.results) ? json.results.map(parseSearchResult) : [],
      mode: typeof json.mode === "string" ? json.mode : undefined,
      tokenHits: numberOrUndefined(json.tokenHits),
      vectorHits: numberOrUndefined(json.vectorHits),
    }
  }

  async graph(projectId = "current", options: { q?: string; nodeType?: string; limit?: number } = {}) {
    const params = new URLSearchParams()
    if (options.q) params.set("q", options.q)
    if (options.nodeType) params.set("nodeType", options.nodeType)
    if (options.limit !== undefined) params.set("limit", String(options.limit))
    const suffix = params.toString() ? `?${params.toString()}` : ""
    const json = await this.request(`/projects/${encodeURIComponent(projectId)}/graph${suffix}`)
    return {
      nodes: Array.isArray(json.nodes) ? json.nodes.map(parseGraphNode) : [],
      edges: Array.isArray(json.edges) ? json.edges.map(parseGraphEdge) : [],
    }
  }

  async rescan(projectId = "current"): Promise<Record<string, unknown>> {
    return this.request(`/projects/${encodeURIComponent(projectId)}/sources/rescan`, { method: "POST" })
  }

  private async request(path: string, options: { method?: "GET" | "POST"; body?: unknown; auth?: boolean } = {}): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = { Accept: "application/json" }
    if (options.auth !== false && this.token?.trim()) headers.Authorization = `Bearer ${this.token.trim()}`
    if (options.body !== undefined) headers["Content-Type"] = "application/json"

    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}${apiPath(path)}`, {
        method: options.method ?? (options.body === undefined ? "GET" : "POST"),
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      })
    } catch (err) {
      throw new Error(`LLM Wiki API request failed. Is the desktop app running? ${err instanceof Error ? err.message : String(err)}`)
    }

    const text = await response.text()
    let json: Record<string, unknown>
    try {
      json = text ? requireObject(JSON.parse(text), "LLM Wiki API response") : {}
    } catch (err) {
      throw new Error(`LLM Wiki API returned non-JSON response (${response.status}): ${text.slice(0, 300)}${err instanceof Error ? ` (${err.message})` : ""}`)
    }

    if (!response.ok || json.ok === false) {
      const message = typeof json.error === "string" ? json.error : response.statusText
      throw new Error(`LLM Wiki API ${response.status}: ${message}`)
    }
    return json
  }
}

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "")
  return trimmed.endsWith("/api/v1") ? trimmed : `${trimmed}/api/v1`
}

function apiPath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`
}

function requireObject(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${name} must be an object`)
  return value as Record<string, unknown>
}

function parseProject(value: unknown): ApiProject {
  const json = requireObject(value, "project")
  return {
    id: stringOr(json.id, ""),
    name: stringOr(json.name, stringOr(json.path, "")),
    path: stringOrUndefined(json.path),
    isCurrent: json.isCurrent === true,
  }
}

function parseFileNode(value: unknown): ApiFileNode {
  const json = requireObject(value, "file node")
  return {
    name: stringOr(json.name, stringOr(json.path, "")),
    path: stringOr(json.path, ""),
    isDir: json.isDir === true,
    children: Array.isArray(json.children) ? json.children.map(parseFileNode) : undefined,
  }
}

function parseSearchResult(value: unknown): ApiSearchResult {
  const json = requireObject(value, "search result")
  return {
    title: stringOr(json.title, stringOr(json.path, "")),
    path: stringOr(json.path, ""),
    score: numberOrUndefined(json.score) ?? 0,
    vectorScore: numberOrUndefined(json.vectorScore),
    snippet: stringOrUndefined(json.snippet),
    content: stringOrUndefined(json.content),
    images: Array.isArray(json.images) ? json.images.map((image) => ({ url: stringOr(requireObject(image, "image").url, "") })) : undefined,
  }
}

function parseReviewItem(value: unknown): ApiReviewItem {
  const json = requireObject(value, "review item")
  return {
    id: stringOr(json.id, ""),
    type: stringOr(json.type, ""),
    title: stringOrUndefined(json.title),
    description: stringOrUndefined(json.description),
    resolved: json.resolved === true,
    sourcePath: stringOrUndefined(json.sourcePath),
    affectedPages: stringArray(json.affectedPages),
    searchQueries: stringArray(json.searchQueries),
    options: Array.isArray(json.options)
      ? json.options.map((option) => {
          const parsed = requireObject(option, "review option")
          return { label: stringOrUndefined(parsed.label), action: stringOr(parsed.action, "") }
        })
      : undefined,
  }
}

function parseReviewStatus(value: unknown): ApiReviewStatus {
  return value === "resolved" || value === "all" ? value : "unresolved"
}

function parseGraphNode(value: unknown): ApiGraphNode {
  const json = requireObject(value, "graph node")
  return {
    id: stringOr(json.id, ""),
    label: stringOr(json.label, stringOr(json.id, "")),
    type: stringOr(json.type, ""),
    path: stringOrUndefined(json.path),
    linkCount: numberOrUndefined(json.linkCount),
  }
}

function parseGraphEdge(value: unknown): ApiGraphEdge {
  const json = requireObject(value, "graph edge")
  return {
    source: stringOr(json.source, ""),
    target: stringOr(json.target, ""),
    weight: numberOrUndefined(json.weight),
  }
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

function stringArray(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : undefined
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}
