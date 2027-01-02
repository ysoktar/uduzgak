import { createKey, fromPassword, fromRecovery, lockAgain, openKey } from '../shared/keys.mjs'
import type { Identity } from '../shared/keys.mjs'
import { ApiError, changeAccount } from './api'
import type { Account } from './api'
import { store } from './store'

export type { Identity }

/** Someone who just signed in. "code" is their recovery code, when the account is new. */
export interface Entered { account: Account; identity: Identity; code?: string }

/** The browser keeps the key so that the page can use it, but not read it. Signing out deletes it. */
export async function findIdentity(username: string): Promise<Identity | undefined> {
  // eslint-disable-next-line typescript/no-unsafe-return -- only the line below writes it
  return store<Identity | undefined>('keys', 'readonly', keys => keys.get(username))
}
export async function keepIdentity(identity: Identity) {
  await store('keys', 'readwrite', keys => keys.put(identity, identity.username))
}
export async function forgetIdentities() {
  await store('keys', 'readwrite', keys => keys.clear())
}

export function checkPassword(password: string) {
  if (password.length < 12) {throw new ApiError(400, 'A password needs at least 12 characters.')}
}

/** The website is asked only with what was made from the password. The password itself stays here. */
export async function signIn(username: string, password: string): Promise<Entered> {
  const opener = await fromPassword(username, password)
  const account = await changeAccount('account/login', { username: opener.username, proof: opener.proof })
  return { account, identity: await openKey(account.locked ?? '', opener) }
}

export async function signUp(username: string, password: string, profile: { name: string; email: string }): Promise<Entered> {
  checkPassword(password)
  const { account: made, identity, code } = await createKey(await fromPassword(username, password))
  return { account: await changeAccount('account/register', { ...made, ...profile }), identity, code }
}

/** Opens the key with the recovery code, and locks it with a new password. */
export async function recover(name: string, code: string, password: string): Promise<Entered> {
  checkPassword(password)
  const [spare, next] = [await fromRecovery(name, code), await fromPassword(name, password)]
  const { username, proof } = spare
  const { locked = '' } = await changeAccount('account/recover', { username, proof })
  const identity = await openKey(locked, spare)
  return { account: await changeAccount('account/recover', { username, proof, lock: await lockAgain(locked, spare, next) }), identity }
}

/** With a link from an email. Nobody can open the old key without a password or code, so this makes a new one. */
export async function resetPassword(username: string, secret: string, password: string): Promise<Entered> {
  checkPassword(password)
  const { account: made, identity, code } = await createKey(await fromPassword(username, password))
  return { account: await changeAccount('account/reset', { ...made, secret }), identity, code }
}

export async function changeEmail(username: string, current: string, email: string) {
  return changeAccount('account/email', { current: (await fromPassword(username, current)).proof, email })
}

async function unlock(username: string, password: string) {
  const opener = await fromPassword(username, password)
  const { locked = '' } = await changeAccount('account/unlock', { current: opener.proof })
  return { opener, locked }
}

export async function changePassword(username: string, current: string, password: string) {
  checkPassword(password)
  const { opener, locked } = await unlock(username, current)
  await changeAccount('account/password', { current: opener.proof, lock: await lockAgain(locked, opener, await fromPassword(username, password)) })
}

/** The old code stops working. */
export async function renewRecovery(username: string, current: string, code: string) {
  const { opener, locked } = await unlock(username, current)
  await changeAccount('account/recovery', { current: opener.proof, lock: await lockAgain(locked, opener, await fromRecovery(username, code)) })
}
