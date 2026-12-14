import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { rateLimitResponse } from '@/lib/security/rate-limit-response'

export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return NextResponse.json({ error: '認証が必要です' }, { status: 401 })
  const query = req.nextUrl.searchParams.get('q')?.trim() ?? ''

  if (query.length < 2) {
    return NextResponse.json({ artists: [] })
  }

  if (query.length > 128) return NextResponse.json({ error: '検索語が長すぎます' }, { status: 400 })
  const limited = await rateLimitResponse('search', user.id)
  if (limited) return limited

  const { data, error } = await supabase
    .from('artists')
    .select('id, name')
    .eq('review_status', 'approved')
    .ilike('name', `%${query}%`)
    .order('name', { ascending: true })
    .limit(10)

  if (error) {
    return NextResponse.json({ error: '検索に失敗しました' }, { status: 500 })
  }

  return NextResponse.json({ artists: data ?? [] })
}
