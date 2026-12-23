/**
 * DSH OAuth2 provider plugin.
 *
 * A generic OAuth2 (authorization code / PKCE) sign-in for an OpenAI-compatible
 * gateway. DSH itself has no configurable
 * OAuth2 provider: its built-in `llm-pi-ai` adapter accepts a custom
 * OpenAI-compatible route, but authenticates hand-declared routes only through
 * an API key reference. This plugin supplies the missing OAuth2 half:
 *
 * - registers an authorization flow (`oauth2-provider/<id>`) that runs the
 *   browser authorization-code flow against a loopback redirect URI, exchanges
 *   the code for tokens and keeps the grant in the DSH credential store;
 * - refreshes the access token before it expires (and on startup);
 * - mirrors the current access token into a DSH credential reference
 *   (`credentialRef`, e.g. `OAUTH2_ACCESS_TOKEN`) that `llm-pi-ai` resolves
 *   per request through `apiKeyEnv`;
 * - registers `/oauth2-login`, `/oauth2-status` and `/oauth2-logout` slash
 *   commands, which are how a human starts and manages the sign-in.
 *
 * The Host plugin exports a schemastery `Config` schema and a browser half for
 * the Plugins-page configuration form. Its defaults target the Taiji OAuth2
 * service (`qcode`); other providers can override them from YAML or that form.
 * It does not implement the model transport: `llm-pi-ai` already owns OpenAI
 * Chat Completions streaming, tools, reasoning and model discovery.
 */

import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import z from '@deepseek-ai/schemastery'

export const name = 'oauth2-provider'

/** Services the plugin registers against; all three are part of the Web profile. */
export const inject = ['credentials', 'authorization', 'commands']

/** Credential-record scope, i.e. the owner segment of `oauth2-provider/<id>`. */
export const RECORD_SCOPE = 'oauth2-provider'

export const DEFAULTS = {
  id: 'tj',
  label: '公司内部网络',
  credentialRef: 'OAUTH2_ACCESS_TOKEN',
  authUrl: 'https://auth.taiji.com.cn/realms/taiji/protocol/openid-connect/auth',
  tokenUrl: 'https://auth.taiji.com.cn/realms/taiji/protocol/openid-connect/token',
  clientId: 'qcode',
  clientSecretRef: '',
  scope: 'openid profile email',
  redirectUri: 'http://127.0.0.1:43782/oauth2/callback',
  mode: 'pkce',
  loginTimeoutMs: 5 * 60 * 1000,
  refreshSkewMs: 60 * 1000,
  refreshIntervalMs: 60 * 1000,
  openBrowser: true,
}

const KEY_SEGMENT = /^[a-z][a-z0-9-]*$/
const REF_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

/**
 * The profile row's configuration. Missing fields take the Taiji defaults;
 * explicit empty strings stay empty so an old "not configured" row stays
 * inert. Runtime fields are volatile, so the config page and a running plugin
 * see their current values. `id` is intentionally fixed until a reload.
 */
export const Config = z.object({
  id: z.string().pattern(/^(?:[a-z][a-z0-9-]*)?$/).default(DEFAULTS.id),
  label: z.string().default(DEFAULTS.label).volatile(),
  credentialRef: z.string().pattern(/^(?:[A-Za-z_][A-Za-z0-9_]*)?$/).default(DEFAULTS.credentialRef).volatile(),
  authUrl: z.string().pattern(/^(?:https?:\/\/\S+)?$/).default(DEFAULTS.authUrl).volatile(),
  tokenUrl: z.string().pattern(/^(?:https?:\/\/\S+)?$/).default(DEFAULTS.tokenUrl).volatile(),
  clientId: z.string().default(DEFAULTS.clientId).volatile(),
  clientSecretRef: z.string().pattern(/^(?:[A-Za-z_][A-Za-z0-9_]*)?$/).default(DEFAULTS.clientSecretRef).volatile(),
  scope: z.string().default(DEFAULTS.scope).volatile(),
  redirectUri: z.string().pattern(/^(?:https?:\/\/\S+)?$/).default(DEFAULTS.redirectUri).volatile(),
  mode: z.union([
    z.const('pkce'),
    z.const('authorization_code'),
    z.const(''),
  ]).default(DEFAULTS.mode).volatile(),
  loginTimeoutMs: z.number().default(DEFAULTS.loginTimeoutMs).volatile(),
  refreshSkewMs: z.number().default(DEFAULTS.refreshSkewMs).volatile(),
  refreshIntervalMs: z.number().default(DEFAULTS.refreshIntervalMs).volatile(),
  openBrowser: z.boolean().default(DEFAULTS.openBrowser).volatile(),
})

