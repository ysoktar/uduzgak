import { useNamesAt, useOthers } from './presence'
import { Badges, colorOf } from './tasks'

/** Who else has the file open, next to its name. */
export function Others() {
  const names = useOthers().map(({ name }) => name).toSorted()
  return names.length > 0 && <span className="others"><span className="hidden">Also here: </span><Badges names={names} /></span>
}

/** The others who are at one task right now. */
export function OthersAt({ spot }: { spot: string }) {
  return useNamesAt(spot).map(name => <span key={name} className="who" style={colorOf(name)} title={name + ' is here'}>{name}</span>)
}
