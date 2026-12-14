// Exercise the actual Lua script against a disposable, network-isolated Redis.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import { FIXED_WINDOW_SCRIPT } from '../../lib/security/rate-limit-script.ts'

const exec = promisify(execFile)
const container = process.env.RESON_REDIS_TEST_CONTAINER
assert(/^reson-rate-limit-[0-9]+-[0-9]+$/.test(container ?? ''), 'Require disposable CI Redis container')

async function redis(...args) {
  const { stdout } = await exec('docker', ['exec', container, 'redis-cli', '--raw', ...args], { timeout: 10000 })
  return stdout.trim()
}
async function consume(key, limit = 3) {
  const raw = await redis('EVAL', FIXED_WINDOW_SCRIPT, '1', key, String(limit), '60')
  const parts = raw.split(/\r?\n/).map(Number)
  assert.equal(parts.length, 2)
  assert([0, 1].includes(parts[0]))
  assert(Number.isInteger(parts[1]) && parts[1] >= 1 && parts[1] <= 60)
  return parts
}

test('actual Redis atomically admits only the configured number of concurrent requests', async () => {
  const key = 'fixture:' + randomUUID()
  const decisions = await Promise.all(Array.from({ length: 8 }, () => consume(key)))
  assert.equal(decisions.filter(([allowed]) => allowed === 1).length, 3)
  assert.equal(decisions.filter(([allowed]) => allowed === 0).length, 5)
  assert.equal(await redis('GET', key), '3')
  const ttl = Number(await redis('TTL', key))
  assert(ttl >= 0 && ttl <= 60)
  assert.equal((await consume(key))[0], 0)
  await redis('EXPIRE', key, '0')
  assert.equal((await consume(key))[0], 1)
})

test('independent synthetic keys have independent windows', async () => {
  const a = 'fixture:' + randomUUID()
  const b = 'fixture:' + randomUUID()
  assert.equal((await consume(a, 1))[0], 1)
  assert.equal((await consume(a, 1))[0], 0)
  assert.equal((await consume(b, 1))[0], 1)
})
