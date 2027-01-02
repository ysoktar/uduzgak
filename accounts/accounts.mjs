import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { validUsername } from '../shared/ids.mjs'
import { clientAddress, localRequest, readJson, reject, sendJson } from '../server/http.mjs'
import { parseKey } from '../server/passes.mjs'
import { createLimiter } from '../server/passwords.mjs'
import { openEmails, readEmail } from './emails.mjs'

const lifetime = 30 * 24 * 60 * 60
const digest = value => createHash('sha256').update(value).digest('hex')

// Cookies authenticate the browser, so only pages from this service may send requests.
function checkOrigin(req) {
  const { host, origin } = req.headers
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host ?? '')
  const secure = origin === 'https://' + host
  if (req.headers['x-uduzgak'] !== '1' || !host ||
    (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
    ((origin || req.method !== 'GET') && !secure && !(local && origin === 'http://' + host))) {
    reject(403, 'Open uduzgak over HTTPS, or on the computer that runs it.')
  }
  return secure
}

/** The website never sees a password or a secret key. It gets proofs that were made from them, and the key behind a lock. */
function isProof(value) {return typeof value === 'string' && /^[\w-]{43}$/.test(value)}

function readLock(value) {
  const { proof, locked } = value ?? {}
  if (!isProof(proof) || typeof locked !== 'string' || !/^[\w-]{100,2000}$/.test(locked)) {reject(400, 'The website could not read that. Load the page again.')}
  return { proof: digest(proof), locked }
}

/** Optional, and only the person themselves can see it. */
function readName(name = '') {
  if (typeof name !== 'string' || name.trim().length > 80 || /\p{Cc}/u.test(name)) {reject(400, 'A name can have up to 80 characters.')}
  return name.trim() || null
}

/** A proof is as hard to guess as the password is slow to try, so one quick hash of it is enough here. */
function matches(user, proof, column = 'proof') {
  return Boolean(user) && isProof(proof) && timingSafeEqual(Buffer.from(digest(proof)), Buffer.from(user[column]))
}

