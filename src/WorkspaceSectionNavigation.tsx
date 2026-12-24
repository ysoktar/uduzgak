import { useLayoutEffect, useSyncExternalStore } from 'react'

import { WorkspaceIcon } from './WorkspaceIcon'

const sections = [
  ['workspace-content', 'Tasks'],
  ['workspace-dashboard', 'Dashboard'],
  ['workspace-goals', 'Goals'],
  ['workspace-automations', 'Automations'],
  ['workspace-data-sync', 'Data & sync'],
] as const

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

function readFragment() {
  return window.location.hash.slice(1)
}

export function WorkspaceSectionNavigation({ hasDataSettings = false }: { hasDataSettings?: boolean } = {}) {
  const fragment = useSyncExternalStore(subscribe, readFragment, () => '')
  const links = sections.filter(([id]) => hasDataSettings || id !== 'workspace-data-sync')
  // Project management, filters and other in-page anchors belong to Tasks.
  const active = links.find(([id]) => id === fragment)?.[0] ?? 'workspace-content'
  useLayoutEffect(() => {
    if (fragment === active) {document.getElementById(active)?.focus()}
  }, [active, fragment])
  return (
    <>
      <a className="skip-link" href={`#${active}`}>Skip to workspace content</a>
      <nav data-section={active} aria-label="Workspace sections" className="workspace-section-nav">
        {links.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={active === id ? 'page' : undefined}><WorkspaceIcon name={id} />{label}</a>
        ))}
      </nav>
    </>
  )
}
