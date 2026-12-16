// The stored keys of a form's fields and choices, made from their labels when left empty
// ("Company size" → company_size). Answers are stored under a field's key, so a key is kept once
// set: renaming a label does not change it.
export const keyPattern = /^[a-z][a-z0-9_]{0,39}$/

// Field keys start with a letter; choice values (`choice`) need not.
export function keyFromLabel(
  label: unknown,
  taken: ReadonlySet<string> = new Set(),
  choice = false,
): string {
  const base =
    String(label ?? '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .replace(/^(?=[0-9])/, choice ? '' : 'field_')
      .slice(0, 36)
      .replace(/_+$/, '') || 'field'
  let key = base
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`
  return key
}

type Row = { id?: string | null; label?: unknown; name?: unknown; value?: unknown }
type FormRow = Row & { options?: Row[] | null }
const empty = (v: unknown) => v === undefined || v === null || v === ''

// Fills empty field keys and choice values in place. A row that already had a key keeps it, even
// when a client leaves it out.
export function fillFormKeys(
  fields: FormRow[] | null | undefined,
  previous: FormRow[] | null | undefined = [],
): void {
  if (!Array.isArray(fields)) return
  const before = new Map((previous ?? []).filter((r) => r.id).map((r) => [r.id, r]))
  const taken = new Set(fields.map((f) => f.name).filter((n): n is string => !empty(n)) as string[])
  for (const field of fields) {
    if (empty(field.name)) {
      const kept = field.id ? before.get(field.id)?.name : undefined
      field.name =
        !empty(kept) && !taken.has(kept as string) ? kept : keyFromLabel(field.label, taken)
      taken.add(field.name as string)
    }
    if (!Array.isArray(field.options)) continue
    const values = new Set(
      field.options.map((o) => o.value).filter((v): v is string => !empty(v)) as string[],
    )
    for (const option of field.options)
      if (empty(option.value)) {
        option.value = keyFromLabel(option.label, values, true)
        values.add(option.value as string)
      }
  }
}

// Each field needs its own key; returns the first one used twice.
export function duplicateKey(fields: { name?: unknown }[] | null | undefined): string | null {
  const seen = new Set<string>()
  for (const { name } of fields ?? []) {
    if (empty(name)) continue
    if (seen.has(String(name))) return String(name)
    seen.add(String(name))
  }
  return null
}
