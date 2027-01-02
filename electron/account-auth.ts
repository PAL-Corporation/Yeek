import { app, ipcMain, safeStorage, shell } from 'electron'
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server as HttpServer } from 'node:http'
import { join } from 'node:path'
import * as fs from 'node:fs/promises'

type AccountUser = { email: string; display_name: string | null; avatar_url: string | null }
type AccountSnapshot = {
  status: 'signed-out' | 'signed-in'
  user?: AccountUser
  plan?: string
  registeredServers?: number
  serverSlotLimit?: number | null
  message?: string
}
type StoredSession = { token: string; expiresAt: number; user?: AccountUser }
type ApiResponse = { ok?: boolean; error?: string; nonce?: string; session_token?: string; expires_at?: number; user?: AccountUser; entitlement?: { plan_name?: string; server_slot_limit?: number | null }; servers?: { registered?: number; limit?: number | null } }

const API_BASE_URL = (process.env.YEEK_API_BASE_URL || 'https://api.yeek.in').replace(/\/+$/, '')
const GOOGLE_DESKTOP_CLIENT_ID = '702240677730-6fpu93f1bunbk51ju5ljo2728qp73cq1.apps.googleusercontent.com'
const sessionFile = join(app.getPath('userData'), 'account-session.bin')
let session: StoredSession | null = null
let sessionLoaded = false
let signInInProgress: Promise<AccountSnapshot> | null = null

