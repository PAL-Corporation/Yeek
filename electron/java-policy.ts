export type Software = 'Paper' | 'Fabric' | 'Vanilla' | 'Forge' | 'NeoForge'

// Prefer the supported LTS for Paper. Other loaders follow Minecraft's runtime baseline.
export function requiredJava(version: string, software: Software): number {
  const parts = version.split('.').map(Number)
  if (parts[0] >= 26) return 25
  const minor = parts[1] || 0, patch = parts[2] || 0
  if (software === 'Paper') {
    if (minor >= 20) return 21
    if (minor >= 17) return 17
    if (minor === 16 && patch === 5) return 16
    if (minor >= 12) return 11
    return 8
  }
  if (minor >= 21 || (minor === 20 && patch >= 5)) return 21
  if (minor >= 18) return 17
  if (minor === 17) return 16
  return 8
}

export function parseJavaMajor(text: string): number | null {
  const match = text.match(/(?:version\s+"?|(?:openjdk|java)\s+)(\d+)(?:\.(\d+))?/i)
  return match ? (Number(match[1]) === 1 ? Number(match[2]) : Number(match[1])) : null
}
