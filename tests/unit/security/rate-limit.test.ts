import { checkUserRateLimit } from '@/lib/security/rate-limit'
import { rateLimitResponse } from '@/lib/security/rate-limit-response'

const mockEval = jest.fn()
jest.mock('@upstash/redis', () => ({ Redis: jest.fn(() => ({ eval: mockEval })) }))
jest.mock('next/server', () => ({
  NextResponse: { json: (body: unknown, init?: ResponseInit) => Response.json(body, init) },
}))

const envNames = ['RESON_RATE_LIMIT_MODE', 'RESON_RATE_LIMIT_NAMESPACE', 'UPSTASH_REDIS_URL', 'UPSTASH_REDIS_TOKEN'] as const
const saved = Object.fromEntries(envNames.map(name => [name, process.env[name]]))

beforeEach(() => {
  mockEval.mockReset().mockResolvedValue([1, 60])
  process.env.RESON_RATE_LIMIT_MODE = 'enforce'
  process.env.RESON_RATE_LIMIT_NAMESPACE = 'fixture'
  process.env.UPSTASH_REDIS_URL = 'https://redis.example.invalid'
  process.env.UPSTASH_REDIS_TOKEN = 'synthetic-fixture'
})

afterEach(() => {
  for (const name of envNames) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
})

describe('Redis request limits', () => {
  it('leaves staged opt-in disabled without touching Redis', async () => {
    delete process.env.RESON_RATE_LIMIT_MODE
    expect(await checkUserRateLimit('search', 'fixture-user')).toEqual({ kind: 'allowed' })
    expect(mockEval).not.toHaveBeenCalled()
  })

  it('isolates authenticated identity, deployment and policy', async () => {
    await checkUserRateLimit('search', 'fixture-a')
    await checkUserRateLimit('search', 'fixture-b')
    await checkUserRateLimit('studentVerification', 'fixture-a')
    process.env.RESON_RATE_LIMIT_NAMESPACE = 'other'
    await checkUserRateLimit('search', 'fixture-a')
    const keys = mockEval.mock.calls.map((call) => call[1][0])
    expect(new Set(keys).size).toBe(4)
    expect(keys.every(key => !key.includes('fixture-a') && !key.includes('fixture-b'))).toBe(true)
    expect(keys[0]).toMatch(/^reson:rate:v1:fixture:[a-f0-9]{64}$/)
  })

  it('returns retry and no-store headers when limited', async () => {
    mockEval.mockResolvedValue([0, 12])
    const response = await rateLimitResponse('search', 'fixture-user')
    expect(response?.status).toBe(429)
    expect(response?.headers.get('Retry-After')).toBe('12')
    expect(response?.headers.get('Cache-Control')).toBe('no-store')
  })

  it('fails closed on provider errors', async () => {
    mockEval.mockRejectedValue(new Error('synthetic provider failure'))
    const response = await rateLimitResponse('search', 'fixture-user')
    expect(response?.status).toBe(503)
    expect(response?.headers.get('Cache-Control')).toBe('no-store')
  })

  it.each([null, [2, 60], [1, 0], [0, 1000], ['1', 60]].map(value => ({ value })))('rejects unexpected provider result $value', async ({ value }) => {
    mockEval.mockResolvedValue(value)
    expect(await checkUserRateLimit('search', 'fixture-user')).toEqual({ kind: 'unavailable' })
  })

  it('fails closed on missing enforcement config or invalid identity', async () => {
    expect(await checkUserRateLimit('search', '')).toEqual({ kind: 'unavailable' })
    delete process.env.RESON_RATE_LIMIT_NAMESPACE
    expect(await checkUserRateLimit('search', 'fixture-user')).toEqual({ kind: 'unavailable' })
    expect(mockEval).not.toHaveBeenCalled()
  })
})
