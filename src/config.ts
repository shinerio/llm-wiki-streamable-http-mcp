export interface AppConfig {
  host: string
  port: number
  requireToken: boolean
  mcpToken?: string
  apiBaseUrl: string
  apiToken?: string
}

export interface ParseConfigInput {
  env: NodeJS.ProcessEnv
  argv: string[]
}

const DEFAULT_HOST = "127.0.0.1"
const DEFAULT_PORT = 19829
const DEFAULT_API_BASE_URL = "http://127.0.0.1:19828"

export function parseConfig(input: ParseConfigInput): AppConfig {
  const cli = parseArgs(input.argv)
  const host = stringValue(cli.host, input.env.LLM_WIKI_MCP_HOST, DEFAULT_HOST)
  const port = parsePort(
    stringValue(cli.port, input.env.LLM_WIKI_MCP_PORT, String(DEFAULT_PORT)),
    "LLM_WIKI_MCP_PORT",
  )
  const requireToken = parseBoolean(
    stringValue(cli.requireToken, input.env.LLM_WIKI_MCP_REQUIRE_TOKEN, "false"),
    "LLM_WIKI_MCP_REQUIRE_TOKEN",
  )
  const mcpToken = optionalString(stringValue(cli.authToken, input.env.LLM_WIKI_MCP_TOKEN, ""))
  const apiBaseUrl = stringValue(cli.apiBaseUrl, input.env.LLM_WIKI_API_BASE_URL, DEFAULT_API_BASE_URL)
  const apiToken = optionalString(input.env.LLM_WIKI_API_TOKEN)

  if (requireToken && !mcpToken) {
    throw new Error("LLM_WIKI_MCP_TOKEN is required when token validation is enabled")
  }

  return { host, port, requireToken, mcpToken, apiBaseUrl, apiToken }
}

interface CliArgs {
  host?: string
  port?: string
  requireToken?: string
  authToken?: string
  apiBaseUrl?: string
}

function parseArgs(argv: string[]): CliArgs {
  const out: CliArgs = {}
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const [name, inlineValue] = arg.split("=", 2)
    const value = inlineValue ?? argv[index + 1]
    const consumeValue = inlineValue === undefined

    switch (name) {
      case "--host":
        out.host = requiredValue(name, value)
        if (consumeValue) index += 1
        break
      case "--port":
        out.port = requiredValue(name, value)
        if (consumeValue) index += 1
        break
      case "--require-token":
        out.requireToken = inlineValue ?? (isBooleanLiteral(argv[index + 1]) ? argv[++index] : "true")
        break
      case "--auth-token":
        out.authToken = requiredValue(name, value)
        if (consumeValue) index += 1
        break
      case "--api-base-url":
        out.apiBaseUrl = requiredValue(name, value)
        if (consumeValue) index += 1
        break
      default:
        throw new Error(`Unknown argument: ${arg}`)
    }
  }
  return out
}

function requiredValue(name: string, value: string | undefined): string {
  if (!value || value.startsWith("--")) throw new Error(`${name} requires a value`)
  return value
}

function stringValue(cliValue: string | undefined, envValue: string | undefined, fallback: string): string {
  const candidate = cliValue ?? envValue
  return candidate && candidate.trim() ? candidate.trim() : fallback
}

function optionalString(value: string | undefined): string | undefined {
  return value && value.trim() ? value.trim() : undefined
}

function parsePort(value: string, name: string): number {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535`)
  }
  return port
}

function parseBoolean(value: string, name: string): boolean {
  const normalized = value.trim().toLowerCase()
  if (["true", "1", "yes", "on"].includes(normalized)) return true
  if (["false", "0", "no", "off"].includes(normalized)) return false
  throw new Error(`${name} must be true or false`)
}

function isBooleanLiteral(value: string | undefined): value is string {
  return !!value && /^(true|false|1|0|yes|no|on|off)$/i.test(value)
}
