/** Someone's key, ready to sign. */
export interface Identity { username: string; /** The public half. */ key: string; signer: CryptoKey }
/** What a password or a recovery code opens. */
export interface Opener { proof: string; lock: CryptoKey; username: string }
export interface Lock { proof: string; locked: string }
export interface Greeting { key: string; now: number; id?: string; owner?: string; ownerKey?: string }

/** The owner of a server says where it is from now on. */
export interface Statement { server: string; address: string; at: number }

export function codeOf(key: string): string
export function readUsername(text: string): string
export function fromPassword(name: string, password: string, cost?: number): Promise<Opener>
export function fromRecovery(name: string, code: string): Promise<Opener>
export function createKey(password: Opener): Promise<{ code: string; identity: Identity; account: Lock & { username: string; key: string; recovery: Lock } }>
export function openKey(locked: string, by: Opener): Promise<Identity>
export function lockAgain(locked: string, by: Opener, next: Opener): Promise<Lock>
export function write(identity: Identity, kind: 'address', content: Statement): Promise<string>
export function readGreeting(answer: { greeting: string; deed?: string }, expected: { nonce: string; address: string }): Promise<Greeting | undefined>
export function writePass(identity: Identity, address: string, now: number): Promise<string>
export function writeClaim(identity: Identity, server: { address: string; greeting: Greeting; id: string; code: string; name: string }):
  Promise<{ pass: string; body: { name: string; deed: string; proof: string } }>
