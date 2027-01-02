import { useEffect, useEffectEvent, useState } from 'react'
import { writeInvite } from '../shared/ids.mjs'
import { change, changeAccount, codeOf, myCode, read, readAccount, serverOf } from './api'
import type { Access, Invite, Member, Node, People } from './api'
import { addPerson, share, teachKeys } from './connections'
import { useLive } from './hooks'
import { Icon, KindIcon } from './icons'
import { changeServer, serverName } from './items'
import { accessNames } from './kinds'
import { localPlace } from './local'
import { parentOf } from './paths'
import { Name, Notice } from './ui'
import { open, trailTo, useWorkspace } from './workspace'

const levels: Array<Access> = ['edit', 'view', 'none']
const itemNames: Record<Access, string> = { edit: 'Can edit', view: 'Can view', none: 'Private' }

function AccessSelect({ label, value, names, inherited, onChange }: {
  label: string
  value: Access | null
  names: Record<Access, string>
  /** Text for having no setting here. Leave it out when there must be one. */
  inherited?: string
  onChange: (access: Access | null) => void
}) {
  return <select aria-label={label} value={value ?? ''} data-access={value ?? 'inherited'}
    onChange={event => onChange(levels.find(level => level === event.target.value) ?? null)}>
    {inherited && <option value="">{inherited}</option>}
    {levels.map(access => <option key={access} value={access}>{names[access]}</option>)}
  </select>
}

type Save = (body: { access?: Access | null; person?: string; item?: string; key?: string; sure?: true }) => Promise<boolean>

/** What is known about who someone really is. Somebody with another key could only use their name if the owner says yes here. */
function statusOf({ username, key, via, access }: Member, named: string | undefined) {
  if (!key) {return access === 'none' ? undefined : { text: 'Cannot get in yet: no account has this name' }}
  if (named && named !== key) {
    return { text: 'Has a new key', action: 'Look at it…', code: named,
      why: 'That happens when ' + username + ' creates their account anew, and until you accept it they cannot get in. It could also be someone who pretends to be them.' }
  }
  if (via === 'name') {return { text: 'Not confirmed', action: 'Confirm…', code: key, why: 'So far only the website says that this is ' + username + '.' }}
  if (via === 'password') {return { text: 'Came in with the password, not confirmed', action: 'Confirm…', code: key, why: 'Whoever knows the password can choose any free name.' }}
  return undefined
}

function MemberRow({ member, owns, named, save }: { member: Member; owns: boolean; named?: string; save: Save }) {
  const { username, access, here } = member
  const { me } = useWorkspace()
  const [comparing, setComparing] = useState(false)
  const status = owns ? statusOf(member, named) : undefined
  const code = status?.code
  return <li className="member">
    <span className="person">{username}{username === me && ' (you)'}{!here && <small>From a folder above</small>}
      {status && <small>{status.text}{code && !comparing && <> <button type="button" className="link" aria-label={status.action + ' ' + username} onClick={() => setComparing(true)}>{status.action}</button></>}</small>}
    </span>
    {owns ? <AccessSelect label={'Access for ' + username} value={here ? access : null} names={accessNames}
      inherited={here ? undefined : accessNames[access]} onChange={next => {void save({ person: username, access: next })}} />
      : <span>{accessNames[access]}</span>}
    {owns && here && <button type="button" className="quiet" aria-label={'Remove ' + username} onClick={() => {void save({ person: username, access: null })}}>Remove</button>}
    {comparing && code && <div className="compare">
      <p>{status.why} Ask {username} yourself, on the phone or in person, for the code on their Account page. It has to be this one:</p>
      <output className="folder-id" aria-label={'Code of ' + username}>{codeOf(code)}</output>
      <div className="toolbar">
        <button type="button" className="primary" onClick={() => {void save({ person: username, key: code, sure: true }).then(done => {if (done) {setComparing(false)}})}}>It is the same</button>
        <button type="button" onClick={() => setComparing(false)}>Not now</button>
      </div>
    </div>}
  </li>
}

function AddPerson({ add }: { add: (person: string, access: Access) => Promise<boolean> }) {
  const [person, setPerson] = useState('')
  const [access, setAccess] = useState<Access>('edit')
  return <form className="add-person" onSubmit={event => {
    event.preventDefault()
    void add(person.trim(), access).then(done => {if (done) {setPerson('')}})
  }}>
    <input aria-label="Username to add" placeholder="Username" required value={person} autoCapitalize="none" autoComplete="off" spellCheck={false}
      onChange={event => setPerson(event.target.value)} />
    <AccessSelect label="Access for the new person" value={access} names={accessNames} onChange={next => setAccess(next ?? 'edit')} />
    <button type="submit" className="primary" disabled={!person.trim()}>Add</button>
  </form>
}

