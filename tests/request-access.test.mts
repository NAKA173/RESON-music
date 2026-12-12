import assert from "node:assert/strict";
import test from "node:test";
import { requestAccess, sameSite } from "../lib/request-access.ts";

test("Quick Tunnelは共有デモに分類され、ローカル権限を持たない", () => {
  assert.equal(requestAccess(new Headers({ host: "localhost:3000" })).mode, "local");
  assert.equal(requestAccess(new Headers({ host: "127.0.0.1:3000", "cf-ray": "example" })).mode, "none");
  const tunnel = "example-name.trycloudflare.com";
  const headers = new Headers({
    host: "127.0.0.1:3000", "x-forwarded-host": tunnel, "cf-ray": "example", origin: "https://" + tunnel,
  });
  const access = requestAccess(headers);
  assert.deepEqual(access, { mode: "shared", host: tunnel });
  assert.equal(sameSite(headers, access), true);
  headers.set("origin", "https://another.trycloudflare.com");
  assert.equal(sameSite(headers, access), false);
  headers.delete("origin");
  assert.equal(sameSite(headers, access), false);
  assert.equal(requestAccess(new Headers({host: tunnel + ".example.net"})).mode, "none");
});
