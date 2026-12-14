import { cacheGet, cacheSet, withCache, withUserCache } from '@/lib/cache'

const mockGet = jest.fn()
const mockSet = jest.fn()

jest.mock('@upstash/redis', () => ({
  Redis: jest.fn(() => ({ get: mockGet, set: mockSet })),
}))

const environment = ['UPSTASH_REDIS_URL', 'UPSTASH_REDIS_TOKEN', 'RESON_CACHE_NAMESPACE'] as const
const saved = Object.fromEntries(environment.map(name => [name, process.env[name]]))

beforeEach(() => {
  mockGet.mockReset().mockResolvedValue(null)
  mockSet.mockReset().mockResolvedValue('OK')
  process.env.UPSTASH_REDIS_URL = 'https://redis.example.invalid'
  process.env.UPSTASH_REDIS_TOKEN = 'local-fixture-not-a-real-token'
  process.env.RESON_CACHE_NAMESPACE = 'test-environment'
})

afterEach(() => {
  for (const name of environment) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
})

describe('optional Redis result cache (no network)', () => {
  it('skips cache when the deployment namespace or Redis configuration is absent', async () => {
    const compute = jest.fn().mockResolvedValue('result')
    delete process.env.RESON_CACHE_NAMESPACE
    expect(await withCache('fixture', 60, compute)).toBe('result')
    process.env.RESON_CACHE_NAMESPACE = 'test-environment'
    delete process.env.UPSTASH_REDIS_TOKEN
    expect(await withCache('fixture', 60, compute)).toBe('result')
    expect(compute).toHaveBeenCalledTimes(2)
    expect(mockGet).not.toHaveBeenCalled()
    expect(mockSet).not.toHaveBeenCalled()
  })

  it('keeps environment, feature, user and shared keys separate', async () => {
    const compute = async () => 'fixture'
    await withUserCache('recommendations', 'synthetic-user-a', 'same-query', 60, compute)
    await withUserCache('recommendations', 'synthetic-user-b', 'same-query', 60, compute)
    await withUserCache('other-feature', 'synthetic-user-a', 'same-query', 60, compute)
    await withCache('same-query', 60, compute)
    process.env.RESON_CACHE_NAMESPACE = 'another-environment'
    await withUserCache('recommendations', 'synthetic-user-a', 'same-query', 60, compute)
    const keys = mockGet.mock.calls.map(([key]) => key as string)
    expect(new Set(keys).size).toBe(5)
    expect(keys.every(key => !key.includes('synthetic-user') && !key.includes('same-query'))).toBe(true)
    expect(keys[0]).toMatch(/^reson:v1:test-environment:[a-f0-9]{64}$/)
    expect(mockSet).toHaveBeenCalledWith(keys[0], 'fixture', { ex: 60 })
  })

  it('reuses a cache hit only for an identical tuple', async () => {
    const compute = jest.fn().mockResolvedValue('first')
    await withUserCache('fixture', 'fixture-user', 'query', 60, compute)
    const key = mockGet.mock.calls[0][0]
    mockGet.mockResolvedValue('first')
    expect(await withUserCache('fixture', 'fixture-user', 'query', 60, compute)).toBe('first')
    expect(mockGet).toHaveBeenLastCalledWith(key)
    expect(compute).toHaveBeenCalledTimes(1)
    expect(mockSet).toHaveBeenCalledTimes(1)
  })

  it.each([0, -1, 1.5, Infinity, 86401])('does not read or write with invalid TTL %s', async ttl => {
    expect(await withCache('fixture', ttl, async () => 'fresh')).toBe('fresh')
    await cacheSet('fixture', 'value', ttl)
    expect(mockGet).not.toHaveBeenCalled()
    expect(mockSet).not.toHaveBeenCalled()
  })

  it('does not cache a missing user identity', async () => {
    expect(await withUserCache('fixture', '', 'query', 60, async () => 'fresh')).toBe('fresh')
    expect(mockGet).not.toHaveBeenCalled()
    expect(mockSet).not.toHaveBeenCalled()
  })

  it('treats read/write errors as optional-cache failures', async () => {
    mockGet.mockRejectedValue(new Error('synthetic Redis failure'))
    mockSet.mockRejectedValue(new Error('synthetic Redis failure'))
    expect(await cacheGet('fixture')).toBeNull()
    expect(await withCache('fixture', 60, async () => 'fresh')).toBe('fresh')
    await expect(cacheSet('fixture', 'value', 60)).resolves.toBeUndefined()
  })

  it('does not cache failed computations', async () => {
    await expect(withCache('fixture', 60, async () => { throw new Error('fixture failure') }))
      .rejects.toThrow('fixture failure')
    expect(mockSet).not.toHaveBeenCalled()
  })
})
