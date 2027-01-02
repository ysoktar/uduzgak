import { useEffect, useEffectEvent, useRef } from 'react'
import { acceptInvitation, endInvitation } from './connections'
import { Icon } from './icons'
import { open, useWorkspace } from './workspace'

/** Folders that someone shared with you. They wait at the top of the root folder until you answer. */
export function Invitations() {
  const { me, home, invitations, perform } = useWorkspace()
  return invitations.map(invitation => <div key={invitation.id} className="notice" role="status">
    <span><strong>{invitation.owner}</strong> shares the folder <strong>{invitation.name}</strong> with you.</span>
    <button type="button" className="primary" aria-label={'Add ' + invitation.name} onClick={() => {
      void perform(async () => open(await acceptInvitation(me, invitation), home))
    }}>Add it</button>
    <button type="button" className="quiet" aria-label={'Not now, ' + invitation.name} onClick={() => {void perform(() => endInvitation(invitation.id))}}>Not now</button>
  </div>)
}

/** Says it once when a new one arrives, wherever you are. */
export function InvitationLink() {
  const { invitations, notify } = useWorkspace()
  const seen = useRef<Set<string>>(null)
  const ids = invitations.map(({ id }) => id).join()
  const tell = useEffectEvent(() => {
    const fresh = seen.current ? invitations.find(({ id }) => !seen.current?.has(id)) : undefined
    seen.current = new Set([...seen.current ?? [], ...invitations.map(({ id }) => id)])
    if (fresh && !['', '#/'].includes(location.hash)) {notify(fresh.owner + ' shares “' + fresh.name + '” with you. It is in your root folder.')}
  })
  useEffect(() => tell(), [ids])
  if (!invitations.length) {return null}
  return <a className="side-link" href="#/"><Icon name="people" /><span>New for you</span><small>{invitations.length}</small></a>
}
