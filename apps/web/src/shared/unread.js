// Число непрочитанных писем во входящих (GET /api/messages): письма без read_at.

export function countUnread(messages) {
  if (!Array.isArray(messages)) return 0;
  return messages.filter(message => message && typeof message === 'object' && !message.read_at).length;
}
