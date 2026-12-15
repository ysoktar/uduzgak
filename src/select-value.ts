/** Validate a DOM select value before passing it to a typed command. */
export function selectValue<T extends string>(value: string, choices: ReadonlyArray<T>, accept: (choice: T) => void): void {
  const choice = choices.find(candidate => candidate === value)
  if (choice !== undefined) {accept(choice)}
}

export const taskStatuses = ['todo', 'doing', 'done'] as const
export const taskPriorities = ['low', 'normal', 'high'] as const