function Shares({ people, save }: { people: People; save: Save }) {
  return <section aria-labelledby="shares-title">
    <h2 id="shares-title">What this folder shares</h2>
    <p>Set the most other people can do with each item. It never gives someone more than their own access above.</p>
    <ul className="settings">
      <li>
        <span className="person"><strong>Default</strong><small>For new items, and items without their own setting</small></span>
        <AccessSelect label="Default" value={people.everythingElse} names={itemNames} onChange={access => {void save({ access })}} />
      </li>
      {people.items.map(item => <li key={item.name}>
        <span className="person file"><KindIcon kind={item.kind} /><Name>{item.name}</Name></span>
        <AccessSelect label={item.name} value={item.access} names={itemNames} inherited={'Default (' + itemNames[people.everythingElse].toLowerCase() + ')'}
          onChange={access => {void save({ item: item.name, access })}} />
      </li>)}
    </ul>
  </section>
}

const secret = '••••••••'

function PasswordForm({ invite, save }: { invite: Invite; save: (password: string | null, gives: Access) => Promise<boolean> }) {
  const [password, setPassword] = useState('')
  const [gives, setGives] = useState<Access>(invite.gives)
  return <form className="add-person" onSubmit={event => {
    event.preventDefault()
    void save(password, gives).then(done => {if (done) {setPassword('')}})
  }}>
    <input aria-label="Folder password" type="text" placeholder={invite.password ? secret : 'No password'} required minLength={8} maxLength={256} autoComplete="off" spellCheck={false}
      value={password} onChange={event => setPassword(event.target.value)} />
    <select aria-label="What the password gives" value={gives} onChange={event => setGives(event.target.value === 'edit' ? 'edit' : 'view')}>
      <option value="view">Can view</option><option value="edit">Can edit</option>
    </select>
    <button type="submit" disabled={!password}>{invite.password ? 'Change' : 'Set'}</button>
    {invite.password && <button type="button" className="quiet" onClick={() => {void save(null, gives)}}>Remove password</button>}
  </form>
}

/** The code of the owner is in the link, so whoever opens it can tell your server from any other. */
function copyLink(link: { id: string; from: string; once?: string }) {
  return navigator.clipboard.writeText(location.origin + '/' + writeInvite(link))
}

function PersonalLinks({ folder, invite, set }: { folder: Node; invite: Invite; set: (people: People) => void }) {
  const { perform, notify } = useWorkspace()
  const [gives, setGives] = useState<Access>('edit')
  return <>
    <p>Send someone a link of their own. It lets in the first person who opens it, works once, and only for a week. So send each person another one, in a private message.</p>
    <div className="add-person">
      <select aria-label="What the link gives" value={gives} onChange={event => setGives(event.target.value === 'edit' ? 'edit' : 'view')}>
        <option value="edit">Can edit</option><option value="view">Can view</option>
      </select>
      <button type="button" className="primary" onClick={() => {void perform(async () => {
        const { once, people } = await change('link', folder.path, { gives })
        set(people)
        await copyLink({ id: invite.id, from: myCode(), once })
        notify('Copied a link for one person. Paste it into a message to them.')
      })}}>Copy a personal link</button>
    </div>
    {invite.links.length > 0 && <ul className="settings" aria-label="Links that nobody used yet">
      {invite.links.map(link => <li key={link.id}>
        <span className="person">Not used yet<small>{accessNames[link.gives]}, until {new Date(link.until).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</small></span>
        <button type="button" className="quiet" onClick={() => {void perform(async () => set((await change('link', folder.path, { cancel: link.id })).people))}}>Cancel</button>
      </li>)}
    </ul>}
  </>
}

/** Which keys the website names for the people on the list, to notice new ones. */
function useNamedKeys(names: string) {
  const [named, setNamed] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    let current = true
    if (names) {
      readAccount('people', { names }).then(({ people }) => {if (current) {setNamed(new Map(people.map(({ username, key }) => [username, key])))}},
        // Without the website there is nothing to compare with.
        () => undefined)
    }
    return () => {current = false}
  }, [names])
  return named
}

