import { Redis } from '@upstash/redis'
import { createHash } from 'node:crypto'

// Optional server-side result cache, not authorization or a rate limiter.
// Use only approved non-sensitive results. Unavailable configuration means miss.
let redis: Redis | null = null
const MAX_TTL_SECONDS = 24 * 60 * 60

function getRedis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_URL
  const token = process.env.UPSTASH_REDIS_TOKEN
  if (!url || !token) return null
  if (!redis) redis = new Redis({ url, token })
  return redis
}

function validTtl(ttlSec: number): boolean {
  return Number.isSafeInteger(ttlSec) && ttlSec > 0 && ttlSec <= MAX_TTL_SECONDS
}

// Explicit namespace prevents accidentally sharing a Redis cache across
// deployments. Keys hash a structured tuple rather than raw user identifiers.
function keyFor(scope: readonly string[]): string | null {
  const namespace = process.env.RESON_CACHE_NAMESPACE
  if (!namespace || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(namespace)) return null
  if (scope.some(part => typeof part !== 'string' || !part.trim() || part.length > 4096)) return null
  const digest = createHash('sha256').update(JSON.stringify(scope)).digest('hex')
  return 'reson:v1:' + namespace + ':' + digest
}

async function read<T>(key: string | null): Promise<T | null> {
  if (!key) return null
  try {
    const client = getRedis()
    return client ? await client.get<T>(key) : null
  } catch {
    return null
  }
}

async function write<T>(key: string | null, value: T, ttlSec: number): Promise<void> {
  if (!key || !validTtl(ttlSec)) return
  try {
    const client = getRedis()
    if (client) await client.set(key, value, { ex: ttlSec })
  } catch {
    // A cache failure must not prevent the underlying calculation.
  }
}

async function computeWithCache<T>(key: string | null, ttlSec: number, compute: () => Promise<T>): Promise<T> {
  if (!key || !validTtl(ttlSec)) return compute()
  const cached = await read<T>(key)
  if (cached !== null) return cached
  const value = await compute()
  await write(key, value, ttlSec)
  return value
}

/** Shared, non-personal results only. Never store authorization decisions or secrets. */
export async function cacheGet<T>(key: string): Promise<T | null> {
  return read<T>(keyFor(['shared', key]))
}

/** Shared, non-personal results only. ttlSec is bounded to 1..86400 seconds. */
export async function cacheSet<T>(key: string, value: T, ttlSec: number): Promise<void> {
  await write(keyFor(['shared', key]), value, ttlSec)
}

/** Shared, non-personal calculations only. */
export async function withCache<T>(key: string, ttlSec: number, compute: () => Promise<T>): Promise<T> {
  return computeWithCache(keyFor(['shared', key]), ttlSec, compute)
}

/**
 * Opt-in cache for approved user-scoped results. userId must come from an
 * authenticated, authorized server context, never directly from client input.
 * Cache separation is not a substitute for access checks or consent handling.
 */
export async function withUserCache<T>(
  feature: string, userId: string, key: string, ttlSec: number, compute: () => Promise<T>,
): Promise<T> {
  if (typeof feature !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(feature)
      || typeof userId !== 'string' || userId.length > 256) return compute()
  return computeWithCache(keyFor(['user', feature, userId, key]), ttlSec, compute)
}
