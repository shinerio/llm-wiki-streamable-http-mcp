import type { ApiFileNode, ApiGraphNode, ApiReviewItem, ApiReviewsResponse, ApiSearchResult } from "./api-client.js"

export const DEFAULT_PROJECT_ID = "current"
export const MAX_TEXT_BYTES = 120_000

export function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] }
}

export function truncateText(value: string, maxBytes: number): string {
  const bytes = Buffer.byteLength(value, "utf8")
  if (bytes <= maxBytes) return value
  let out = ""
  let used = 0
  for (const ch of value) {
    const size = Buffer.byteLength(ch, "utf8")
    if (used + size > maxBytes) break
    out += ch
    used += size
  }
  return `${out}\n\n[truncated: ${bytes - used} bytes omitted]`
}

export function formatFileTree(files: ApiFileNode[], truncated = false): string {
  if (files.length === 0) return "No files found."
  const lines: string[] = truncated ? ["[warning] File tree was truncated by the LLM Wiki API maxFiles limit.", ""] : []
  const walk = (nodes: ApiFileNode[], depth: number) => {
    for (const node of nodes) {
      const prefix = "  ".repeat(depth)
      lines.push(`${prefix}${node.isDir ? "[dir]" : "[file]"} ${node.path}`)
      if (node.children) walk(node.children, depth + 1)
    }
  }
  walk(files, 0)
  return lines.join("\n")
}

export function formatSearchResults(query: string, search: { results: ApiSearchResult[]; mode?: string; tokenHits?: number; vectorHits?: number }): string {
  if (search.results.length === 0) return `No results for "${query}".`
  const meta = [
    search.mode ? `Mode: ${search.mode}` : null,
    typeof search.tokenHits === "number" ? `Token hits: ${search.tokenHits}` : null,
    typeof search.vectorHits === "number" ? `Vector hits: ${search.vectorHits}` : null,
  ].filter(Boolean)
  const lines = [`# Search results for "${query}"`, ...(meta.length > 0 ? [meta.join(" | ")] : []), ""]
  search.results.forEach((result, index) => {
    lines.push(`## ${index + 1}. ${result.title}`)
    lines.push(`Path: ${result.path}`)
    lines.push(`Score: ${result.score.toFixed(6)}${typeof result.vectorScore === "number" ? ` | Vector score: ${result.vectorScore.toFixed(6)}` : ""}`)
    if (result.snippet) lines.push(`Snippet: ${result.snippet}`)
    if (result.content) lines.push(`Content:\n${truncateText(result.content, MAX_TEXT_BYTES)}`)
    if (result.images && result.images.length > 0) lines.push(`Images: ${result.images.map((image) => image.url).join(", ")}`)
    lines.push("")
  })
  return lines.join("\n")
}

export function formatReviews(response: ApiReviewsResponse): string {
  if (response.reviews.length === 0) return `No ${response.status} review items found.`
  const lines = ["# Review items", "", `Status: ${response.status}`, `Count: ${response.count}`, ""]
  response.reviews.forEach((review, index) => {
    lines.push(`## ${index + 1}. ${review.title || review.id}`)
    lines.push(`ID: ${review.id}`)
    lines.push(`Type: ${review.type}`)
    lines.push(`Resolved: ${review.resolved ? "yes" : "no"}`)
    if (review.sourcePath) lines.push(`Source: ${review.sourcePath}`)
    if (review.affectedPages && review.affectedPages.length > 0) lines.push(`Affected pages: ${review.affectedPages.join(", ")}`)
    if (review.searchQueries && review.searchQueries.length > 0) lines.push(`Search queries: ${review.searchQueries.join(", ")}`)
    if (review.description) lines.push(`Description: ${review.description}`)
    const options = formatReviewOptions(review)
    if (options) lines.push(`Options: ${options}`)
    lines.push("")
  })
  return lines.join("\n")
}

export function formatGraph(nodes: ApiGraphNode[], edges: Array<{ source: string; target: string; weight?: number }>): string {
  const typeCounts = new Map<string, number>()
  for (const node of nodes) typeCounts.set(node.type, (typeCounts.get(node.type) ?? 0) + 1)
  return [
    "# Knowledge graph",
    "",
    `Nodes: ${nodes.length}`,
    `Edges: ${edges.length}`,
    "",
    "## Node types",
    ...[...typeCounts.entries()].sort((a, b) => b[1] - a[1]).map(([type, count]) => `- ${type}: ${count}`),
    "",
    "## Top nodes",
    ...nodes
      .slice()
      .sort((a, b) => (b.linkCount ?? 0) - (a.linkCount ?? 0))
      .slice(0, 30)
      .map((node) => `- ${node.label} (${node.type}, ${node.linkCount ?? 0} links)${node.path ? ` - ${node.path}` : ""}`),
  ].join("\n")
}

function formatReviewOptions(review: ApiReviewItem): string {
  if (!review.options || review.options.length === 0) return ""
  return review.options.map((option) => option.label ? `${option.label} (${option.action})` : option.action).join(", ")
}
