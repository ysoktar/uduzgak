import { createHash, randomBytes } from 'node:crypto'
import { reject } from '../server/http.mjs'
import { createCounter } from '../server/passwords.mjs'

const hour = 60 * 60_000
const day = 24 * hour
const digest = value => createHash('sha256').update(value).digest('hex')

/** Optional, and only the person themselves can see it. */
export function readEmail(value = '') {
  const email = typeof value === 'string' ? value.trim() : '@'
  if (email && (email.length > 254 || !/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(email))) {reject(400, 'That does not look like an email address.')}
  return email || null
}

/**
 * Email addresses and what is sent to them. An address is used for nothing until its owner confirmed it.
 * The address someone entered is in "users", and the one they confirmed is here. While they change it, the old one stays in use.
 */
export function openEmails(db, mail) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS emails (
      username TEXT PRIMARY KEY REFERENCES users(username), address TEXT NOT NULL, news INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS email_links (
      hash TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES users(username), kind TEXT NOT NULL, address TEXT NOT NULL, expires INTEGER NOT NULL
    );
  `)
  const confirmed = db.prepare('SELECT username,address,news FROM emails WHERE username=?')
  // Nobody may use us to flood a mailbox, or use up what we can send in a day, so links for forgotten passwords have room left.
  const counters = {
    confirm: { to: createCounter(5, day), by: createCounter(5, day), all: createCounter(40, day) },
    invite: { to: createCounter(10, day), by: createCounter(20, day), all: createCounter(40, day) },
    notice: { to: createCounter(10, day) },
    reset: { to: createCounter(3, hour) },
  }

  function fits(kind, to, by) {
    const { [kind]: { to: toOne, by: byOne, all } } = counters
    return toOne(to.toLowerCase()) && (!byOne || byOne(by)) && (!all || all(''))
  }

  /** Nobody waits for these, and for some nobody may notice whether one was sent. */
  function post(message) {
    mail.send(message).catch((/** @type {unknown} */ error) => process.stderr.write('An email was not sent: ' + String(error) + '\n'))
  }

  /** A link that works once. What follows "#" is not in the log of any server, and programs that check links in emails do not use it up. */
  function createLink(kind, username, address, time) {
    const secret = randomBytes(32).toString('base64url')
    db.prepare('DELETE FROM email_links WHERE expires<=?').run(Date.now())
    db.prepare('INSERT INTO email_links VALUES (?,?,?,?,?)').run(digest(secret), username, kind, address, Date.now() + time)
    return mail.app + '/#' + new URLSearchParams({ [kind]: secret, name: username })
  }

  function openLink(kind, secret) {
    const link = typeof secret === 'string' ? db.prepare('SELECT username,address FROM email_links WHERE hash=? AND kind=? AND expires>?').get(digest(secret), kind, Date.now()) : undefined
    return link ?? reject(410, 'This link was used already, or is too old. Ask for a new one.')
  }

  function dropLinks(username, kind) {
    db.prepare('DELETE FROM email_links WHERE username=? AND kind=?').run(username, kind)
  }

  function confirmation(username, to) {
    return {
      to, subject: 'Confirm your email address',
      lines: ['Is this the address of ' + username + ' on uduzgak?', 'Then we can send you a link if you forget your password. The link works for a day.', 'If you do not know what this is about, do nothing. Nothing else will come.'],
      link: { text: 'Confirm my address', url: createLink('confirm', username, to, day) },
    }
  }

  function notice(username, to, subject, text) {
    if (mail && fits('notice', to)) {
      post({ to, subject, lines: ['Hello ' + username + '.', text, 'If that was not you, use “I forgot my password” on ' + mail.app + ' now.'] })
    }
  }

  return {
    of(username) {
      const { address, news } = confirmed.get(username) ?? {}
      return { address, news: news === 1 }
    },
    /** For a new account. The page does not wait for it, and "Send the link again" is there if it gets lost. */
    welcome(username, address, by) {
      if (mail && address && fits('confirm', address, by)) {post(confirmation(username, address))}
    },
    async askToConfirm(username, address) {
      if (!mail) {reject(409, 'This website does not send emails.')}
      if (!address || confirmed.get(username)?.address === address) {return}
      if (!fits('confirm', address, username)) {reject(429, 'That were enough emails for today. Try again tomorrow.')}
      try {await mail.send(confirmation(username, address))} catch (error) {
        process.stderr.write('An email was not sent: ' + String(error) + '\n')
        reject(502, 'Your address is saved, but the email could not be sent. Try again later.')
      }
    },
    confirm(secret) {
      const { username, address } = openLink('confirm', secret)
      if (db.prepare('SELECT email FROM users WHERE username=?').get(username).email !== address) {reject(410, 'You entered another address since. Use the link that came to that one.')}
      const before = confirmed.get(username)?.address
      db.prepare('INSERT INTO emails (username,address) VALUES (?,?) ON CONFLICT (username) DO UPDATE SET address=excluded.address').run(username, address)
      dropLinks(username, 'confirm')
      dropLinks(username, 'reset')
      if (before && before !== address) {notice(username, before, 'Your account has another email address', 'Your account now uses another email address, and no longer this one.')}
    },
    remove(username) {
      const before = confirmed.get(username)?.address
      db.prepare('DELETE FROM emails WHERE username=?').run(username)
      db.prepare('DELETE FROM email_links WHERE username=?').run(username)
      if (before) {notice(username, before, 'Your account no longer has an email address', 'This address was removed from your account.')}
    },
    setNews: (username, on) => db.prepare('UPDATE emails SET news=? WHERE username=?').run(on ? 1 : 0, username),
    /** Takes a username or an address. It never says whether there is such an account. */
    askToReset(text) {
      if (!mail) {reject(409, 'This website does not send emails.')}
      const name = typeof text === 'string' ? text.trim().toLowerCase() : ''
      for (const { username, address } of db.prepare('SELECT username,address FROM emails WHERE username=? OR lower(address)=? LIMIT 3').all(name, name)) {
        if (fits('reset', address)) {
          post({
            to: address, subject: 'Choose a new password',
            lines: ['Someone, hopefully you, forgot the password of ' + username + ' on uduzgak.', 'The link works once, for an hour.', 'If it was not you, do nothing. Your password stays as it is.'],
            link: { text: 'Choose a new password', url: createLink('reset', username, address, hour) },
          })
        }
      }
    },
    /** Checks a link for a new password without using it up, in case what came with it is wrong. */
    checkReset(username, secret) {
      if (openLink('reset', secret).username !== username) {reject(410, 'This link is for another account.')}
    },
    /** After any change of the password, older links stop working. */
    passwordChanged(username, text) {
      dropLinks(username, 'reset')
      const { address } = confirmed.get(username) ?? {}
      if (address) {notice(username, address, 'Your password was changed', text)}
    },
    /** The website does not know what the folder is called, so neither does the email. */
    tellInvited(username, owner) {
      const { address, news } = confirmed.get(username) ?? {}
      if (mail && address && news && fits('invite', address, owner)) {
        post({
          to: address, subject: owner + ' shared a folder with you',
          lines: ['Hello ' + username + '. ' + owner + ' shared a folder with you on uduzgak.', 'It waits in your root folder until you add it.', 'You can turn these emails off on your Account page.'],
          link: { text: 'Look at it', url: mail.app + '/' },
        })
      }
    },
  }
}
