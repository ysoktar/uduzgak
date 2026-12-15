import { useState } from 'react'
import { errorMessage } from './workspace-ui-error'

/** Selection survives filters; commands receive only the currently visible IDs. */
function useSelection(visibleIds: Array<string>, reportError: (message: string | null) => void) {
  const [ids, setIds] = useState<Array<string>>([])
  const visibleSet = new Set(visibleIds)
  const selected = ids.filter(id => visibleSet.has(id))
  const selectedSet = new Set(selected)

  function change(id: string, checked: boolean) {
    setIds(current => checked
      ? current.includes(id) ? current : [...current, id]
      : current.filter(candidate => candidate !== id))
  }

  function changeAll(checked: boolean) {
    setIds(current => {
      const next = new Set(current)
      for (const id of visibleIds) {
        if (checked) {next.add(id)}
        else {next.delete(id)}
      }
      return [...next]
    })
  }

  function run(action: () => void | boolean) {
    try {
      if (action() === false) {return false}
      setIds([])
      reportError(null)
      return true
    } catch (error) {
      reportError(errorMessage(error))
      return false
    }
  }

  return {
    selected, selectedSet, visibleSet,
    allSelected: visibleIds.length > 0 && visibleIds.every(id => selectedSet.has(id)),
    change, changeAll, replace: setIds, run,
  }
}

export function useTaskBulkSelection(
  visibleIds: Array<string>,
  archivedIds: Array<string>,
  reportError: (message: string | null) => void,
) {
  const active = useSelection(visibleIds, reportError)
  const archived = useSelection(archivedIds, reportError)
  const [enabled, setEnabled] = useState(false)
  const [deletePending, setDeletePending] = useState(false)

  function change(id: string, checked: boolean) {
    if (checked) {setEnabled(true)}
    active.change(id, checked)
  }

  function changeAll(checked: boolean) {
    if (checked) {setEnabled(true)}
    active.changeAll(checked)
  }

  function select(ids: Array<string>) {
    if (ids.length === 0) {return}
    setEnabled(true)
    active.replace(ids)
    setDeletePending(false)
  }

  function exit() {
    active.replace([])
    setDeletePending(false)
    setEnabled(false)
  }

  function run(action: () => void | boolean) {
    if (active.run(action)) {setDeletePending(false)}
  }

  return {
    active: { ...active, change, changeAll, run },
    archived: {
      ...archived,
      changeAll: (checked: boolean) => archived.replace(checked ? archivedIds : []),
    },
    enabled, deletePending, setDeletePending, select, exit,
  }
}
