import { cp, mkdir, rm } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const source = join(root, "src", "web")
const target = join(root, "dist", "src", "web")

await mkdir(dirname(target), { recursive: true })
await rm(target, { recursive: true, force: true })
await cp(source, target, { recursive: true })
