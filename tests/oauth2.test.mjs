import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  Config,
  DEFAULTS,
  normalizeConfig,
  pkcePair,
  refreshIfNeeded,
  apply,
} from '../index.js'

async function startOAuthServer() {
  const authorizeInputs = []
  const tokenRequests = []
  let challenge
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (url.pathname === '/authorize') {
      const params = Object.fromEntries(url.searchParams)
      authorizeInputs.push(params)
      challenge = params.code_challenge
      const location = new URL(params.redirect_uri)
      location.searchParams.set('code', 'test-code')
      location.searchParams.set('state', params.state)
      res.writeHead(302, { location: location.toString() })
      res.end()
      return
    }
    if (url.pathname === '/token' && req.method === 'POST') {
      let body = ''
      for await (const chunk of req) body += chunk
      const params = Object.fromEntries(new URLSearchParams(body))
      tokenRequests.push(params)
      if (params.grant_type === 'authorization_code') {
        if (params.code !== 'test-code') {
          res.writeHead(400, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ error: 'invalid_grant' }))
          return
        }
        if (challenge !== undefined) {
          const got = createHash('sha256').update(params.code_verifier ?? '').digest('base64url')
          if (got !== challenge) {
            res.writeHead(400, { 'content-type': 'application/json' })
            res.end(JSON.stringify({ error: 'invalid_grant', error_description: 'bad verifier' }))
            return
          }
        }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            access_token: 'access-1',
            refresh_token: 'refresh-1',
            expires_in: 3600,
            token_type: 'Bearer',
          }),
        )
        return
      }
      if (params.grant_type === 'refresh_token') {
        if (params.refresh_token !== 'refresh-1') {
          res.writeHead(400, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ error: 'invalid_grant' }))
          return
        }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            access_token: 'access-2',
            refresh_token: 'refresh-2',
            expires_in: 3600,
          }),
        )
        return
      }
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: 'unsupported_grant_type' }))
      return
    }
    res.writeHead(404)
    res.end('not found')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    base: `http://127.0.0.1:${port}`,
    authorizeInputs,
    tokenRequests,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

function fakeContext() {
  const refs = new Map()
  const records = new Map()
  const disposers = []
  const commands = new Map()
  const flows = new Map()
  const credentials = {
    async resolve(ref) {
      const value = refs.get(String(ref))
      return value === undefined ? undefined : { value, source: 'test' }
    },
    async set(ref, value) {
      refs.set(String(ref), value)
    },
    async unset(ref) {
      refs.delete(String(ref))
    },
    async readRecord(key) {
      return records.get(String(key))
    },
    async modifyRecord(key, mutate) {
      const next = await mutate(records.get(String(key)))
      if (next !== undefined) records.set(String(key), next)
      return records.get(String(key))
    },
    async deleteRecord(key) {
      records.delete(String(key))
    },
  }
  const authorization = {
    registerFlow(flow) {
      flows.set(String(flow.key), flow)
      return () => flows.delete(String(flow.key))
    },
    async begin(request) {
      const flow = flows.get(String(request.key))
      if (!flow) throw new Error(`NO_FLOW for ${request.key}`)
      const controller = new AbortController()
      const follow = async (url) => {
        const first = await fetch(url, { redirect: 'manual' })
        if (first.status < 300 || first.status >= 400) {
          throw new Error(`authorize endpoint returned ${first.status}`)
        }
        const location = first.headers.get('location')
        if (!location) throw new Error('authorize endpoint sent no location')
        await fetch(location)
      }
      const session = {
        method: request.method ?? flow.methods[0].id,
        signal: controller.signal,
        commit: async (record) => {
          await credentials.modifyRecord(request.key, async () => record)
        },
        notify: (notice) => {
          request.interaction.notify(notice)
          if (notice?.url) void follow(notice.url).catch(() => {})
        },
        prompt: (prompt) => request.interaction.prompt(prompt),
      }
      try {
        await flow.run(session)
        return { status: 'authorized' }
      } catch (error) {
        return { status: 'cancelled', error }
      }
    },
    cancel() {},
  }
  const commandRegistry = {
    register(definition) {
      commands.set(definition.name, definition)
      return () => commands.delete(definition.name)
    },
  }
  const context = {
    credentials,
    authorization,
    commands: commandRegistry,
    __commands: commands,
    logger: { warn() {} },
    effect(callback) {
      const result = callback()
      if (result && typeof result.next === 'function') {
        let step = result.next()
        while (!step.done) {
          if (typeof step.value === 'function') disposers.push(step.value)
          step = result.next()
        }
      } else if (typeof result === 'function') {
        disposers.push(result)
      }
      return () => {}
    },
  }
  return { context, refs, records, commands, flows, dispose: () => disposers.forEach((fn) => fn()) }
}

function oauthConfig(base, overrides = {}) {
  return {
    id: 'tj',
    label: 'Taiji',
    credentialRef: 'OAUTH2_ACCESS_TOKEN',
    authUrl: `${base}/authorize`,
    tokenUrl: `${base}/token`,
    clientId: 'dsh',
    redirectUri: 'http://127.0.0.1:43782/oauth2/callback',
    mode: 'pkce',
    openBrowser: false,
    ...overrides,
  }
}

