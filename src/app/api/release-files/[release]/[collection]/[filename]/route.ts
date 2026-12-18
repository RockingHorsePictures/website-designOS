import { cms } from '@/lib/cms'
import { releaseFileResponse } from '@/lib/release-assets'

// A file as one site release holds it: the addresses pages receive (releaseFiles in
// src/lib/release-cache.ts), so a release's images never change when the workspace stores a new
// file under the same name.
type Params = { params: Promise<{ release: string; collection: string; filename: string }> }
export async function GET(request: Request, { params }: Params) {
  const { release, collection, filename } = await params
  const payload = await cms()
  const { user } = await payload.auth({ headers: request.headers })
  return releaseFileResponse(
    payload,
    { user, headers: request.headers },
    Number(release),
    collection,
    filename,
  )
}
