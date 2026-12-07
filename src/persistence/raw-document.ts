// oxlint-disable-next-line quality/no-unsafe-dictionary-type -- Raw JSON keys are dynamic until the consumer validates its schema.
export type RawRecord = Record<string, unknown>

export function isRecord(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null
}

export function hasOnlyKeys(value: RawRecord, keys: ReadonlyArray<string>): boolean {
  const allowed = new Set(keys)
  return Object.keys(value).every(key => allowed.has(key))
}
