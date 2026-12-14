import { createClient } from '@/lib/supabase/server'
import { rateLimitResponse } from '@/lib/security/rate-limit-response'
import { GET as searchUsers } from '@/app/api/users/search/route'
import { GET as searchArtists } from '@/app/api/artists/search/route'
import type { NextRequest } from 'next/server'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/security/rate-limit-response', () => ({ rateLimitResponse: jest.fn() }))
jest.mock('next/server', () => ({
  NextResponse: { json: (body: unknown, init?: ResponseInit) => Response.json(body, init) },
}))

const mockCreate = createClient as jest.MockedFunction<typeof createClient>
const mockLimit = rateLimitResponse as jest.MockedFunction<typeof rateLimitResponse>

function request(query: string) {
  return { nextUrl: new URL('http://localhost/?q=' + encodeURIComponent(query)) } as unknown as NextRequest
}
function configure(user: { id: string } | null) {
  const from = jest.fn()
  mockCreate.mockResolvedValue({ auth: { getUser: jest.fn().mockResolvedValue({ data: { user }, error: null }) }, from } as unknown as Awaited<ReturnType<typeof createClient>>)
  return from
}

beforeEach(() => jest.resetAllMocks())

describe.each([['users', searchUsers], ['artists', searchArtists]] as const)('%s search', (_name, handler) => {
  it('does not query data when limited', async () => {
    const from = configure({ id: 'fixture-authenticated-user' })
    mockLimit.mockResolvedValue(new Response(null, { status: 429 }) as unknown as NonNullable<Awaited<ReturnType<typeof rateLimitResponse>>>)
    expect((await handler(request('fixture'))).status).toBe(429)
    expect(mockLimit).toHaveBeenCalledWith('search', 'fixture-authenticated-user')
    expect(from).not.toHaveBeenCalled()
  })
  it('does not query data when unauthenticated', async () => {
    const from = configure(null)
    expect((await handler(request('fixture'))).status).toBe(401)
    expect(mockLimit).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
  })
  it('rejects oversized queries before database access', async () => {
    const from = configure({ id: 'fixture-authenticated-user' })
    expect((await handler(request('a'.repeat(129)))).status).toBe(400)
    expect(mockLimit).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
  })
})