test('PKCE sign-in stores the grant, mirrors the access token and registers commands', async () => {
  const oauth = await startOAuthServer()
  try {
    const { context, refs, records, commands, flows } = fakeContext()
    apply(context, oauthConfig(oauth.base))

    assert.equal(flows.size, 1)
    assert.ok(commands.has('oauth2-login'))
    assert.ok(commands.has('oauth2-status'))
    assert.ok(commands.has('oauth2-logout'))

    const result = await commands.get('oauth2-login').handler({ signal: new AbortController().signal })
    assert.equal(result.kind, 'success', JSON.stringify(result))

    const authorize = oauth.authorizeInputs[0]
    assert.equal(authorize.response_type, 'code')
    assert.equal(authorize.client_id, 'dsh')
    assert.equal(authorize.code_challenge_method, 'S256')
    assert.ok(authorize.code_challenge)
    assert.equal(authorize.redirect_uri, 'http://127.0.0.1:43782/oauth2/callback')

    const exchange = oauth.tokenRequests[0]
    assert.equal(exchange.grant_type, 'authorization_code')
    assert.equal(exchange.code, 'test-code')
    assert.ok(exchange.code_verifier, 'the verifier reaches the token endpoint')
    assert.equal(exchange.client_secret, undefined)

    const record = records.get('oauth2-provider/tj')
    assert.equal(record.kind, 'grant')
    assert.equal(record.payload.accessToken, 'access-1')
    assert.equal(record.payload.refreshToken, 'refresh-1')
    assert.ok(record.payload.expiresAt > Date.now())
    assert.equal(refs.get('OAUTH2_ACCESS_TOKEN'), 'access-1')

    const status = await commands.get('oauth2-status').handler({})
    assert.equal(status.kind, 'success')
    assert.match(status.text, /Signed in to Taiji/)

    const logout = await commands.get('oauth2-logout').handler({})
    assert.equal(logout.kind, 'success')
    assert.equal(records.get('oauth2-provider/tj'), undefined)
    assert.equal(refs.get('OAUTH2_ACCESS_TOKEN'), undefined)
  } finally {
    await oauth.close()
  }
})

test('authorization_code mode sends client_secret from the credential reference and no PKCE challenge', async () => {
  const oauth = await startOAuthServer()
  try {
    const { context, refs } = fakeContext()
    refs.set('OAUTH2_CLIENT_SECRET', 's3cret')
    apply(
      context,
      oauthConfig(oauth.base, {
        mode: 'authorization_code',
        clientSecretRef: 'OAUTH2_CLIENT_SECRET',
      }),
    )
    const login = await context.__commands.get('oauth2-login').handler({
      signal: new AbortController().signal,
    })
    assert.equal(login.kind, 'success', JSON.stringify(login))
    assert.equal(oauth.authorizeInputs[0].code_challenge, undefined)
    assert.equal(oauth.tokenRequests[0].client_secret, 's3cret')
    assert.equal(oauth.tokenRequests[0].code_verifier, undefined)
  } finally {
    await oauth.close()
  }
})

test('expired grants refresh under the record lock and keep the credential reference fresh', async () => {
  const oauth = await startOAuthServer()
  try {
    const { context, refs, records } = fakeContext()
    apply(context, oauthConfig(oauth.base))
    records.set('oauth2-provider/tj', {
      kind: 'grant',
      payload: {
        accessToken: 'stale',
        refreshToken: 'refresh-1',
        expiresAt: Date.now() - 1000,
      },
    })
    const cfg = normalizeConfig(oauthConfig(oauth.base))
    const token = await refreshIfNeeded(context, cfg, 'oauth2-provider/tj')
    assert.equal(token, 'access-2')
    const record = records.get('oauth2-provider/tj')
    assert.equal(record.payload.accessToken, 'access-2')
    assert.equal(record.payload.refreshToken, 'refresh-2')
    assert.equal(refs.get('OAUTH2_ACCESS_TOKEN'), 'access-2')
    assert.equal(oauth.tokenRequests.at(-1).grant_type, 'refresh_token')
    assert.equal(oauth.tokenRequests.at(-1).refresh_token, 'refresh-1')
    assert.equal(oauth.tokenRequests.at(-1).client_secret, undefined)
  } finally {
    await oauth.close()
  }
})

test('config validation rejects non-loopback redirects and defaults a fresh install to Taiji', () => {
  assert.throws(
    () =>
      normalizeConfig({
        authUrl: 'https://auth.example/authorize',
        tokenUrl: 'https://auth.example/token',
        clientId: 'x',
        redirectUri: 'https://example.com/callback',
      }),
    /loopback|127\.0\.0\.1/,
  )
  const defaults = normalizeConfig({})
  assert.equal(defaults.configured, true)
  assert.equal(defaults.credentialRef, 'OAUTH2_ACCESS_TOKEN')
  assert.equal(defaults.authUrl, DEFAULTS.authUrl)
  assert.equal(defaults.tokenUrl, DEFAULTS.tokenUrl)
  assert.equal(defaults.clientId, 'qcode')
  assert.equal(defaults.mode, 'pkce')
  const pair = pkcePair()
  assert.equal(pair.verifier.length, 43)
  assert.equal(pair.challenge.length, 43)
})

