import { NextResponse } from 'next/server'
import { checkUserRateLimit, type RateLimitPolicy } from './rate-limit'

/** Invoke only after server-side authentication. */
export async function rateLimitResponse(policy: RateLimitPolicy, userId: string): Promise<NextResponse | null> {
  const decision = await checkUserRateLimit(policy, userId)
  if (decision.kind === 'allowed') return null
  if (decision.kind === 'limited') {
    return NextResponse.json({ error: 'しばらく待ってから再度お試しください' }, {
      status: 429,
      headers: { 'Retry-After': String(decision.retryAfterSeconds), 'Cache-Control': 'no-store' },
    })
  }
  return NextResponse.json({ error: '現在この操作を利用できません' }, {
    status: 503,
    headers: { 'Cache-Control': 'no-store' },
  })
}
