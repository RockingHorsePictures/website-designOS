import { feedResponse } from '@/public-site/feed'

export const dynamic = 'force-dynamic'
export const GET = (
  _: Request,
  { params }: { params: Promise<{ view: string; locale: string }> },
) => feedResponse(params)
