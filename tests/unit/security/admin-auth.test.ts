import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/admin/auth'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>

function configure(user: { id: string } | null, role: unknown, authError: unknown = null, roleError: unknown = null) {
  const eq = jest.fn().mockReturnValue({ single: jest.fn().mockResolvedValue({ data: role, error: roleError }) })
  const from = jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ eq }) })
  const supabase = { auth: { getUser: jest.fn().mockResolvedValue({ data: { user }, error: authError }) }, from }
  mockCreateClient.mockResolvedValue(supabase as unknown as Awaited<ReturnType<typeof createClient>>)
  return { from, eq }
}

describe('admin authorization', () => {
  beforeEach(() => jest.clearAllMocks())

  it('does not query administrator privileges for an unauthenticated session', async () => {
    const client = configure(null, null)
    expect((await requireAdmin()).isAdmin).toBe(false)
    expect(client.from).not.toHaveBeenCalled()
  })

  it('fails closed when authentication returns an error', async () => {
    const client = configure({ id: 'fixture-user' }, { is_admin: true }, { message: 'unavailable' })
    expect((await requireAdmin()).isAdmin).toBe(false)
    expect(client.from).not.toHaveBeenCalled()
  })

  it.each([
    { role: null, error: null, expected: false },
    { role: { is_admin: false }, error: null, expected: false },
    { role: { is_admin: 'true' }, error: null, expected: false },
    { role: { is_admin: true }, error: { message: 'unavailable' }, expected: false },
    { role: { is_admin: true }, error: null, expected: true },
  ])('requires an error-free, affirmative role result: $expected', async ({ role, error, expected }) => {
    const client = configure({ id: 'fixture-user' }, role, null, error)
    expect((await requireAdmin()).isAdmin).toBe(expected)
    expect(client.from).toHaveBeenCalledWith('users')
    expect(client.eq).toHaveBeenCalledWith('id', 'fixture-user')
  })
})
