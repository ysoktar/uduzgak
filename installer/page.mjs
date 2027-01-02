const style = `:root{color-scheme:light dark;font:16px/1.6 system-ui,sans-serif}body{max-width:34rem;margin:12vh auto;padding:0 1.25rem}
h1{font-size:1.5rem;margin:0 0 1rem}h2{font-size:1.05rem;margin:2.5rem 0 .5rem}.slash{color:light-dark(#1f5c47,#7dd3b0)}small,dt{color:light-dark(#5b6661,#a3aca8)}
dl{display:grid;grid-template-columns:auto 1fr;gap:.35rem 1.25rem}dd{margin:0;overflow-wrap:anywhere}label{display:grid;gap:.25rem;margin:.75rem 0}
input{font:inherit;padding:.5rem .7rem;border:1px solid light-dark(#8b9590,#6b7571);border-radius:.5rem;background:transparent;color:inherit}
.button,button{display:inline-block;font:inherit;padding:.5rem 1rem;border:1px solid light-dark(#c9d0cc,#48524d);border-radius:.5rem;background:transparent;color:inherit;text-decoration:none;cursor:pointer}
.main{background:#1f5c47;border-color:#1f5c47;color:#fff}p.problem{color:light-dark(#a62b2b,#ff9a8f)}form{margin:1rem 0}summary{cursor:pointer}li{margin:.35rem 0}`

export function escape(text) {
  return String(text).replaceAll(/[&<>"]/g, sign => '&#' + sign.codePointAt(0) + ';')
}

function document(content, { refresh } = {}) {
  return `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>uduzgak server</title>
${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ''}<style>${style}</style><h1><span class="slash">/</span>uduzgak server</h1>${content}</html>`
}

function details(rows) {
  return '<dl>' + rows.map(([name, value]) => `<dt>${name}</dt><dd>${escape(value)}</dd>`).join('') + '</dl>'
}

const problems = {
  download: 'The part that lets others reach this computer could not be downloaded. Is the internet on? Trying again…',
  app: 'The app does not answer yet. Is the internet on? Trying again…',
  tunnel: 'There is no connection to the outside right now. Is the internet on? Trying again…',
}

function updateNote(update) {
  if (!update) {return ''}
  const note = update.working ? 'It is being installed now.' : update.failed ? 'It could not be downloaded. The server tries again later.'
    : update.skipped ? 'It did not start on this computer, so the server went back to this version.' : 'It installs itself when nobody uses the server, within a day.'
  return `<h2>Version ${escape(update.version)} is here</h2><p>${note}</p>${update.working ? '' : '<form method="post" action="update"><button>Update now</button></form>'}`
}

export function updatingPage() {
  return document('<p role="status">Updating… This takes a minute or two. A new page opens when it is done, and you can close this one.</p>')
}

/** What the server on this computer is doing, for the person in front of it. */
export function statusPage({ app, address, files, owner, lost, link, own, problem, port, version, update }) {
  const about = details([...address ? [['Address', address]] : [], ['Files', files], ['Version', version]])
  const more = `${updateNote(update)}<h2>Your own address</h2><p>${own ? `It uses ${escape(own.address)}.` : 'Cloudflare gives this server a free address. It changes at times, which the app notices by itself. Cloudflare means it for trying things out and promises nothing, so use your own domain for work that matters.'}</p>
<details><summary>${own ? 'Change it' : 'Use your own domain'}</summary><ol><li>At <a href="https://one.dash.cloudflare.com/" target="_blank" rel="noreferrer">Cloudflare</a>, create a tunnel and copy its token.</li>
<li>Add your address to that tunnel, with the service <code>http://localhost:${port}</code>.</li></ol>
<form method="post" action="own"><label>Address<input name="address" placeholder="files.example.com" value="${escape(own?.address ?? '')}" required autocomplete="off"></label>
<label>Token<input name="token" type="password" required autocomplete="off"></label><button>Use this address</button></form>
${own ? '<form method="post" action="own"><button>Go back to the free address</button></form>' : ''}</details>
${owner && link ? `<h2>After a forgotten password</h2><p>If you have a new account key because you forgot your password, <a href="${escape(link)}" target="_blank" rel="noreferrer">connect this server again</a>. Your files and folders stay as they are.</p>` : ''}
<h2>Remove it</h2><p><a href="remove">Remove this server from the computer…</a></p>`
  const trouble = problem ? `<p class="problem" role="alert">${problems[problem]}</p>` : ''
  if (lost) {
    return document(`<p>This server was disconnected from the account of ${escape(owner)}. Its files are still here, and nobody can open them.</p>
<form method="post" action="again"><button class="main">Connect it again</button></form>${about}${more}`)
  }
  if (!address && !owner) {
    return document(`${trouble || '<p role="status">Getting ready… The first time takes a minute.</p>'}<p><small>Windows may ask whether it can use the network. You can say no: it needs no open ports.</small></p>`, { refresh: 2 })
  }
  if (!owner) {
    return document(`<p>It is ready. Now connect it to your account, so it knows that it is yours.</p>
<p><a class="button main" href="${escape(link)}" target="_blank" rel="noreferrer">Connect it to my account</a></p>
<p><small>The link has the key of this server in it, so send it to nobody.</small></p>`, { refresh: 5 })
  }
  return document(`${trouble || `<p>${address ? 'It is running' : 'Connecting…'} ${address ? `and belongs to ${escape(owner)}. You can close this page.` : ''}</p>`}
<p><a class="button main" href="${escape(app)}" target="_blank" rel="noreferrer">Open uduzgak</a></p>${about}
<p><small>It starts with Windows, and works while this computer is on and not asleep.</small></p>${more}`, address ? {} : { refresh: 5 })
}

export function removePage({ files, owner }) {
  return document(`<p>It will no longer run on this computer, and others cannot open the folders it shares.</p><p>Your files stay in <strong>${escape(files)}</strong>.</p>
${owner ? '<p>To stop using it in the app too, open its file there first and choose “Disconnect”.</p>' : ''}
<form method="post" action="remove"><button class="main">Remove it</button> <a class="button" href="./">Keep it</a></form>`)
}

export function removedPage({ files }) {
  return document(`<p>The server is gone. Your files are in <strong>${escape(files)}</strong>.</p>`)
}

export function problemPage(message) {
  return document(`<p class="problem" role="alert">${escape(message)}</p><p><a class="button" href="./">Back</a></p>`)
}
