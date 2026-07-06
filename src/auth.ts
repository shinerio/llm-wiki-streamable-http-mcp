import { timingSafeEqual } from "node:crypto"

export interface AuthOptions {
  requireToken: boolean
  token?: string
}

export type AuthResult =
  | { authorized: true }
  | { authorized: false; status: 401; message: "Unauthorized" }

export function authorizeRequest(options: AuthOptions, authorizationHeader: string | undefined): AuthResult {
  if (!options.requireToken) return { authorized: true }
  if (!options.token) return { authorized: false, status: 401, message: "Unauthorized" }

  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader ?? "")
  if (!match) return { authorized: false, status: 401, message: "Unauthorized" }

  return safeEquals(match[1], options.token)
    ? { authorized: true }
    : { authorized: false, status: 401, message: "Unauthorized" }
}

function safeEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  if (leftBuffer.length !== rightBuffer.length) return false
  return timingSafeEqual(leftBuffer, rightBuffer)
}
