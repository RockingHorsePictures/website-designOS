import { APIError, type PayloadRequest } from 'payload'
import { isAI } from './access'

// Every change an AI account makes goes through the Design OS AI bridge (src/lib/ai-live/request,
// used by `npm run ai:request` and the MCP tools). The bridge checks the record has not changed
// since the AI read it, logs what it replaced and makes it undoable. It marks its calls with this
// symbol in the request context, which no HTTP client can forge; content hooks refuse any other AI
// write (REST, GraphQL, version restore, duplicate, or a custom route acting as the AI account).
// Symbol.for, so every copy of this module the bundler makes agrees on it. Request context is
// only ever set by server code, so a client still cannot supply it.
export const aiBridge = Symbol.for('designos.ai-bridge')

export const viaAIBridge = (req: PayloadRequest) => req.context?.aiBridge === aiBridge

export function requireAIBridge(req: PayloadRequest) {
  if (isAI(req.user) && !viaAIBridge(req))
    throw new APIError(
      'AI changes go through the Design OS AI bridge (npm run ai:request, or the MCP tools), so they are checked against newer edits, logged and can be undone.',
      403,
    )
}
