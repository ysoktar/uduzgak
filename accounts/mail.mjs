/** Sends emails through Resend. A computer at home cannot send its own, because most mailboxes refuse them. */
export function openMail({ RESEND_API_KEY: key, RESEND_URL: service = 'https://api.resend.com', EMAIL_FROM: from, UDUZGAK_APP: app }) {
  if (!key) {return undefined}
  if (!from || !app) {throw new Error('To send emails, set EMAIL_FROM and UDUZGAK_APP next to RESEND_API_KEY.')}
  return {
    /** Where links lead. It never comes from a request, or a visitor could make links in our emails lead to their own site. */
    app: new URL(app).origin,
    async send({ to, subject, lines, link }) {
      const html = lines.map(line => '<p>' + line + '</p>')
      if (link) {html.splice(1, 0, '<p><a href="' + link.url.replaceAll('&', '&amp;') + '" style="display:inline-block;padding:10px 18px;border-radius:7px;background:#643da4;color:#fff;text-decoration:none">' + link.text + '</a></p>')}
      const response = await fetch(service + '/emails', {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'User-Agent': 'uduzgak' },
        body: JSON.stringify({
          from, to: [to], subject,
          text: lines.toSpliced(1, 0, ...link ? [link.text + ':\n' + link.url] : []).join('\n\n'),
          html: '<div style="font:16px/1.5 system-ui,sans-serif;max-width:34rem">' + html.join('') + '</div>',
        }),
      })
      if (!response.ok) {throw new Error('Resend answered ' + response.status + ' ' + (await response.text()).slice(0, 300))}
    },
  }
}
