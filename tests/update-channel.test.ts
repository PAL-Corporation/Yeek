import assert from 'node:assert/strict'
import { configureUpdateChannel, type UpdateChannelTarget } from '../electron/update-channel'

let channel: string | null = null
let downgrade = false
const updater: UpdateChannelTarget = {
  get channel() { return channel },
  set channel(value) { channel = value; downgrade = true },
  allowPrerelease: false,
  get allowDowngrade() { return downgrade },
  set allowDowngrade(value) { downgrade = value }
}

configureUpdateChannel(updater, false)
assert.equal(updater.channel, 'latest')
assert.equal(updater.allowPrerelease, false)
assert.equal(updater.allowDowngrade, false)

configureUpdateChannel(updater, true)
assert.equal(updater.channel, 'beta')
assert.equal(updater.allowPrerelease, true)
assert.equal(updater.allowDowngrade, true)

configureUpdateChannel(updater, false)
assert.equal(updater.channel, 'latest')
assert.equal(updater.allowPrerelease, false)
assert.equal(updater.allowDowngrade, false)
console.log('Stable-only and Beta opt-in update channels passed.')
