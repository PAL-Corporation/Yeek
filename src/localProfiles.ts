export const validProfileName = (name: string) => /^[A-Za-z0-9_]{3,16}$/.test(name)
export const sameProfile = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export function readProfiles(storage: Storage): string[] {
  let saved: unknown
  try { saved = JSON.parse(storage.getItem('yeek-local-profiles') || '[]') } catch { saved = [] }
  const names: string[] = []
  const add = (value: unknown) => {
    if (typeof value === 'string' && validProfileName(value) && !names.some(n => sameProfile(n, value))) names.push(value)
  }
  if (Array.isArray(saved)) saved.forEach(add)
  add(storage.getItem('yeek-user'))
  return names
}

export function saveProfiles(storage: Storage, names: string[], active: string) {
  storage.setItem('yeek-local-profiles', JSON.stringify(names))
  if (active) storage.setItem('yeek-user', active)
}
