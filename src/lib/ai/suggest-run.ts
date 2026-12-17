import { APIError, type Payload, type TypedUser, type Where } from 'payload'
import { randomBytes, randomUUID } from 'node:crypto'
import { runAIRequest } from '../ai-live/request'
import { defaultLocale, enabledLocales, isLocale } from '../locales'
import type { Strategy } from '../strategy-check'
import { askForSuggestions } from './spend'
import {
  changeFor,
  checkSuggestion,
  isSuggestCollection,
  isSuggestKind,
  plainTextFields,
  rationaleFor,
  requestFor,
  suggestCollections,
  suggestionsFrom,
  type Candidate,
  type Fact,
  type SuggestInput,
  type Suggestion,
} from './suggest'

// The server side of AI suggestions (/api/ai-suggest): who may ask, what the AI is given, and
// accepting one as a draft through the AI change log (Overview → Changes by AI, with Undo).

// Administrators, editors and contributors (owner decision); never reviewers or AI accounts.
export const canSuggest = (user: { role?: string | null } | null | undefined) =>
  user?.role === 'admin' || user?.role === 'editor' || user?.role === 'contributor'

// The account accepted suggestions are written as: an AI account, so the AI's field rules apply
// (it can't approve, unlock, verify facts or publish) and the change is listed under Changes by
// AI with Undo. Nobody signs in with it.
const suggestionsEmail = 'designos-ai-suggestions@connection.invalid'
export async function suggestionsAIUser(payload: Payload): Promise<TypedUser> {
  const found = (
    await payload.find({
      collection: 'users',
      where: { email: { equals: suggestionsEmail } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      showHiddenFields: true,
    })
  ).docs[0]
  const user =
    found ??
    (await payload.create({
      collection: 'users',
      overrideAccess: true,
      data: {
        name: 'AI — suggestions',
        email: suggestionsEmail,
        password: randomBytes(48).toString('base64url'),
        role: 'ai',
        aiReadOnly: false,
      },
    }))
  return { ...user, collection: 'users' } as TypedUser
}

export type SuggestArgs = {
  collection: unknown
  id: unknown
  kind: unknown
  locale?: unknown
  targetLocale?: unknown
}

export async function loadSuggestInput(
  payload: Payload,
  user: TypedUser,
  args: SuggestArgs,
): Promise<SuggestInput> {
  if (!canSuggest(user))
    throw new APIError('Administrators, editors and contributors can use suggestions.', 403)
  const { collection, kind } = args
  if (!isSuggestCollection(collection))
    throw new APIError('Suggestions are for pages, services, case studies and posts.', 400)
  if (!isSuggestKind(kind)) throw new APIError('Unknown kind of suggestion.', 400)
  const id = Number(args.id)
  if (!Number.isSafeInteger(id) || id < 1) throw new APIError('Unknown record.', 400)
  const settings = (await payload.findGlobal({
    slug: 'site-settings',
    depth: 0,
    overrideAccess: true,
  })) as { languages?: unknown; companyName?: string }
  const languages = enabledLocales(settings)
  const locale =
    isLocale(args.locale) && languages.includes(args.locale) ? args.locale : defaultLocale
  const targetLocale =
    kind === 'translate'
      ? isLocale(args.targetLocale) &&
        languages.includes(args.targetLocale) &&
        args.targetLocale !== locale
        ? args.targetLocale
        : null
      : undefined
  if (targetLocale === null) throw new APIError('Choose another of the site’s languages.', 400)
  const read = (lang: string) =>
    payload
      .findByID({
        collection,
        id,
        draft: true,
        depth: 0,
        locale: lang,
        fallbackLocale: false,
        user,
        overrideAccess: false,
      } as never)
      .catch(() => null) as Promise<Record<string, unknown> | null>
  const record = await read(locale)
  if (!record) throw new APIError('That record was not found.', 404)
  const facts = (
    await payload.find({
      collection: 'approved-facts',
      where: { verification: { equals: 'verified' } },
      limit: 200,
      depth: 0,
      sort: 'id',
      overrideAccess: true,
    })
  ).docs.map((fact) => ({ id: Number(fact.id), statement: String(fact.statement ?? '') }))
  const strategy = (await payload.findGlobal({
    slug: 'search-profile',
    depth: 0,
    overrideAccess: true,
  })) as Strategy
  const candidates: Candidate[] = []
  if (kind === 'links')
    for (const other of suggestCollections) {
      const where: Where = { 'seo.noindex': { not_equals: true } }
      if (other === collection) where.id = { not_equals: id }
      const found = await payload.find({
        collection: other,
        where,
        limit: 40,
        depth: 0,
        draft: true,
        locale,
        sort: '-updatedAt',
        user,
        overrideAccess: false,
      } as never)
      for (const doc of found.docs as unknown as Record<string, unknown>[])
        if (doc.visibility !== 'password' && doc.isTemplate !== true)
          candidates.push({
            ref: `${other}:${doc.id}`,
            title: String(doc.title ?? ''),
            summary: String(doc.summary ?? doc.description ?? '').slice(0, 200),
          })
    }
  const config = payload.collections[collection].config
  return {
    kind,
    collection,
    record,
    locale,
    ...(targetLocale ? { targetLocale, target: (await read(targetLocale)) ?? {} } : {}),
    facts,
    strategy,
    candidates,
    textFields: plainTextFields(config.fields as never),
    siteName: settings.companyName || '',
  }
}

export type Suggested =
  | { status: 'ok'; suggestions: Suggestion[]; facts: Fact[]; refused?: boolean }
  | { status: 'limit' | 'budget' | 'off' }

export async function suggest(
  payload: Payload,
  user: TypedUser,
  args: SuggestArgs,
): Promise<Suggested> {
  const input = await loadSuggestInput(payload, user, args)
  const asked = await askForSuggestions(payload, requestFor(input))
  if (asked.status !== 'ok') return asked
  if (asked.result.refused) return { status: 'ok', suggestions: [], facts: [], refused: true }
  const suggestions = suggestionsFrom(input, asked.result.data)
  // The facts the suggestions cite, so the person can see what each is based on.
  const cited = new Set(suggestions.flatMap((s) => s.factIds))
  return { status: 'ok', suggestions, facts: input.facts.filter((f) => cited.has(f.id)) }
}

// Accepting: the suggestion is checked again against the record as it is now, then written as a
// draft by the suggestions AI account, refused if anyone saved the record since it was loaded.
// Optimise passes its batch and its own rationale.
export async function acceptSuggestion(
  payload: Payload,
  person: TypedUser,
  args: SuggestArgs & { suggestion: unknown; expectedUpdatedAt: unknown },
  batch?: { batchId: string; batchName: string; rationale: string },
) {
  const given = (args.suggestion ?? {}) as Partial<Suggestion>
  const input = await loadSuggestInput(payload, person, {
    ...args,
    kind: given.kind,
    targetLocale: given.kind === 'translate' ? given.locale : undefined,
  })
  const checked = checkSuggestion(input, given)
  if (!checked?.action)
    throw new APIError(
      'This suggestion no longer applies to the record. Ask for suggestions again.',
      409,
    )
  const current = checked.locale === input.locale ? input.record : (input.target ?? {})
  let data: Record<string, unknown>
  try {
    data = changeFor(checked, current)
  } catch (error) {
    throw new APIError(error instanceof Error ? error.message : 'This no longer applies.', 409)
  }
  const ai = await suggestionsAIUser(payload)
  const saved = (await runAIRequest(
    payload,
    ai,
    {
      action: 'update',
      collection: input.collection,
      id: Number(args.id),
      data,
      locale: checked.locale,
      expectedUpdatedAt: typeof args.expectedUpdatedAt === 'string' ? args.expectedUpdatedAt : '',
      requestId: randomUUID(),
      rationale: batch?.rationale ?? rationaleFor(checked, String(person.name || person.email)),
      ...(batch ? { batchId: batch.batchId, batchName: batch.batchName } : {}),
    },
    { readOnly: false, live: true },
  )) as { updatedAt?: string }
  return { updatedAt: saved.updatedAt ?? null, suggestion: checked }
}
