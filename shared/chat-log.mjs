/** A chat is a folder: one JSON message per line in this file, attachments beside it. */
export const messagesFile = 'messages.jsonl'
const pageSize = 60

export function parseMessages(text) {
  const posts = []
  for (const line of text.split('\n')) {
    if (!line) {continue}
    try {
      const post = JSON.parse(line)
      if (Number.isSafeInteger(post.id)) {posts.push(post)}
    } catch { /* A crash can leave one partial line. */ }
  }
  return posts
}

/** The newest messages, or those right before one of them. */
export function pageOf(posts, before = Number.MAX_SAFE_INTEGER) {
  const older = posts.filter(post => post.id < before)
  return { messages: older.slice(-pageSize), more: older.length > pageSize }
}

/** The message, and the line to add to the file. Starting a new line keeps a partial write from swallowing it. */
export function nextMessage(posts, author, content) {
  const post = { id: (posts.at(-1)?.id ?? 0) + 1, author, created: Date.now(), ...content }
  return { post, line: '\n' + JSON.stringify(post) }
}
