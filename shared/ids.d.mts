export function newId(): string
export function readId(text: unknown): string | undefined
export function newKey(): string
export function readKey(text: unknown): string
export function lettersOf(bytes: Uint8Array): string
export interface InviteLink { id?: string; from?: string; once?: string }
export function readInvite(text: string): InviteLink
export function writeInvite(link: { id: string; from: string; once?: string }): string
export function validUsername(text: unknown): text is string
