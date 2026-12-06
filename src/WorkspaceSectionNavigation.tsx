/** Local anchors, not client-side routing or persisted navigation state. */
export function WorkspaceSectionNavigation({ hasDataSettings = false }: { hasDataSettings?: boolean } = {}) {
  return (
    <nav aria-label="Workspace sections" className="workspace-section-nav">
      <a href="#workspace-content">Tasks</a>
      <a href="#workspace-dashboard">Dashboard</a>
      <a href="#workspace-knowledge">Knowledge</a>
      <a href="#workspace-goals">Goals</a>
      <a href="#workspace-automations">Automations</a>
      {hasDataSettings ? <a href="#workspace-data-sync">Data &amp; sync</a> : null}
    </nav>
  )
}
