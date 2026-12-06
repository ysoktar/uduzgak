import type { Task } from '../domain/task'
import type { ChangeOutboxBackend } from '../persistence/durable-change-outbox'
import type { createEncryptedInbox } from '../persistence/encrypted-inbox'
import { pullEncryptedChanges } from '../persistence/pull-encrypted-changes'
import { refreshRoomRegisterCache } from './authenticated-room-register-cache'
import { previewTaskRegisterChanges } from './task-change-preview'

import type { PreviewedTaskChange } from './task-change-preview'

type Inbox=ReturnType<typeof createEncryptedInbox>
type Downloader={download(room:string):Promise<Array<{id:string;ciphertext:Uint8Array}>>}
/** Explicit read-only remote preview. Never uploads or applies to Workspace state. */
export async function previewRemoteRoom(
  inbox:Inbox,backend:ChangeOutboxBackend,client:Downloader,
  room:string,secret:string,tasks:ReadonlyArray<Task>,
):Promise<Array<PreviewedTaskChange>>{
  const { snapshot } = await refreshRoomRegisterCache(inbox, backend, room, secret,
    () => pullEncryptedChanges(inbox, client, room))
  return previewTaskRegisterChanges(tasks,snapshot)
}
