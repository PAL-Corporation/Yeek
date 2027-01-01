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
