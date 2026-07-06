#!/usr/bin/env node
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseConfig } from "./config.js"
import { startHttpServer } from "./server.js"

function loadVersion(): string {
  const packageJsonPath = join(dirname(fileURLToPath(import.meta.url)), "../../package.json")
  const parsed = JSON.parse(readFileSync(packageJsonPath, "utf8")) as { version?: unknown }
  return typeof parsed.version === "string" ? parsed.version : "0.0.0"
}

try {
  const config = parseConfig({ env: process.env, argv: process.argv.slice(2) })
  const server = startHttpServer({ config, version: loadVersion() })

  process.on("SIGINT", () => server.close(() => process.exit(0)))
  process.on("SIGTERM", () => server.close(() => process.exit(0)))
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
}