function InviteSection({ folder, invite, set }: { folder: Node; invite?: Invite; set: (people: People) => void }) {
  const workspace = useWorkspace()
  const { perform, notify } = workspace
  const servers = workspace.servers.filter(({ id }) => id !== localPlace)
  if (!invite) {
    return <section aria-labelledby="invite-title">
      <h2 id="invite-title">This folder is not shared right now</h2>
      <p>Nobody else can open it. The people below get back in when you share it.</p>
      <button type="button" className="primary" onClick={() => {void perform(async () => {
        await share(folder.path)
        set(await read('people', folder.path))
      })}}>Share this folder</button>
    </section>
  }
  return <section aria-labelledby="invite-title">
    <h2 id="invite-title">Invite with a link</h2>
    <PersonalLinks folder={folder} invite={invite} set={set} />
    <h3>For several people</h3>
    <p>People enter this ID under “Connect to a folder”, or open the link. It lets nobody in by itself: they also need the password, or a place on the list above.</p>
    <div className="invite">
      <output className="folder-id" aria-label="Folder ID">{invite.id}</output>
      <button type="button" onClick={() => {void perform(async () => {
        await copyLink({ id: invite.id, from: myCode() })
        notify('Copied the link.')
      })}}><Icon name="folders" />Copy link</button>
    </div>
    <PasswordForm key={String(invite.password) + invite.gives} invite={invite} save={(password, gives) => perform(async () => set(await change('password', folder.path, { password, gives })))} />
    <p className="hint">{invite.password ? 'Someone with the ID and the password adds themselves to the list above. Changing the password does not affect who is in already.'
      : 'With a password, people can let themselves in. Without one, send personal links or add them above.'}</p>
    {servers.length > 1 && parentOf(folder.path) === serverOf(folder.path) && <label className="server-choice">Shared through
      <select value={serverOf(folder.path)} onChange={event => {void changeServer(folder, event.target.value, workspace)}}>
        {servers.map(({ id }) => <option key={id} value={id}>{serverName(id, workspace)}</option>)}
      </select>
    </label>}
  </section>
}

export function PeopleView({ node }: { node: Node }) {
  const { me, home, root, perform, notify } = useWorkspace()
  const folder = parentOf(node.path)
  const { data: people, error, set } = useLive(() => read('people', folder), 5)
  const owned = people?.owner === me && !people.invalid
  const named = useNamedKeys(owned ? people.members.map(({ username }) => username).join(',') : '')
  // Names that someone wrote into the file by hand come without keys.
  const teach = useEffectEvent(() => {
    if (people && owned) {teachKeys(folder, people).then(next => {if (next !== people) {set(next)}}, () => undefined)}
  })
  const missing = owned ? people.members.filter(({ key }) => !key).map(({ username }) => username).join(',') : ''
  useEffect(() => {if (missing) {teach()}}, [missing])
  if (error) {return <Notice alert>{error}</Notice>}
  if (!people) {return null}
  const owns = people.owner === me
  const save: Save = body => perform(async () => {
    const next = await change('people', folder, body)
    set(next)
    // It would wait in their app for a folder that does not open.
    if (body.person && (body.access === null || body.access === 'none') && next.invite) {await changeAccount('invite-back', { folder: next.invite.id, person: body.person })}
  })
  const trail = trailTo(root, folder)
  const here = trail.at(-1)
  // A folder inside a shared one follows it, unless it is shared by itself too.
  const around = trail.slice(1, -1).findLast(({ id }) => id !== undefined)
  if (people.invalid) {
    return <Notice alert>This file has a mistake in it, so the folder is not shared with anyone. Correct it on the server, or use the menu above to stop sharing and start again.</Notice>
  }
  const mine = people.members.find(member => member.username === me)
  const invite = owns && here && (people.invite || !around) && <InviteSection folder={here} invite={people.invite} set={set} />
  return <div className="people">
    {!people.invite && invite}
    <section aria-labelledby="people-title">
      <h2 id="people-title">Who can open this folder</h2>
      <ul className="settings">
        <li><span className="person">{people.owner}{owns && ' (you)'}</span><span>Owner</span></li>
        {people.members.map(member => <MemberRow key={member.username} member={member} owns={owns} named={named.get(member.username)} save={save} />)}
      </ul>
      {owns ? <><AddPerson add={(person, access) => perform(async () => {
        set(await addPerson(folder, person, access))
        notify('Added. They see it in their app.')
      })} /><p className="hint">Add someone by their username, and the folder waits in their app until they accept it.</p></> : <p className="hint">Only {people.owner} can change this.</p>}
      {mine?.here && <button type="button" onClick={() => {
        void perform(() => change('people', folder, { leave: true })).then(done => {
          if (!done) {return}
          open('', home)
          notify('You left the folder.')
        })
      }}>Leave this folder</button>}
    </section>
    {people.invite && invite}
    {owns && <Shares people={people} save={save} />}
    {owns && !people.invite && around && <p className="hint">This is an exception inside {around.name}. Only people who can open that folder get here.</p>}
    {owns && <p className="hint">Folders inside follow these settings. Add a People file to one of them to make an exception.</p>}
  </div>
}