function currentValue(value) {
  return value && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value
}

function stringValue(value, fallback) {
  const text = currentValue(value)
  return typeof text === 'string' && text.trim() !== '' ? text.trim() : fallback
}

function optionalStringValue(value, fallback = '') {
  const text = currentValue(value)
  return typeof text === 'string' ? text.trim() : fallback
}

function numberValue(value, fallback) {
  const number = currentValue(value)
  return typeof number === 'number' && Number.isFinite(number) && number > 0 ? number : fallback
}

/** Validate and normalize the plugin row's config. */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const cfg = {
    id: stringValue(source.id, DEFAULTS.id),
    label: stringValue(source.label, DEFAULTS.label),
    credentialRef: stringValue(source.credentialRef, DEFAULTS.credentialRef),
    authUrl: optionalStringValue(source.authUrl, DEFAULTS.authUrl),
    tokenUrl: optionalStringValue(source.tokenUrl, DEFAULTS.tokenUrl),
    clientId: optionalStringValue(source.clientId, DEFAULTS.clientId),
    clientSecretRef: optionalStringValue(source.clientSecretRef, DEFAULTS.clientSecretRef),
    scope: stringValue(source.scope, DEFAULTS.scope),
    redirectUri: stringValue(source.redirectUri, DEFAULTS.redirectUri),
    mode: stringValue(source.mode, DEFAULTS.mode),
    loginTimeoutMs: numberValue(source.loginTimeoutMs, DEFAULTS.loginTimeoutMs),
    refreshSkewMs: numberValue(source.refreshSkewMs, DEFAULTS.refreshSkewMs),
    refreshIntervalMs: numberValue(source.refreshIntervalMs, DEFAULTS.refreshIntervalMs),
    openBrowser: currentValue(source.openBrowser) !== false,
  }
  if (!KEY_SEGMENT.test(cfg.id)) {
    throw new Error(`oauth2-provider: config.id "${cfg.id}" must match ${String(KEY_SEGMENT)}`)
  }
  if (!REF_NAME.test(cfg.credentialRef)) {
    throw new Error(`oauth2-provider: config.credentialRef "${cfg.credentialRef}" must be a credential reference name`)
  }
  if (cfg.mode !== 'pkce' && cfg.mode !== 'authorization_code') {
    throw new Error(`oauth2-provider: config.mode must be "pkce" or "authorization_code"`)
  }
  cfg.configured = Boolean(cfg.authUrl && cfg.tokenUrl && cfg.clientId)
  for (const [name, value] of [['authUrl', cfg.authUrl], ['tokenUrl', cfg.tokenUrl]]) {
    if (!value) continue
    try {
      new URL(value)
    } catch (error) {
      throw new Error(`oauth2-provider: invalid ${name}: ${error.message}`)
    }
  }
  if (cfg.configured) {
    let redirect
    try {
      redirect = new URL(cfg.redirectUri)
    } catch (error) {
      throw new Error(`oauth2-provider: invalid redirectUri: ${error.message}`)
    }
    if (redirect.protocol !== 'http:' || !LOOPBACK_HOSTS.has(redirect.hostname) || !redirect.port) {
      throw new Error('oauth2-provider: redirectUri must be http://127.0.0.1:<port>/<path> (or localhost)')
    }
  }
  return cfg
}

