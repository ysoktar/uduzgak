export interface Message { id: number; author: string; created: number; message?: string; filename?: string; size?: number }
export const messagesFile: string
export function parseMessages(text: string): Array<Message>
export function pageOf(posts: Array<Message>, before?: number): { messages: Array<Message>; more: boolean }
export function nextMessage(posts: Array<Message>, author: string, content: Partial<Message>): { post: Message; line: string }
