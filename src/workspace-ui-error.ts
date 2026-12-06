export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unable to complete action'
}