/** The credential record key for one configured provider instance. */
export function recordKeyFor(cfg) {
  return `${RECORD_SCOPE}/${cfg.id}`
}

/** A new S256 PKCE verifier/challenge pair. */
export function pkcePair() {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

/** Build the authorization URL with `state` and, for PKCE, the S256 challenge. */
export function buildAuthorizeUrl(cfg, state, challenge) {
  const url = new URL(cfg.authUrl)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', cfg.clientId)
  url.searchParams.set('redirect_uri', cfg.redirectUri)
  url.searchParams.set('scope', cfg.scope)
  url.searchParams.set('state', state)
  if (challenge !== undefined) {
    url.searchParams.set('code_challenge_method', 'S256')
    url.searchParams.set('code_challenge', challenge)
  }
  return url.toString()
}

function base64UrlJson(token) {
  try {
    const payload = token.split('.')[1]
    if (!payload) return undefined
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    return undefined
  }
}

function jwtExp(token) {
  const payload = base64UrlJson(token)
  return typeof payload?.exp === 'number' ? payload.exp : undefined
}

/** Wall-clock expiry in milliseconds, or 0 when the server did not say. */
export function expiresAtMs(tokenResponse) {
  const raw = tokenResponse.expires_in
  const seconds =
    typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : undefined
  if (seconds !== undefined && Number.isFinite(seconds) && seconds > 0) {
    return Date.now() + seconds * 1000
  }
  const exp = jwtExp(tokenResponse.access_token)
  return exp === undefined ? 0 : exp * 1000
}

function asPayload(value) {
  if (!value || typeof value !== 'object' || typeof value.accessToken !== 'string' || value.accessToken === '') {
    return undefined
  }
  return value
}

/** Convert a token-endpoint response into the record payload, keeping old refresh fields. */
export function tokenPayload(tokenResponse, previous = {}, cfg = {}) {
  return {
    accessToken: tokenResponse.access_token,
    refreshToken:
      typeof tokenResponse.refresh_token === 'string' && tokenResponse.refresh_token !== ''
        ? tokenResponse.refresh_token
        : (previous.refreshToken ?? ''),
    expiresAt: expiresAtMs(tokenResponse),
    tokenType:
      typeof tokenResponse.token_type === 'string' ? tokenResponse.token_type : (previous.tokenType ?? 'Bearer'),
    idToken: typeof tokenResponse.id_token === 'string' ? tokenResponse.id_token : previous.idToken,
    scope: typeof tokenResponse.scope === 'string' ? tokenResponse.scope : (previous.scope ?? cfg.scope),
    updatedAt: Date.now(),
  }
}

/** POST form-encoded parameters to the token endpoint and return the JSON response. */
export async function requestToken(cfg, params) {
  const response = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(params).toString(),
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`OAuth2 token endpoint returned HTTP ${response.status}: ${text}`)
  }
  let value
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error(`OAuth2 token endpoint returned invalid JSON: ${text}`)
  }
  if (typeof value?.access_token !== 'string' || value.access_token === '') {
    throw new Error('OAuth2 token response has no access_token')
  }
  return value
}

async function resolveClientSecret(ctx, cfg) {
  if (cfg.mode !== 'authorization_code' || !cfg.clientSecretRef) return undefined
  const hit = await ctx.credentials.resolve(cfg.clientSecretRef)
  if (!hit?.value) {
    throw new Error(`oauth2-provider: client secret reference "${cfg.clientSecretRef}" is not configured`)
  }
  return hit.value
}

/**
 * Start the loopback HTTP server that receives the authorization redirect.
 * Free listen port allocation and IPv6 bracket stripping are handled here.
 */