test('explicitly blank endpoint fields stay unconfigured instead of falling back to Taiji', () => {
  const blank = normalizeConfig({ authUrl: '', tokenUrl: '', clientId: '' })
  assert.equal(blank.configured, false)
  assert.equal(blank.authUrl, '')
  assert.equal(blank.tokenUrl, '')
  assert.equal(blank.clientId, '')
})

test('Config defaults to Taiji, preserves explicit blanks, and exposes volatile references', () => {
  assert.equal(DEFAULTS.label, '公司内部网络')
  const resolved = Config({})
  assert.equal(resolved.authUrl.get(), DEFAULTS.authUrl)
  assert.equal(resolved.tokenUrl.get(), DEFAULTS.tokenUrl)
  assert.equal(resolved.clientId.get(), 'qcode')
  assert.equal(resolved.label.get(), DEFAULTS.label)

  const blank = Config({ authUrl: '', tokenUrl: '', clientId: '' })
  assert.equal(blank.authUrl.get(), '')
  assert.equal(blank.tokenUrl.get(), '')
  assert.equal(blank.clientId.get(), '')
  assert.equal(normalizeConfig(blank).configured, false)
})

test('normalizeConfig reads the latest value from volatile references', () => {
  const write = Symbol.for('cosmokit.volatile.write')
  let clientId = 'first-client'
  const reference = {
    get: () => clientId,
    [write]: (next) => { clientId = next },
  }
  const raw = {
    authUrl: DEFAULTS.authUrl,
    tokenUrl: DEFAULTS.tokenUrl,
    clientId: reference,
  }
  assert.equal(normalizeConfig(raw).clientId, 'first-client')
  reference[write]('second-client')
  assert.equal(normalizeConfig(raw).clientId, 'second-client')
})

test('unconfigured install still registers the flow and reports a clear command error', async () => {
  const { context, commands, flows, dispose } = fakeContext()
  try {
    apply(context, { authUrl: '', tokenUrl: '', clientId: '' })
    assert.equal(flows.size, 1)
    const login = await commands.get('oauth2-login').handler({})
    assert.equal(login.kind, 'error')
    assert.match(login.text, /not configured/)
    assert.throws(() => [...flows.values()][0].run({}), /not configured/)
  } finally {
    dispose()
  }
})

test('commands read the latest volatile config values after activation', async () => {
  const write = Symbol.for('cosmokit.volatile.write')
  const resolved = Config({})
  const { context, commands, records, dispose } = fakeContext()
  try {
    records.set('oauth2-provider/tj', {
      kind: 'grant',
      payload: { accessToken: 'token', refreshToken: 'refresh', expiresAt: Date.now() + 3600_000 },
    })
    apply(context, resolved)
    let status = await commands.get('oauth2-status').handler({})
    assert.match(status.text, /Signed in to 公司内部网络/)

    resolved.label[write]('Updated label')
    status = await commands.get('oauth2-status').handler({})
    assert.match(status.text, /Signed in to Updated label/)
  } finally {
    dispose()
  }
})

test('package manifest ships the client module and declares its browser dependencies', () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
  assert.equal(pkg.name, '@opentj/dsh-oauth2-provider')
  assert.equal(pkg.version, '0.2.2')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.ok(pkg.files.includes('client.js'))
  assert.deepEqual(pkg.dsh.client, {
    platform: 'web',
    immediately: true,
    inject: [
      '@deepseek-ai/dsh-client-locale',
      '@deepseek-ai/dsh-client-ui-settings',
      '@deepseek-ai/dsh-client-ui-plugin-manager',
    ],
  })
  assert.equal(pkg.dependencies['@deepseek-ai/schemastery'], '~3.20.1')
  execFileSync(process.execPath, ['--check', resolve(root, 'client.js')])
})

test('bundle defaults point at Taiji with the public qcode client', () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const patch = readFileSync(resolve(root, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /^\s+label:\s+公司内部网络\s*$/m)
  assert.match(patch, /^\s+clientId:\s+qcode\s*$/m)
  assert.match(patch, /^\s+authUrl:\s+https:\/\/auth\.taiji\.com\.cn\/realms\/taiji\/protocol\/openid-connect\/auth\s*$/m)
  assert.match(patch, /^\s+tokenUrl:\s+https:\/\/auth\.taiji\.com\.cn\/realms\/taiji\/protocol\/openid-connect\/token\s*$/m)
})

test('bundle row name matches the package name', () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
  const patch = readFileSync(resolve(root, 'cordis.patch.yml'), 'utf8')
  const rowName = patch.match(/^\s+name:\s+['"]?([^'"\s]+)['"]?\s*$/m)?.[1]
  assert.equal(rowName, pkg.name)
})