/** Usernames, public keys and sessions. Usernames never change, because People files contain them. */
export function openAccounts(db, { demo, embed, mail }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      username TEXT PRIMARY KEY, key TEXT NOT NULL, name TEXT, email TEXT,
      proof TEXT NOT NULL, locked TEXT NOT NULL, recovery_proof TEXT NOT NULL, recovery_locked TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS demo_users (username TEXT PRIMARY KEY REFERENCES users(username));
    CREATE TABLE IF NOT EXISTS demo_folders (username TEXT NOT NULL REFERENCES users(username), folder TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, username TEXT REFERENCES users(username), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
  `)
  const emails = openEmails(db, mail)
  const isDemo = db.prepare('SELECT 1 FROM demo_users WHERE username=?')
  const userRow = db.prepare('SELECT * FROM users WHERE username=?')
  const limit = createLimiter(20)

  function addUser(username, { key, recovery, ...password }, { name, email }) {
    if (!parseKey(key)) {reject(400, 'That is not a key.')}
    const [own, spare] = [readLock(password), readLock(recovery)]
    if (!db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,?,?,?,?,?)').run(username, key, name, email, own.proof, own.locked, spare.proof, spare.locked).changes) {
      reject(409, '“' + username + '” is taken. Try another username.')
    }
  }

  function findUser(value) {
    return userRow.get(typeof value === 'string' ? value.trim().toLowerCase() : '')
  }

  function setLock(username, lock, session = '') {
    const { proof, locked } = readLock(lock)
    db.prepare('UPDATE users SET proof=?, locked=? WHERE username=?').run(proof, locked, username)
    // Whoever knew the old password is out.
    db.prepare('DELETE FROM sessions WHERE username=? AND hash<>?').run(username, session)
  }

  /** What someone can change about their own account while they are signed in. */
  const settings = {
    profile: (user, { name }) => {db.prepare('UPDATE users SET name=? WHERE username=?').run(readName(name), user.username)},
    /** Sends the link again. */
    'email-link': user => emails.askToConfirm(user.username, user.email),
    news: (user, { on }) => {emails.setNews(user.username, on === true)},
  }

  /** What also needs the password, so nobody can take over an account at a computer that was left open. */
  const changes = {
    password(user, { lock }, session) {
      setLock(user.username, lock, session)
      emails.passwordChanged(user.username, 'Your password was just changed, and your other devices are signed out.')
    },
    async email(user, { email }) {
      const address = readEmail(email)
      db.prepare('UPDATE users SET email=? WHERE username=?').run(address, user.username)
      if (address) {await emails.askToConfirm(user.username, address)}
      else {emails.remove(user.username)}
    },
    recovery(user, { lock }) {
      const { proof, locked } = readLock(lock)
      db.prepare('UPDATE users SET recovery_proof=?, recovery_locked=? WHERE username=?').run(proof, locked, user.username)
      emails.passwordChanged(user.username, 'Your account just got a new recovery code. The one before no longer works.')
    },
    /** The locked key, to put another lock on it. */
    unlock: user => ({ locked: user.locked }),
  }

  /** Ways to get a session. They return the username, and what the browser needs to open the key. */
  const entrances = {
    register(req, { username, name, email, ...keys }) {
      if (!validUsername(username)) {reject(400, 'Use 3 to 32 letters, numbers, dots, dashes or underscores for the username.')}
      if (username.startsWith('demo-')) {reject(400, 'Names that start with “demo-” are for the demo users.')}
      const address = mail ? readEmail(email) : null
      addUser(username, keys, { name: readName(name), email: address })
      emails.welcome(username, address, clientAddress(req))
      return { username }
    },
    login(req, { username, proof }) {
      const user = findUser(username)
      const closed = user && isDemo.get(user.username) && !(demo && (demo === 'public' || localRequest(req)))
      if (closed || !matches(user, proof)) {reject(401, 'Wrong username or password.')}
      return { username: user.username, locked: user.locked }
    },
    /** The first step only hands out the locked key. The second comes with a lock for the new password. */
    recover(req, { username, proof, lock }) {
      const user = findUser(username)
      if (!matches(user, proof, 'recovery_proof') || isDemo.get(user.username)) {reject(401, 'Wrong username or recovery code.')}
      if (!lock) {return { locked: user.recovery_locked }}
      setLock(user.username, lock)
      emails.passwordChanged(user.username, 'Your recovery code was just used to choose a new password.')
      return { username: user.username }
    },
    /** With a link from an email. Nobody can open the old key, so the account gets a new one, and servers have to accept it. */
    reset(req, { username, secret, key, recovery, ...password }) {
      emails.checkReset(username, secret)
      if (!parseKey(key)) {reject(400, 'That is not a key.')}
      const spare = readLock(recovery)
      setLock(username, password)
      db.prepare('UPDATE users SET key=?, recovery_proof=?, recovery_locked=? WHERE username=?').run(key, spare.proof, spare.locked, username)
      emails.passwordChanged(username, 'A link from an email was just used to choose a new password, and your account has a new key.')
      return { username }
    },
  }

  /** What emails need from someone who is not signed in. It changes nothing about who is. */
  const requests = {
    forgot: ({ name }) => emails.askToReset(name),
    confirm: ({ secret }) => emails.confirm(secret),
  }

  function sessionOf(req) {
    const token = req.headers.cookie?.match(/(?:^|;\s*)uduzgak=([\w-]{43})(?:;|$)/)?.[1]
    if (!token) {return {}}
    const hash = digest(token)
    return { hash, user: db.prepare('SELECT username FROM sessions WHERE hash=? AND expires>?').get(hash, Date.now())?.username }
  }

  /** The account this browser is signed in to. Rejects a tab that still shows another one. */
  function identify(req) {
    checkOrigin(req)
    const { user } = sessionOf(req)
    if (!user || user !== req.headers['x-account']) {reject(401, 'You are signed out.')}
    return user
  }

  return {
    identify,
    /** Which keys belong to some usernames, as far as the website knows. */
    people: names => names.flatMap(name => findUser(name) ?? []).map(({ username, key }) => ({ username, key })),
    tellInvited: (username, owner) => emails.tellInvited(username, owner),
    isDemo: username => Boolean(isDemo.get(username)),
    hasDemoUsers: () => Boolean(db.prepare('SELECT 1 FROM demo_users').get()),
    addDemoUser(account, name) {
      addUser(account.username, account, { name, email: null })
      db.prepare('INSERT INTO demo_users VALUES (?)').run(account.username)
    },
    lockedKey: username => userRow.get(username).locked,
    /** The folders demo users have from the start. Everyone else's list stays in their browser. */
    setDemoFolders(entries) {
      db.exec('DELETE FROM demo_folders')
      for (const { person, id } of entries) {db.prepare('INSERT INTO demo_folders VALUES (?,?)').run(person, id)}
    },
    async handle(req, res, action) {
      const secure = checkOrigin(req)
      const session = sessionOf(req)
      let { user } = session
      let extra = {}
      function setCookie(value, age) {
        res.setHeader('Set-Cookie', 'uduzgak=' + value + '; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=' + age + (secure ? '; Secure' : ''))
      }
      if (req.method === 'POST' && (Object.hasOwn(changes, action) || Object.hasOwn(settings, action))) {
        identify(req)
        if (isDemo.get(user)) {reject(400, 'Everyone can use the demo users, so their accounts stay as they are.')}
        const form = await readJson(req, 8192)
        const row = userRow.get(user)
        if (Object.hasOwn(changes, action)) {
          limit('password ' + user)
          if (!matches(row, form.current)) {reject(403, 'That is not your current password.')}
          extra = await changes[action](row, form, session.hash) ?? {}
        } else {await settings[action](row, form)}
      } else if (req.method === 'POST' && Object.hasOwn(requests, action)) {
        const form = await readJson(req, 8192)
        limit(clientAddress(req))
        requests[action](form)
      } else if (req.method === 'POST') {
        if (!Object.hasOwn(entrances, action) && action !== 'logout') {reject(404, 'Unknown request.')}
        const form = await readJson(req, 8192)
        if (action !== 'logout') {limit(clientAddress(req))}
        ({ username: user, ...extra } = action === 'logout' ? {} : entrances[action](req, form))
        db.prepare('DELETE FROM sessions WHERE hash=? OR expires<=?').run(session.hash ?? '', Date.now())
        if (user) {
          const token = randomBytes(32).toString('base64url')
          db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), user, Date.now() + lifetime * 1000)
          setCookie(token, lifetime)
        } else {setCookie('', 0)}
      }
      const local = localRequest(req)
      const folders = action === 'login' && isDemo.get(user) ? db.prepare('SELECT folder AS id FROM demo_folders WHERE username=? ORDER BY rowid').all(user) : undefined
      const { key, name, email } = userRow.get(user ?? '') ?? {}
      const { address, news } = emails.of(user ?? '')
      sendJson(res, {
        username: user ?? null, key, name, email, confirmed: user && email ? address === email : undefined, news: address ? news : undefined, folders, ...extra,
        mail: Boolean(mail), embed: embed && local, demo: demo === 'public' ? demo : demo && local,
      })
    },
  }
}
