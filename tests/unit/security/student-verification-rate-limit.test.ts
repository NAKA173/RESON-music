import type { NextRequest } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/email'
import { rateLimitResponse } from '@/lib/security/rate-limit-response'
import { POST } from '@/app/api/student/verify/request/route'

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(),
  createServiceClient: jest.fn(),
}))
jest.mock('@/lib/email', () => ({ sendEmail: jest.fn() }))
jest.mock('@/lib/security/rate-limit-response', () => ({ rateLimitResponse: jest.fn() }))
jest.mock('@/lib/student/verify', () => ({
  isEdJpEmail: (value: string) => value === 'fixture@example.ed.jp',
  generateVerificationCode: jest.fn(),
  hashVerificationCode: jest.fn(),
  codeExpiresAt: jest.fn(),
}))
jest.mock('next/server', () => ({
  NextResponse: { json: (body: unknown, init?: ResponseInit) => Response.json(body, init) },
}))

const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>
const mockLimit = rateLimitResponse as jest.MockedFunction<typeof rateLimitResponse>

function request(body: unknown) {
  return { json: async () => body } as unknown as NextRequest
}

beforeEach(() => {
  jest.resetAllMocks()
  mockCreateClient.mockResolvedValue({
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'fixture-user' } }, error: null }) },
  } as unknown as Awaited<ReturnType<typeof createClient>>)
})

describe('student verification request quota', () => {
  it.each([429, 503])('does not persist a code or send email when the quota guard returns %i', async status => {
    mockLimit.mockResolvedValue(new Response(null, { status }) as unknown as NonNullable<Awaited<ReturnType<typeof rateLimitResponse>>>)
    const response = await POST(request({ school_email: 'fixture@example.ed.jp' }))
    expect(response.status).toBe(status)
    expect(mockLimit).toHaveBeenCalledWith('studentVerification', 'fixture-user')
    expect(createServiceClient).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('rejects non-string email input before quota or mail operations', async () => {
    const response = await POST(request({ school_email: 123 }))
    expect(response.status).toBe(400)
    expect(mockLimit).not.toHaveBeenCalled()
    expect(createServiceClient).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })
})
