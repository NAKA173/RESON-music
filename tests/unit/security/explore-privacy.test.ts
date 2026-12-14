import { createClient } from '@/lib/supabase/server'
import { GET } from '@/app/api/explore/route'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('next/server', () => ({
  NextResponse: { json: (body: unknown, init?: ResponseInit) => Response.json(body, init) },
}))
const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>

function configure(user: { id: string } | null, settings: unknown, settingsError: unknown = null) {
  const tracks = [
    { id: 'a', title: 'Fixture A', duration_sec: 100, cumulative_plays: 200, artists: null,
      track_genres: [{ genres: { id: 'genre-a', name: 'Genre A' } }] },
    { id: 'b', title: 'Fixture B', duration_sec: 100, cumulative_plays: 200, artists: null,
      track_genres: [{ genres: { id: 'genre-b', name: 'Genre B' } }] },
  ]
  const trackQuery = {
    select: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    lte: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    limit: jest.fn().mockResolvedValue({ data: tracks, error: null }),
  }
  const settingsEq = jest.fn().mockReturnValue({
    maybeSingle: jest.fn().mockResolvedValue({ data: settings, error: settingsError }),
  })
  const historyEq = jest.fn().mockResolvedValue({ data: [{ track_id: 'fixture-history' }] })
  const from = jest.fn((table: string) => {
    switch (table) {
      case 'tracks': return trackQuery
      case 'user_settings': return { select: jest.fn().mockReturnValue({ eq: settingsEq }) }
      case 'play_events': return { select: jest.fn().mockReturnValue({ eq: historyEq }) }
      case 'track_genres': return { select: jest.fn().mockReturnValue({
        in: jest.fn().mockResolvedValue({ data: [{ genre_id: 'genre-b' }] }),
      }) }
      default: throw new Error('Unexpected fixture table')
    }
  })
  const client = { from, auth: { getUser: jest.fn().mockResolvedValue({ data: { user }, error: null }) } }
  mockCreateClient.mockResolvedValue(client as unknown as Awaited<ReturnType<typeof createClient>>)
  return { from, historyEq, settingsEq }
}

describe('Explore listening-data consent', () => {
  beforeEach(() => jest.clearAllMocks())

  it.each([
    { user: null, settings: null, error: null },
    { user: { id: 'fixture-user' }, settings: null, error: null },
    { user: { id: 'fixture-user' }, settings: { listening_data_use: false }, error: null },
    { user: { id: 'fixture-user' }, settings: { listening_data_use: true }, error: { message: 'unavailable' } },
  ])('does not read personal history without valid opt-in', async ({ user, settings, error }) => {
    const fixture = configure(user, settings, error)
    const response = await GET()
    expect(response.status).toBe(200)
    expect((await response.json()).tracks.map((track: { id: string }) => track.id)).toEqual(['a', 'b'])
    expect(fixture.from).not.toHaveBeenCalledWith('play_events')
    expect(fixture.from).not.toHaveBeenCalledWith('track_genres')
  })

  it('uses only the opted-in current user history', async () => {
    const fixture = configure({ id: 'fixture-user' }, { listening_data_use: true })
    const response = await GET()
    expect(response.status).toBe(200)
    expect((await response.json()).tracks.map((track: { id: string }) => track.id)).toEqual(['b', 'a'])
    expect(fixture.settingsEq).toHaveBeenCalledWith('user_id', 'fixture-user')
    expect(fixture.historyEq).toHaveBeenCalledWith('user_id', 'fixture-user')
  })
})
