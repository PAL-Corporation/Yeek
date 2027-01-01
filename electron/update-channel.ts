export type UpdateChannelTarget = {
  channel: string | null
  allowPrerelease: boolean
  allowDowngrade: boolean
}

export function configureUpdateChannel(updater: UpdateChannelTarget, betaUpdates: boolean) {
  updater.channel = betaUpdates ? 'beta' : 'latest'
  updater.allowPrerelease = betaUpdates
  updater.allowDowngrade = betaUpdates
}

export function stableReleaseUnavailableMessage(error: string) {
  if (/ERR_UPDATER_LATEST_VERSION_NOT_FOUND|Unable to find latest version on GitHub|No published versions on GitHub/i.test(error)) {
    return 'No stable release is published yet. Enable Beta updates to try an early build.'
  }
  return undefined
}
