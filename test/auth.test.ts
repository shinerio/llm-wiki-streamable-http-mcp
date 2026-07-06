import test from "node:test"
import assert from "node:assert/strict"
import { authorizeRequest } from "../src/auth.js"

test("authorizeRequest allows requests when token validation is disabled", () => {
  const result = authorizeRequest({ requireToken: false }, undefined)
  assert.equal(result.authorized, true)
})

test("authorizeRequest accepts a matching bearer token", () => {
  const result = authorizeRequest(
    { requireToken: true, token: "secret" },
    "Bearer secret",
  )
  assert.equal(result.authorized, true)
})

test("authorizeRequest rejects missing credentials", () => {
  const result = authorizeRequest({ requireToken: true, token: "secret" }, undefined)
  assert.deepEqual(result, { authorized: false, status: 401, message: "Unauthorized" })
})

test("authorizeRequest rejects malformed credentials", () => {
  const result = authorizeRequest({ requireToken: true, token: "secret" }, "Basic secret")
  assert.deepEqual(result, { authorized: false, status: 401, message: "Unauthorized" })
})

test("authorizeRequest rejects incorrect bearer tokens", () => {
  const result = authorizeRequest({ requireToken: true, token: "secret" }, "Bearer wrong")
  assert.deepEqual(result, { authorized: false, status: 401, message: "Unauthorized" })
})
