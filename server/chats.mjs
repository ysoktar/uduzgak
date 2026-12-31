import { messagesFile, nextMessage, pageOf, parseMessages } from '../shared/chat-log.mjs'

export function createChats(disk) {
  const cache = new Map()

  function messages(path) {
    const file = [...path, messagesFile]
    const { size, modified } = disk.stat(file)
    const key = path.join('/')
    const cached = cache.get(key)
    if (cached?.size === size && cached.modified === modified) {return cached.posts}
    if (cache.size >= 100) {cache.clear()}
    const posts = parseMessages(disk.read(file).toString())
    cache.set(key, { size, modified, posts })
    return posts
  }

  return {
    create(path) {
      disk.makeFolder(path)
      disk.write([...path, messagesFile], '')
    },
    page: (path, before) => pageOf(messages(path), before),
    post(path, author, content) {
      const { post, line } = nextMessage(messages(path), author, content)
      disk.append([...path, messagesFile], line)
      return post
    },
  }
}
