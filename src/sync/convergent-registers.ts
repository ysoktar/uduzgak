export interface RegisterChange {
  id: string
  actor: string
  clock: number
  entity: string
  field: string
  value: string | number | boolean | null
}
export function parseRegisterChange(input: unknown): RegisterChange {
  if (!input || typeof input !== 'object' ||
      !('id' in input) || !('actor' in input) || !('entity' in input) ||
      !('field' in input) || !('clock' in input) || !('value' in input)) {
    throw new Error('Invalid register change')
  }
  const change = input
  if (typeof change.id !== 'string' || !change.id ||
      typeof change.actor !== 'string' || !change.actor ||
      typeof change.entity !== 'string' || !change.entity ||
      typeof change.field !== 'string' || !change.field ||
      typeof change.clock !== 'number' || !Number.isSafeInteger(change.clock) || change.clock < 0 ||
      (change.value !== null && typeof change.value !== 'string' &&
        typeof change.value !== 'number' && typeof change.value !== 'boolean') ||
      (typeof change.value === 'number' && !Number.isFinite(change.value)))
    {throw new Error('Invalid register change')}
  const { id, actor, clock, entity, field, value } = change
  return { id, actor, clock, entity, field, value }
}
function ordinal(a: string, b: string): number {
  return a === b ? 0 : a < b ? -1 : 1
}
function equivalent(a: RegisterChange, b: RegisterChange): boolean {
  return a.id === b.id && a.actor === b.actor && a.clock === b.clock &&
    a.entity === b.entity && a.field === b.field && a.value === b.value
}
function compare(a: RegisterChange, b: RegisterChange): number {
  return a.clock - b.clock || ordinal(a.actor, b.actor) || ordinal(a.id, b.id)
}
/** Immutable set-union of uniquely identified register operations. */
export function mergeRegisterChanges(
  left: ReadonlyArray<RegisterChange>, right: ReadonlyArray<RegisterChange>,
): Array<RegisterChange> {
  const seen = new Map<string, RegisterChange>()
  for (const input of [...left, ...right]) {
    const change = parseRegisterChange(input)
    const previous = seen.get(change.id)
    if (previous && !equivalent(previous, change))
      {throw new Error('Conflicting change identity')}
    seen.set(change.id, change)
  }
  return [...seen.values()].sort((a,b) => ordinal(a.id, b.id))
}
/** Experimental scalar-register CRDT: nested values and Workspace replay are not yet supported. */
export function materializeRegisters(
  changes: ReadonlyArray<RegisterChange>,
): Record<string, Record<string, string | number | boolean | null>> {
  const byEntity = new Map<string, Map<string, RegisterChange>>()
  for (const change of mergeRegisterChanges(changes, [])) {
    const fields = byEntity.get(change.entity) ?? new Map<string, RegisterChange>()
    const prior = fields.get(change.field)
    if (!prior || compare(change, prior) > 0) {fields.set(change.field, change)}
    byEntity.set(change.entity, fields)
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Null-prototype dictionary prevents prototype-key collisions for arbitrary entity IDs.
  const output = Object.create(null) as Record<string, Record<string, RegisterChange['value']>>
  for (const [entity, fields] of byEntity) {
    const deletion = fields.get('$deleted')
    const latestEdit = [...fields.values()].filter(change => change.field !== '$deleted')
      .sort(compare).at(-1)
    if (deletion?.value === true && (!latestEdit || compare(deletion, latestEdit) >= 0)) {continue}
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Field names are untrusted; keep the dictionary free of inherited properties.
    const result = Object.create(null) as Record<string, RegisterChange['value']>
    for (const [field, change] of fields) {
      if (field !== '$deleted') {result[field] = change.value}
    }
    output[entity] = result
  }
  return output
}
