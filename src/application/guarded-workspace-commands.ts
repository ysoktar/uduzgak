export type CommandOutcome<T> = { ok: true; value: T } | { ok: false }

/** Invoke one typed command and report its actual outcome at the UI boundary. */
export function executeWorkspaceCommand<T>(
  action: () => T,
  reportError: (message: string | null) => void,
): CommandOutcome<T> {
  try {
    const value = action()
    reportError(null)
    return { ok: true, value }
  } catch (error) {
    reportError(error instanceof Error ? error.message : 'Workspace command failed')
    return { ok: false }
  }
}
