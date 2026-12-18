// What went wrong with an AI connection request, in words an AI tool can act on: the message,
// plus each invalid field's path when the CMS reports them (Payload validation errors, and the
// page composition's own checks, whose paths point into the composition, e.g.
// `composition.content.2.props.heading`). Shared by the live route and the local bridge, so both
// say the same thing.
export type Issue = { path: string; message: string }

const most = 20

export function issuesOf(error: unknown): Issue[] {
  const data = (error as { data?: { errors?: unknown } } | null)?.data
  const errors = Array.isArray(data?.errors) ? data.errors : []
  return errors
    .map((e: { path?: unknown; message?: unknown }) => ({
      path: typeof e?.path === 'string' ? e.path : '',
      message: typeof e?.message === 'string' ? e.message : '',
    }))
    .filter((e) => e.message)
}

// "The following field is invalid: composition (composition.content.0.props.heading: Required)".
export function withIssues(message: string, issues: Issue[]): string {
  if (!issues.length) return message
  const listed = issues
    .slice(0, most)
    .map((e) => (e.path ? `${e.path}: ${e.message}` : e.message))
    .join('; ')
  const more = issues.length > most ? `; and ${issues.length - most} more` : ''
  return `${message} (${listed}${more})`
}