export async function startCallbackServer(cfg, state, timeoutMs, signal) {
  const redirect = new URL(cfg.redirectUri)
  const host = redirect.hostname.replace(/^\[(.*)\]$/, '$1')
  const port = Number(redirect.port)
  let settle
  const outcome = new Promise((resolve, reject) => {
    settle = { resolve, reject }
  })
  let settled = false
  let timer
  let onAbort
  const finish = (ok, value) => {
    if (settled) return
    settled = true
    if (timer) clearTimeout(timer)
    signal?.removeEventListener?.('abort', onAbort)
    if (ok) settle.resolve(value)
    else settle.reject(value)
  }
  const html = (title, message) =>
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title>` +
    `<body style="font-family:system-ui,sans-serif;padding:2rem"><h2>${title}</h2><p>${message}</p></body></html>`

  const server = createServer((req, res) => {
    try {
      const url = new URL(req.url ?? '/', cfg.redirectUri)
      if (url.pathname !== redirect.pathname) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('Not found')
        return
      }
      if (settled) {
        res.writeHead(410, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('Sign-in already finished')
        return
      }
      const error = url.searchParams.get('error')
      if (error) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(html('Sign-in failed', `The authorization server returned: ${error}`))
        finish(false, new Error(`OAuth2 authorization failed: ${error}`))
        return
      }
      if (url.searchParams.get('state') !== state) {
        res.writeHead(400, { 'content-type': 'text/html; charset=utf-8' })
        res.end(html('Sign-in failed', 'The state parameter does not match.'))
        finish(false, new Error('OAuth2 state mismatch'))
        return
      }
      const code = url.searchParams.get('code')
      if (!code) {
        res.writeHead(400, { 'content-type': 'text/html; charset=utf-8' })
        res.end(html('Sign-in failed', 'The callback has no authorization code.'))
        finish(false, new Error('OAuth2 callback has no code'))
        return
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(html('Sign-in complete', 'You can close this page and return to DeepSeek Harness.'))
      finish(true, code)
    } catch (error) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Internal error')
      finish(false, error)
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  timer = setTimeout(() => {
    finish(false, new Error('OAuth2 sign-in timed out'))
    server.close()
  }, timeoutMs)
  timer.unref?.()
  onAbort = () => {
    finish(false, new Error('OAuth2 sign-in cancelled'))
    server.close()
  }
  if (signal?.aborted) onAbort()
  else signal?.addEventListener?.('abort', onAbort, { once: true })

  return {
    promise: outcome,
    close: () =>
      new Promise((resolve) => {
        if (!server.listening) {
          resolve()
          return
        }
        server.close(() => resolve())
        server.closeAllConnections?.()
      }),
  }
}

/** Open a URL in the user's browser; failures are logged and never fail sign-in. */
export function openBrowser(url, enabled) {
  console.error(`[oauth2-provider] sign-in URL: ${url}`)
  if (!enabled) return
  let command
  let args
  if (process.platform === 'darwin') {
    command = 'open'
    args = [url]
  } else if (process.platform === 'win32') {
    command = 'cmd'
    args = ['/c', 'start', '', url]
  } else {
    command = 'xdg-open'
    args = [url]
  }
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' })
    child.on('error', () => {})
    child.unref()
  } catch {
    // The URL was already printed above; the human can open it by hand.
  }
}

/** Run one complete authorization-code sign-in and commit the grant. */
export async function runFlow(ctx, cfg, key, session) {
  const state = randomBytes(16).toString('hex')
  const pkce = cfg.mode === 'pkce' ? pkcePair() : undefined
  const authUrl = buildAuthorizeUrl(cfg, state, pkce?.challenge)
  const callback = await startCallbackServer(cfg, state, cfg.loginTimeoutMs, session.signal)
  try {
    session.notify({ message: 'Open this page to sign in with OAuth2.', url: authUrl })
    const code = await callback.promise
    const secret = await resolveClientSecret(ctx, cfg)
    const params = {
      grant_type: 'authorization_code',
      client_id: cfg.clientId,
      code,
      redirect_uri: cfg.redirectUri,
    }
    if (pkce) params.code_verifier = pkce.verifier
    if (secret) params.client_secret = secret
    const value = await requestToken(cfg, params)
    const payload = tokenPayload(value, undefined, cfg)
    if (typeof session.commit === 'function') {
      await session.commit({ kind: 'grant', payload })
    } else {
      await ctx.credentials.modifyRecord(key, async () => ({ kind: 'grant', payload }))
    }
    await ctx.credentials.set(cfg.credentialRef, payload.accessToken)
    return payload
  } finally {
    await callback.close()
  }
}

/**
 * Ensure the credential reference holds a fresh access token. Refresh happens
 * under the record's exclusive write lock, so two processes cannot rotate one
 * refresh token twice.
 */
export async function refreshIfNeeded(ctx, cfg, key) {
  const record = await ctx.credentials.readRecord(key)
  if (!record || record.kind !== 'grant') return undefined
  const current = asPayload(record.payload)
  if (!current) return undefined
  const needsRefresh =
    Boolean(current.refreshToken) &&
    current.expiresAt > 0 &&
    Date.now() >= current.expiresAt - cfg.refreshSkewMs
  if (!needsRefresh) {
    await ctx.credentials.set(cfg.credentialRef, current.accessToken)
    return current.accessToken
  }

  let failure
  await ctx.credentials.modifyRecord(key, async (recordNow) => {
    if (!recordNow || recordNow.kind !== 'grant') return undefined
    const now = asPayload(recordNow.payload)
    if (!now?.refreshToken) return undefined
    const stillStale = now.expiresAt > 0 && Date.now() >= now.expiresAt - cfg.refreshSkewMs
    if (!stillStale) return undefined
    try {
      const value = await requestToken(cfg, {
        grant_type: 'refresh_token',
        client_id: cfg.clientId,
        refresh_token: now.refreshToken,
      })
      return { kind: 'grant', payload: tokenPayload(value, now, cfg) }
    } catch (error) {
      failure = error
      return undefined
    }
  })
  if (failure) throw failure
  const updated = await ctx.credentials.readRecord(key)
  const payload = updated?.kind === 'grant' ? asPayload(updated.payload) : undefined
  if (!payload) return undefined
  await ctx.credentials.set(cfg.credentialRef, payload.accessToken)
  return payload.accessToken
}

/** Register commands, the authorization flow and the refresh timer. */
export function apply(ctx, rawConfig = {}) {
  const initialCfg = normalizeConfig(rawConfig)
  const key = recordKeyFor(initialCfg)
  const currentConfig = () => normalizeConfig(rawConfig)
  let disposed = false
  let refreshing = false
  const warn = (message, error) => {
    try {
      ctx.logger?.warn?.(message, error?.message ?? error)
    } catch {
      console.error(message, error)
    }
  }
  const refresh = async () => {
    if (disposed || refreshing) return
    refreshing = true
    let cfg
    try {
      cfg = currentConfig()
      if (!cfg.configured) return
      await refreshIfNeeded(ctx, cfg, key)
    } catch (error) {
      warn(`[oauth2-provider] token refresh failed for ${cfg?.id ?? initialCfg.id}`, error)
    } finally {
      refreshing = false
    }
  }

  if (typeof ctx.on === 'function') {
    // Prepended, so the candidate arrives interpolated and validated by the schema, with its fields as references.
    ctx.on('internal/config', (fiber, next) => {
      const candidate = next()
      if (fiber === ctx.fiber) normalizeConfig(candidate)
      return candidate
    }, { prepend: true })
  }
  // This plugin ships its own Plugins-page configuration form.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['settings'], (scope) => {
      scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
    })
  }
  void refresh()

  ctx.effect(
    () =>
      ctx.authorization.registerFlow({
        key,
        label: initialCfg.label,
        methods: [{ id: 'oauth', label: 'Sign in with OAuth2' }],
        run: (session) => {
          const cfg = currentConfig()
          if (!cfg.configured) {
            throw new Error('OAuth2 is not configured: set authUrl, tokenUrl and clientId in the oauth2-provider plugin config.')
          }
          return runFlow(ctx, cfg, key, session)
        },
      }),
    'oauth2-provider: authorization flow',
  )

  ctx.effect(function* () {
    yield ctx.commands.register({
      name: 'oauth2-login',
      description: 'Sign in with OAuth2 for the configured model provider',
      handler: async (invocation) => {
        let cfg
        try {
          cfg = currentConfig()
        } catch (error) {
          return { kind: 'error', text: `OAuth2 configuration is invalid: ${error?.message ?? error}` }
        }
        if (!cfg.configured) {
          return {
            kind: 'error',
            text: 'OAuth2 is not configured: set authUrl, tokenUrl and clientId in the oauth2-provider plugin config.',
          }
        }
        try {
          const outcome = await ctx.authorization.begin({
            key,
            method: 'oauth',
            signal: invocation?.signal,
            interaction: {
              notify: (notice) => {
                if (notice?.url) openBrowser(notice.url, cfg.openBrowser)
              },
              prompt: () =>
                Promise.reject(new Error('OAuth2 sign-in needs the browser callback; prompts are unsupported')),
            },
          })
          return outcome?.status === 'authorized'
            ? { kind: 'success', text: `Signed in to ${cfg.label}.` }
            : { kind: 'success', text: `OAuth2 sign-in ${outcome?.status ?? 'finished'}.` }
        } catch (error) {
          return { kind: 'error', text: `OAuth2 sign-in failed: ${error?.message ?? error}` }
        }
      },
    })
    yield ctx.commands.register({
      name: 'oauth2-status',
      description: 'Show the OAuth2 sign-in status',
      handler: async () => {
        let cfg
        try {
          cfg = currentConfig()
        } catch (error) {
          return { kind: 'error', text: `OAuth2 configuration is invalid: ${error?.message ?? error}` }
        }
        try {
          const record = await ctx.credentials.readRecord(key)
          const payload = record?.kind === 'grant' ? asPayload(record.payload) : undefined
          if (!payload) return { kind: 'error', text: `Not signed in to ${cfg.label}.` }
          const expiry =
            payload.expiresAt > 0 ? new Date(payload.expiresAt).toISOString() : 'unknown'
          return {
            kind: 'success',
            text: `Signed in to ${cfg.label}. Token expires: ${expiry}. Credential reference: ${cfg.credentialRef}.`,
          }
        } catch (error) {
          return { kind: 'error', text: `OAuth2 status failed: ${error?.message ?? error}` }
        }
      },
    })
    yield ctx.commands.register({
      name: 'oauth2-logout',
      description: 'Remove the stored OAuth2 tokens',
      handler: async () => {
        let cfg
        try {
          cfg = currentConfig()
        } catch (error) {
          return { kind: 'error', text: `OAuth2 configuration is invalid: ${error?.message ?? error}` }
        }
        try {
          await ctx.credentials.deleteRecord(key)
        } catch (error) {
          warn(`[oauth2-provider] failed to delete the grant for ${cfg.id}`, error)
        }
        try {
          await ctx.credentials.unset(cfg.credentialRef)
        } catch {
          // Removing the grant already makes the reference unusable for requests.
        }
        return { kind: 'success', text: `Signed out of ${cfg.label}.` }
      },
    })
  }, 'oauth2-provider: commands')

  let timer
  const clearTimer = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  const schedule = () => {
    clearTimer()
    if (disposed) return
    let delay = DEFAULTS.refreshIntervalMs
    try {
      const cfg = currentConfig()
      if (cfg.configured) delay = Math.max(5000, cfg.refreshIntervalMs)
    } catch {
      // Keep the default interval while a bad config is being rejected.
    }
    timer = setTimeout(() => {
      timer = undefined
      void refresh().finally(schedule)
    }, delay)
    timer.unref?.()
  }
  if (typeof ctx.on === 'function') ctx.on('loader/volatile-update', schedule)
  ctx.effect(function* () {
    schedule()
    yield () => {
      disposed = true
      clearTimer()
    }
  }, 'oauth2-provider: token refresh timer')
}
