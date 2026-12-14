import { Redis } from '@upstash/redis'
import { createHash } from 'node:crypto'
import { FIXED_WINDOW_SCRIPT } from './rate-limit-script'

// These are initial operational defaults, not a replacement for edge/global
// abuse prevention. Never use client-provided identity or forwarded IP as a key.
const POLICIES = {
  search: { limit: 60, windowSeconds: 60 },
  studentVerification: { limit: 3, windowSeconds: 600 },
} as const

export type RateLimitPolicy = keyof typeof POLICIES
export type RateLimitDecision =
  | { kind: 'allowed' }
  | { kind: 'limited'; retryAfterSeconds: number }
  | { kind: 'unavailable' }

export async function checkUserRateLimit(policy: RateLimitPolicy, userId: string): Promise<RateLimitDecision> {
  const mode = process.env.RESON_RATE_LIMIT_MODE
  // Explicit staged opt-in: existing installations and isolated tests are unchanged.
  if (!mode || mode === 'disabled') return { kind: 'allowed' }
  if (mode !== 'enforce') return { kind: 'unavailable' }

  const namespace = process.env.RESON_RATE_LIMIT_NAMESPACE
  const url = process.env.UPSTASH_REDIS_URL
  const token = process.env.UPSTASH_REDIS_TOKEN
  if (!namespace || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(namespace)
      || !url || !token || typeof userId !== 'string' || !userId.trim() || userId.length > 256) {
    return { kind: 'unavailable' }
  }
  try {
    if (new URL(url).protocol !== 'https:') return { kind: 'unavailable' }
    const { limit, windowSeconds } = POLICIES[policy]
    const digest = createHash('sha256').update(JSON.stringify([policy, userId])).digest('hex')
    const key = 'reson:rate:v1:' + namespace + ':' + digest
    // A lost reply must not automatically replay a mutating quota operation.
    const redis = new Redis({
      url, token,
      retry: { retries: 0 },
      signal: () => AbortSignal.timeout(1500),
      enableTelemetry: false,
    })
    const result: unknown = await redis.eval(FIXED_WINDOW_SCRIPT, [key], [limit, windowSeconds])
    if (!Array.isArray(result) || result.length !== 2
        || (result[0] !== 0 && result[0] !== 1)
        || typeof result[1] !== 'number' || !Number.isSafeInteger(result[1])
        || result[1] < 1 || result[1] > windowSeconds) {
      return { kind: 'unavailable' }
    }
    return result[0] === 1 ? { kind: 'allowed' } : { kind: 'limited', retryAfterSeconds: result[1] }
  } catch {
    // An enabled security control fails closed, unlike the optional result cache.
    // Never log credentials, identifiers, or raw provider exceptions.
    return { kind: 'unavailable' }
  }
}
