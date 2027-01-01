import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { demoPassword, demoUsers } from '../shared/demo-users.mjs'
import { clientAddress, localRequest, readJson, reject, sendJson } from '../server/http.mjs'
import { createLimiter, hashPassword } from '../server/passwords.mjs'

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

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    reject(400, 'A password needs at least 12 characters.')
  }
}

/** Both are optional, and only the person themselves can see them. */
function readProfile({ name = '', email = '' }) {
  if (typeof name !== 'string' || name.trim().length > 80 || /\p{Cc}/u.test(name)) {reject(400, 'A name can have up to 80 characters.')}
  if (typeof email !== 'string' || email.trim().length > 254 || (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
    reject(400, 'That does not look like an email address.')
  }
  return { name: name.trim() || null, email: email.trim() || null }
}

function rejectLogin() {
  return reject(401, 'Wrong username or password.')
}

/** Usernames, passwords and sessions. Usernames never change, because People files contain them. */
export function openAccounts(db, { demo, embed }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      username TEXT PRIMARY KEY, salt BLOB NOT NULL, password_hash BLOB NOT NULL, name TEXT, email TEXT
    );
    CREATE TABLE IF NOT EXISTS demo_users (username TEXT PRIMARY KEY REFERENCES users(username));
    CREATE TABLE IF NOT EXISTS demo_folders (username TEXT NOT NULL REFERENCES users(username), folder TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, username TEXT REFERENCES users(username), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
  `)
  const isDemo = db.prepare('SELECT 1 FROM demo_users WHERE username=?')
  const limit = createLimiter(20)

  function addUser(username, salt, hash) {
    if (!db.prepare('INSERT OR IGNORE INTO users (username, salt, password_hash) VALUES (?,?,?)').run(username, salt, hash).changes) {
      reject(409, '“' + username + '” is taken. Try another username.')
    }
  }

  function findUser(value) {
    const name = typeof value === 'string' ? value.trim().toLowerCase() : ''
    return db.prepare('SELECT username FROM users WHERE username=?').get(name)?.username
  }

  async function register(req, { username: value, password, ...rest }) {
    const username = typeof value === 'string' ? value.trim().toLowerCase() : ''
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) || username.endsWith('.')) {
      reject(400, 'Use 3 to 32 letters, numbers, dots, dashes or underscores for the username.')
    }
    if (username.startsWith('demo-')) {reject(400, 'Names that start with “demo-” are for the demo users.')}
    checkPassword(password)
    const profile = readProfile(rest)
    const salt = randomBytes(16)
    addUser(username, salt, await hashPassword(password, salt))
    setProfile(username, profile)
    return username
  }

  function setProfile(username, { name, email }) {
    db.prepare('UPDATE users SET name=?, email=? WHERE username=?').run(name, email, username)
  }

  async function matches(username, password) {
    const user = username && db.prepare('SELECT salt,password_hash FROM users WHERE username=?').get(username)
    // Unknown names take as long as wrong passwords.
    const hash = await hashPassword(password, user?.salt ?? randomBytes(16))
    return Boolean(user) && timingSafeEqual(hash, user.password_hash)
  }

  /** What someone who is signed in can change about their own account. */
  const changes = {
    profile(username, form) {
      if (isDemo.get(username)) {reject(400, 'Everyone can use the demo users, so their accounts stay as they are.')}
      setProfile(username, readProfile(form))
    },
    async password(username, { current, password }, session) {
      if (isDemo.get(username)) {reject(400, 'The demo users share one password.')}
      limit('password ' + username)
      checkPassword(password)
      if (typeof current !== 'string' || current.length > 256 || !await matches(username, current)) {reject(403, 'That is not your current password.')}
      const salt = randomBytes(16)
      const hash = await hashPassword(password, salt)
      db.prepare('UPDATE users SET salt=?, password_hash=? WHERE username=?').run(salt, hash, username)
      // Whoever knew the old one is out.
      db.prepare('DELETE FROM sessions WHERE username=? AND hash<>?').run(username, session)
    },
  }

  async function login(req, { username: value, password }) {
    if (typeof password !== 'string' || password.length > 256) {rejectLogin()}
    const username = findUser(value)
    if (username && isDemo.get(username)) {
      return demo && (demo === 'public' || localRequest(req)) && password === demoPassword ? username : rejectLogin()
    }
    return await matches(username, password) ? username : rejectLogin()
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
    findUser, identify,
    isDemo: username => Boolean(isDemo.get(username)),
    hasDemoUsers: () => Boolean(db.prepare('SELECT 1 FROM demo_users').get()),
    addDemoUsers() {
      for (const { username, name } of demoUsers) {
        // This random hash matches no password. Demo sign-in has its own check, for this computer only.
        addUser(username, randomBytes(16), randomBytes(64))
        setProfile(username, { name, email: null })
        db.prepare('INSERT INTO demo_users VALUES (?)').run(username)
      }
    },
    /** The folders demo users have from the start. Everyone else's list stays in their browser. */
    setDemoFolders(entries) {
      db.exec('DELETE FROM demo_folders')
      for (const { person, id } of entries) {db.prepare('INSERT INTO demo_folders VALUES (?,?)').run(person, id)}
    },
    async handle(req, res, action) {
      const secure = checkOrigin(req)
      const session = sessionOf(req)
      let { user } = session
      function setCookie(value, age) {
        res.setHeader('Set-Cookie', 'uduzgak=' + value + '; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=' + age + (secure ? '; Secure' : ''))
      }
      if (req.method === 'POST' && Object.hasOwn(changes, action)) {
        identify(req)
        await changes[action](user, await readJson(req, 4096), session.hash)
      } else if (req.method === 'POST') {
        const authenticate = { register, login }[action]
        if (!authenticate && action !== 'logout') {reject(404, 'Unknown request.')}
        const form = await readJson(req, 4096)
        if (authenticate) {
          limit(clientAddress(req))
          user = await authenticate(req, form)
        } else {user = undefined}
        db.prepare('DELETE FROM sessions WHERE hash=? OR expires<=?').run(session.hash ?? '', Date.now())
        if (user) {
          const token = randomBytes(32).toString('base64url')
          db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), user, Date.now() + lifetime * 1000)
          setCookie(token, lifetime)
        } else {setCookie('', 0)}
      }
      const local = localRequest(req)
      const folders = action === 'login' && isDemo.get(user) ? db.prepare('SELECT folder AS id FROM demo_folders WHERE username=? ORDER BY rowid').all(user) : undefined
      const profile = user ? db.prepare('SELECT name, email FROM users WHERE username=?').get(user) : {}
      sendJson(res, { username: user ?? null, ...profile, folders, embed: embed && local, demo: demo === 'public' ? demo : demo && local })
    },
  }
}