function apiUrl(path: string): string {
  const url = new URL(path, API_BASE_URL + '/')
  if (url.protocol !== 'https:' || (url.hostname !== 'api.yeek.in' && !url.hostname.endsWith('.workers.dev'))) {
    throw new Error('The configured Yeek account API must use an approved HTTPS origin.')
  }
  return url.toString()
}
function randomBase64Url(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}
function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}
async function requestJson(path: string, init: RequestInit = {}, token?: string): Promise<ApiResponse> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', 'Bearer ' + token)
  const response = await fetch(apiUrl(path), { ...init, headers, redirect: 'error', signal: AbortSignal.timeout(15000) })
  let body: ApiResponse
  try { body = await response.json() as ApiResponse } catch { body = {} }
  if (!response.ok) {
    if (response.status === 401) throw Object.assign(new Error('Your Yeek session has expired. Sign in again.'), { status: 401 })
    throw new Error(typeof body.error === 'string' ? body.error : 'Yeek account service returned HTTP ' + response.status + '.')
  }
  return body
}
async function loadSession(): Promise<void> {
  if (sessionLoaded) return
  sessionLoaded = true
  if (!safeStorage.isEncryptionAvailable()) return
  try {
    const encrypted = await fs.readFile(sessionFile)
    const saved = JSON.parse(safeStorage.decryptString(encrypted)) as StoredSession
    if (typeof saved.token === 'string' && /^[0-9a-f]{64}$/i.test(saved.token) && saved.expiresAt > Math.floor(Date.now() / 1000)) session = saved
    else await fs.rm(sessionFile, { force: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') await fs.rm(sessionFile, { force: true }).catch(() => {})
  }
}
async function persistSession(): Promise<void> {
  if (!session) return
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure account storage is unavailable on this device.')
  const encrypted = safeStorage.encryptString(JSON.stringify(session))
  await fs.writeFile(sessionFile, encrypted, { mode: 0o600 })
}
async function clearSession(): Promise<void> {
  session = null
  await fs.rm(sessionFile, { force: true }).catch(() => {})
}
async function accountSnapshot(): Promise<AccountSnapshot> {
  await loadSession()
  if (!session) return { status: 'signed-out' }
  try {
    const me = await requestJson('/auth/me', {}, session.token)
    if (!me.user) throw new Error('The account response was incomplete.')
    session.user = me.user
    await persistSession()
    let account: ApiResponse = {}
    try { account = await requestJson('/account', {}, session.token) } catch {}
    return {
      status: 'signed-in',
      user: me.user,
      plan: account.entitlement?.plan_name,
      registeredServers: account.servers?.registered,
      serverSlotLimit: account.servers?.limit
    }
  } catch (error) {
    if ((error as { status?: number }).status === 401) {
      await clearSession()
      return { status: 'signed-out', message: 'Your Yeek account session expired. Sign in again.' }
    }
    return {
      status: 'signed-in',
      user: session.user,
      message: error instanceof Error ? error.message : 'Could not refresh the account.'
    }
  }
}
function callbackListener(expectedState: string): Promise<{ server: HttpServer; redirectUri: string; wait: Promise<string> }> {
  let server: HttpServer
  let resolveCode!: (code: string) => void
  let rejectCode!: (error: Error) => void
  let settled = false
  const wait = new Promise<string>((resolve, reject) => { resolveCode = resolve; rejectCode = reject })
  server = createServer((request, response) => {
    const url = new URL(request.url || '/', 'http://127.0.0.1')
    if (request.method !== 'GET' || url.pathname !== '/oauth2callback') {
      response.writeHead(404, { 'Cache-Control': 'no-store' }).end('Not found.')
      return
    }
    if (url.searchParams.get('state') !== expectedState) {
      response.writeHead(400, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' }).end('Sign-in state did not match. You may close this tab.')
      if (!settled) { settled = true; rejectCode(new Error('Google sign-in state validation failed.')) }
      return
    }
    const code = url.searchParams.get('code')
    const providerError = url.searchParams.get('error')
    response.writeHead(providerError || !code ? 400 : 200, {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/html; charset=utf-8',
      'Connection': 'close'
    }).end(providerError || !code
      ? '<!doctype html><title>Yeek sign-in</title><p>Sign-in was not completed. Return to Yeek to try again.</p>'
      : '<!doctype html><title>Yeek sign-in</title><p>Yeek sign-in is complete. You can return to the app.</p>')
    if (settled) return
    settled = true
    if (providerError || !code) rejectCode(new Error('Google sign-in was not completed.'))
    else resolveCode(code)
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject)
      const address = server.address()
      if (!address || typeof address === 'string') { server.close(); reject(new Error('Could not open a local sign-in callback.')); return }
      const redirectUri = 'http://127.0.0.1:' + address.port + '/oauth2callback'
      resolve({ server, redirectUri, wait })
    })
  })
}
async function signIn(): Promise<AccountSnapshot> {
  await loadSession()
  if (signInInProgress) return signInInProgress
  signInInProgress = (async () => {
    const challenge = await requestJson('/auth/desktop/challenge', { method: 'POST', body: '{}' })
    const nonce = typeof challenge.nonce === 'string' ? challenge.nonce : ''
    if (!/^[0-9a-f]{64}$/i.test(nonce)) throw new Error('The Yeek account service returned an invalid sign-in challenge.')
    const state = randomBase64Url()
    const verifier = randomBase64Url(48)
    const listener = await callbackListener(state)
    try {
      const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      auth.searchParams.set('client_id', GOOGLE_DESKTOP_CLIENT_ID)
      auth.searchParams.set('redirect_uri', listener.redirectUri)
      auth.searchParams.set('response_type', 'code')
      auth.searchParams.set('scope', 'openid email profile')
      auth.searchParams.set('state', state)
      auth.searchParams.set('nonce', nonce)
      auth.searchParams.set('code_challenge', pkceChallenge(verifier))
      auth.searchParams.set('code_challenge_method', 'S256')
      await shell.openExternal(auth.toString())
      const code = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Google sign-in timed out. Please try again.')), 180000)
        timer.unref()
        listener.wait.then(value => { clearTimeout(timer); resolve(value) }, error => { clearTimeout(timer); reject(error) })
      })
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
        body: new URLSearchParams({
          client_id: GOOGLE_DESKTOP_CLIENT_ID,
          code,
          code_verifier: verifier,
          grant_type: 'authorization_code',
          redirect_uri: listener.redirectUri
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(15000)
      })
      if (!tokenResponse.ok) throw new Error('Google could not complete the sign-in. Check the desktop OAuth client configuration.')
      const tokens = await tokenResponse.json() as { id_token?: unknown }
      if (typeof tokens.id_token !== 'string' || tokens.id_token.length > 16384) throw new Error('Google did not return a valid identity token.')
      const exchanged = await requestJson('/auth/desktop/exchange', {
        method: 'POST',
        body: JSON.stringify({ id_token: tokens.id_token, nonce })
      })
      if (typeof exchanged.session_token !== 'string' || !/^[0-9a-f]{64}$/i.test(exchanged.session_token) || typeof exchanged.expires_at !== 'number') {
        throw new Error('The Yeek account service returned an invalid session.')
      }
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure account storage is unavailable on this device.')
      session = { token: exchanged.session_token, expiresAt: exchanged.expires_at, user: exchanged.user }
      await persistSession()
      return await accountSnapshot()
    } finally {
      listener.server.close()
    }
  })()
  try { return await signInInProgress } finally { signInInProgress = null }
}
function registerAccountAuth(): void {
  ipcMain.handle('account:state', () => accountSnapshot())
  ipcMain.handle('account:sign-in', () => signIn())
  ipcMain.handle('account:sign-out', async () => {
    await loadSession()
    const token = session?.token
    if (token) {
      try { await requestJson('/auth/logout', { method: 'POST', body: '{}' }, token) } catch {}
    }
    await clearSession()
    return { status: 'signed-out' } satisfies AccountSnapshot
  })
}
export { registerAccountAuth }
