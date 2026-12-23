/**
 * Browser half of the OAuth2 provider plugin.
 *
 * The Host plugin exports the schemastery `Config` schema; this module adds the
 * Plugins-page configuration page for its volatile fields. It deliberately uses
 * only React and the public slot/configForms APIs, so it works without a build
 * step or private UI imports.
 */
window.__ModuleLoader__.load({
  id: '@opentj/dsh-oauth2-provider',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'oauth2Settings'
    // Profile entry id, also the config-forms namespace and the ticket's row id.
    const ENTRY_ID = 'oauth2-provider'
    const SLOT_KEY = '@opentj/dsh-oauth2-provider#oauth2-provider'

    // Mirror of the Host defaults. The snapshot normally carries every value;
    // this is only the fallback used while deciding whether a staged edit
    // should inherit from the composition layer.
    const CLIENT_DEFAULTS = {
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
      loginTimeoutMs: 300000,
      refreshSkewMs: 60000,
      refreshIntervalMs: 60000,
      openBrowser: true,
    }

    const zh = {
      summary: 'OAuth2 客户端、端点和令牌刷新设置。',
      loading: '正在加载 OAuth2 配置…',
      unavailable: '此 profile 未提供 OAuth2 provider 配置。',
      readOnly: '此 profile 为只读，无法保存更改。',
      intro: '在此配置 OAuth2 登录和令牌刷新。本表单不会创建或修改 llm-pi-ai 提供方，也不会修改默认模型。',
      stillNeeded: '新装后仍需单独配置一个读取上述凭据引用的 llm-pi-ai 提供方，并单独选择默认模型。',
      idNote: 'provider id 不能在此修改。请在 cordis.patch.yml 中修改并重载 DSH；对应的凭据记录键也会随之改变。',
      incomplete: '认证地址、令牌地址和客户端 ID 全部填写后才会启用登录。',
      saved: '已保存。端点、客户端 ID 和登录模式的更改将在下次登录或刷新时生效。',
      couldNotSave: 'Host 未接受这些更改。请检查各字段后重试。',
      stale: '开始编辑后，此配置已在别处发生变化。请先加载最新值再保存。',
      loadLatest: '加载最新值',
      transport: '无法连接 Host：{message}',
      unsavedStatus: '有未保存的更改',
      savingStatus: '正在保存…',
      required: '必填。',
      invalidUrl: '请输入完整的 http(s) URL。',
      invalidReference: '请输入以字母或下划线开头的名称，只能包含字母、数字和下划线。',
      invalidRedirect: '请使用 127.0.0.1、localhost 或 [::1] 上带显式端口的 http 回环地址，例如 http://127.0.0.1:43782/oauth2/callback。',
      invalidInteger: '请输入正整数。',
      invalidInterval: '请输入不小于 5000 的整数。',
      invalidMode: '请选择受支持的模式。',
      overridden: '已覆盖',
      unsaved: '未保存',
      willReset: '将恢复默认',
      reset: '重置',
      revert: '还原',
      undoReset: '撤销',
      resetAll: '重置所有覆盖项',
      discard: '丢弃更改',
      save: '保存更改',
      saveBusy: '正在保存…',
      sectionIdentity: '提供方标识',
      sectionEndpoints: 'OAuth2 端点',
      sectionSignIn: '登录行为',
      sectionTimers: '令牌有效期',
      label: '显示名称',
      credentialRef: '凭据引用',
      authUrl: '认证地址',
      tokenUrl: '令牌地址',
      clientId: '客户端 ID',
      clientSecretRef: '客户端密钥引用',
      scope: '作用域',
      redirectUri: '回调地址',
      mode: '登录模式',
      loginTimeoutMs: '登录超时（毫秒）',
      refreshSkewMs: '提前刷新（毫秒）',
      refreshIntervalMs: '刷新检查间隔（毫秒）',
      openBrowser: '自动打开浏览器',
      labelHint: '显示在登录提示和状态消息中。新的名称可能要等 DSH 重载后才会出现在流程列表。',
      credentialRefHint: 'llm-pi-ai 会通过 apiKeyEnv 解析该 DSH 凭据引用。修改后旧令牌可能成为孤立记录；请同步更新 llm-pi-ai。',
      authUrlHint: '默认指向太极。留空会禁用登录。下次登录时生效。',
      tokenUrlHint: '默认指向太极。留空会禁用登录。下次登录或刷新时生效。',
      clientIdHint: '太极的公开客户端 ID 为 qcode。留空会禁用登录。下次登录时生效。',
      clientSecretRefHint: 'authorization_code 模式可选使用的凭据引用；不要在这里填写明文密钥。',
      scopeHint: '以空格分隔的 OAuth2 作用域。',
      redirectUriHint: '带显式端口的回环回调地址；必须与服务端注册一致。',
      modeHint: '下次登录时生效。授权码模式需要客户端密钥引用。',
      loginTimeoutMsHint: '等待浏览器登录的最长时间。',
      refreshSkewMsHint: '在访问令牌过期前提前多久刷新。必须为正数。',
      refreshIntervalMsHint: '多久检查一次令牌是否需要刷新。最小 5000。',
      openBrowserHint: '关闭后，登录地址会打印在 Host 终端中。',
      modePkce: 'PKCE（公开客户端）',
      modeAuthorizationCode: '授权码（机密客户端）',
    }

    const en = {
      summary: 'OAuth2 client, endpoints, and token refresh settings.',
      loading: 'Loading OAuth2 configuration…',
      unavailable: 'This profile does not expose the OAuth2 provider configuration.',
      readOnly: 'This profile is read-only, so changes cannot be saved.',
      intro: 'Configure OAuth2 sign-in and token refresh. This form does not create or edit an llm-pi-ai provider or the default model.',
      stillNeeded: 'A fresh install still needs an llm-pi-ai provider that reads the credential reference above, plus a separately selected default model.',
      idNote: 'The provider id is not editable here. Change it in cordis.patch.yml and reload DSH; its credential record key changes with it.',
      incomplete: 'Sign-in stays disabled until the auth URL, token URL, and client ID are all set.',
      saved: 'Saved. Endpoint, client ID, and mode changes apply to the next sign-in or refresh.',
      couldNotSave: 'The Host did not accept these changes. Check the fields and try again.',
      stale: 'This configuration changed elsewhere after you started editing. Load the latest values before saving.',
      loadLatest: 'Load latest',
      transport: 'Could not reach the Host: {message}',
      unsavedStatus: 'Unsaved changes',
      savingStatus: 'Saving…',
      required: 'Required.',
      invalidUrl: 'Enter a complete http(s) URL.',
      invalidReference: 'Use a name starting with a letter or underscore; letters, digits, and underscores only.',
      invalidRedirect: 'Use an http loopback URL on 127.0.0.1, localhost, or [::1] with an explicit port, such as http://127.0.0.1:43782/oauth2/callback.',
      invalidInteger: 'Enter a positive whole number.',
      invalidInterval: 'Enter a whole number of at least 5000.',
      invalidMode: 'Choose a supported mode.',
      overridden: 'Overridden',
      unsaved: 'Unsaved',
      willReset: 'Will reset',
      reset: 'Reset',
      revert: 'Revert',
      undoReset: 'Undo',
      resetAll: 'Reset all overrides',
      discard: 'Discard changes',
      save: 'Save changes',
      saveBusy: 'Saving…',
      sectionIdentity: 'Provider identity',
      sectionEndpoints: 'OAuth2 endpoints',
      sectionSignIn: 'Sign-in behavior',
      sectionTimers: 'Token lifetime',
      label: 'Display label',
      credentialRef: 'Credential reference',
      authUrl: 'Authorization URL',
      tokenUrl: 'Token URL',
      clientId: 'Client ID',
      clientSecretRef: 'Client secret reference',
      scope: 'Scope',
      redirectUri: 'Redirect URI',
      mode: 'Sign-in mode',
      loginTimeoutMs: 'Login timeout (ms)',
      refreshSkewMs: 'Refresh lead time (ms)',
      refreshIntervalMs: 'Refresh check interval (ms)',
      openBrowser: 'Open browser automatically',
      labelHint: 'Shown in sign-in prompts and status messages. A new label may not appear in flow lists until DSH reloads.',
      credentialRefHint: 'The DSH credential reference that llm-pi-ai resolves through apiKeyEnv. Changing it can orphan the old token; update llm-pi-ai separately.',
      authUrlHint: 'Defaults to Taiji. Leave empty to keep sign-in disabled. Applies to the next sign-in.',
      tokenUrlHint: 'Defaults to Taiji. Leave empty to keep sign-in disabled. Applies to the next sign-in or refresh.',
      clientIdHint: "Taiji's public client id is qcode. Leave empty to keep sign-in disabled. Applies to the next sign-in.",
      clientSecretRefHint: 'Optional credential reference for authorization_code mode. Do not enter a plaintext secret.',
      scopeHint: 'Space-separated OAuth2 scopes.',
      redirectUriHint: 'Loopback callback with an explicit port; must match the provider registration.',
      modeHint: 'Applied to the next sign-in. Authorization code mode needs a client secret reference.',
      loginTimeoutMsHint: 'How long to wait for browser sign-in.',
      refreshSkewMsHint: 'How early to refresh before the access token expires. Must be positive.',
      refreshIntervalMsHint: 'How often to check whether the token needs refreshing. Minimum 5000.',
      openBrowserHint: 'When off, the sign-in URL is printed in the Host terminal.',
      modePkce: 'PKCE (public client)',
      modeAuthorizationCode: 'Authorization code (confidential client)',
    }

    const SECTIONS = [
      { key: 'sectionIdentity', fields: ['label', 'credentialRef'] },
      { key: 'sectionEndpoints', fields: ['authUrl', 'tokenUrl', 'clientId', 'clientSecretRef', 'scope', 'redirectUri'] },
      { key: 'sectionSignIn', fields: ['mode', 'openBrowser'] },
      { key: 'sectionTimers', fields: ['loginTimeoutMs', 'refreshSkewMs', 'refreshIntervalMs'] },
    ]

    const FIELD_DEFS = {
      label: { kind: 'text' },
      credentialRef: { kind: 'text' },
      authUrl: { kind: 'text' },
      tokenUrl: { kind: 'text' },
      clientId: { kind: 'text' },
      clientSecretRef: { kind: 'text' },
      scope: { kind: 'text' },
      redirectUri: { kind: 'text' },
      mode: { kind: 'select' },
      loginTimeoutMs: { kind: 'number' },
      refreshSkewMs: { kind: 'number' },
      refreshIntervalMs: { kind: 'number' },
      openBrowser: { kind: 'boolean' },
    }

    const FIELD_ORDER = SECTIONS.flatMap(section => section.fields)
    const REF_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
    const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])
    const MODES = ['pkce', 'authorization_code']

    const CSS = `
      .dsh-oauth2cfg { display: flex; flex-direction: column; min-width: 0; }
      .dsh-oauth2cfg * { box-sizing: border-box; }
      .dsh-oauth2cfg .callout { margin: 0 0 12px; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3); font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
      .dsh-oauth2cfg .callout p { margin: 0; }
      .dsh-oauth2cfg .callout p + p { margin-top: 4px; }
      .dsh-oauth2cfg .job { margin: 0 0 12px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
      .dsh-oauth2cfg .section { min-width: 0; padding: 16px 0; }
      .dsh-oauth2cfg .section + .section { border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .dsh-oauth2cfg .heading { margin: 0; font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--dsw-alias-label-primary); }
      .dsh-oauth2cfg .fields > * + * { border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .dsh-oauth2cfg .field { display: flex; flex-direction: column; gap: 6px; padding: 12px 0; }
      .dsh-oauth2cfg .head { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .dsh-oauth2cfg .label { flex: 1; min-width: 0; font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--dsw-alias-label-primary); }
      .dsh-oauth2cfg .badges { display: inline-flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px; flex: none; }
      .dsh-oauth2cfg .badge { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-4); font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
      .dsh-oauth2cfg .action { border: 0; background: none; padding: 0; font: inherit; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); cursor: pointer; }
      @media (hover: hover) { .dsh-oauth2cfg .action:hover:not(:disabled) { color: var(--dsw-alias-label-primary); } }
      .dsh-oauth2cfg .action:disabled { cursor: default; opacity: 0.4; }
      .dsh-oauth2cfg .input, .dsh-oauth2cfg .select { width: 100%; max-width: 100%; height: 34px; padding: 0 12px; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3); font: inherit; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
      .dsh-oauth2cfg .select { padding-right: 8px; }
      .dsh-oauth2cfg .input:focus-visible, .dsh-oauth2cfg .select:focus-visible { outline: none; border-color: var(--dsw-alias-state-business-primary); }
      .dsh-oauth2cfg .input:disabled, .dsh-oauth2cfg .select:disabled { color: var(--dsw-alias-label-tertiary); cursor: default; }
      .dsh-oauth2cfg .input[aria-invalid='true'], .dsh-oauth2cfg .select[aria-invalid='true'] { border-color: var(--dsw-alias-state-error-primary); }
      .dsh-oauth2cfg .hint, .dsh-oauth2cfg .invalid { margin: 0; font-size: 12px; line-height: 1.5; }
      .dsh-oauth2cfg .hint { color: var(--dsw-alias-label-tertiary); }
      .dsh-oauth2cfg .invalid { color: var(--dsw-alias-label-error); }
      .dsh-oauth2cfg .switch { position: relative; flex: none; width: 30px; height: 18px; padding: 0; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: 999px; background: var(--dsw-alias-bg-layer-4); appearance: none; cursor: pointer; }
      .dsh-oauth2cfg .switch[aria-checked='true'] { border-color: var(--dsw-alias-state-business-primary); background: var(--dsw-alias-state-business-primary); }
      .dsh-oauth2cfg .switch:disabled { cursor: default; opacity: 0.4; }
      .dsh-oauth2cfg .switch:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
      .dsh-oauth2cfg .knob { position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: var(--dsw-alias-label-secondary); }
      .dsh-oauth2cfg .switch[aria-checked='true'] .knob { left: 14px; background: var(--dsw-alias-bg-layer-3); }
      .dsh-oauth2cfg .idNote { margin: 0; padding: 16px 0 0; border-top: 0.5px solid var(--dsw-alias-border-l2); font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-tertiary); }
      .dsh-oauth2cfg .footer { display: flex; flex-direction: column; gap: 10px; padding-top: 16px; border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .dsh-oauth2cfg .actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
      .dsh-oauth2cfg .primary, .dsh-oauth2cfg .secondary { appearance: none; border: 1px solid transparent; border-radius: var(--dsw-radius-md); padding: 5px 14px; font: inherit; font-size: 13px; line-height: 1.5; cursor: pointer; }
      .dsh-oauth2cfg .primary { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-layer-3); }
      .dsh-oauth2cfg .secondary { border-color: var(--dsw-alias-border-l4); background: transparent; color: var(--dsw-alias-label-primary); }
      .dsh-oauth2cfg .primary:disabled, .dsh-oauth2cfg .secondary:disabled { opacity: 0.4; cursor: default; }
      .dsh-oauth2cfg .primary:focus-visible, .dsh-oauth2cfg .secondary:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
      .dsh-oauth2cfg .status { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
      .dsh-oauth2cfg .status.error { color: var(--dsw-alias-label-error); }
      .dsh-oauth2cfg .status.warning { color: var(--dsw-alias-label-secondary); }
      .dsh-oauth2cfg .status.success { color: var(--dsw-alias-label-secondary); }
    `

    function isObject(value) {
      return value !== null && typeof value === 'object'
    }

    function hasOwn(value, key) {
      return isObject(value) && Object.prototype.hasOwnProperty.call(value, key)
    }

    function trimText(value) {
      return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim()
    }

    function parseInteger(value) {
      const text = trimText(value)
      if (!/^[0-9]+$/.test(text)) return Number.NaN
      const number = Number(text)
      return Number.isSafeInteger(number) ? number : Number.NaN
    }

    function httpUrl(text) {
      if (!/^https?:\/\/\S+$/i.test(text)) return false
      try {
        const url = new URL(text)
        return url.protocol === 'http:' || url.protocol === 'https:'
      } catch {
        return false
      }
    }

    function loopbackRedirect(text) {
      if (!/^http:\/\/\S+$/i.test(text)) return false
      try {
        const url = new URL(text)
        return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname) && url.port !== ''
      } catch {
        return false
      }
    }

    function validationKey(field, value) {
      switch (field) {
        case 'label':
        case 'scope':
          return trimText(value) === '' ? 'required' : null
        case 'credentialRef': {
          const text = trimText(value)
          if (text === '') return 'required'
          return REF_NAME.test(text) ? null : 'invalidReference'
        }
        case 'authUrl':
        case 'tokenUrl': {
          const text = trimText(value)
          return text === '' || httpUrl(text) ? null : 'invalidUrl'
        }
        case 'clientSecretRef': {
          const text = trimText(value)
          return text === '' || REF_NAME.test(text) ? null : 'invalidReference'
        }
        case 'redirectUri': {
          const text = trimText(value)
          if (text === '') return 'required'
          return loopbackRedirect(text) ? null : 'invalidRedirect'
        }
        case 'mode':
          return value === '' || value == null || MODES.includes(value) ? null : 'invalidMode'
        case 'loginTimeoutMs':
        case 'refreshSkewMs': {
          const number = parseInteger(value)
          return number > 0 ? null : 'invalidInteger'
        }
        case 'refreshIntervalMs': {
          const number = parseInteger(value)
          if (!(number > 0)) return 'invalidInteger'
          return number >= 5000 ? null : 'invalidInterval'
        }
        default:
          return null
      }
    }

    function comparisonValue(field, value) {
      const definition = FIELD_DEFS[field]
      if (!definition) return value
      if (definition.kind === 'number') return parseInteger(value)
      if (definition.kind === 'boolean') return value === true
      if (field === 'mode') return value === 'authorization_code' ? 'authorization_code' : 'pkce'
      return trimText(value)
    }

    function sameValue(field, left, right) {
      const a = comparisonValue(field, left)
      const b = comparisonValue(field, right)
      if (typeof a === 'number' && Number.isNaN(a)) return false
      if (typeof b === 'number' && Number.isNaN(b)) return false
      return a === b
    }

    function layerValue(layer, field) {
      return hasOwn(layer, field) && layer[field] !== undefined ? layer[field] : undefined
    }

    function effectiveValue(snapshot, field) {
      const value = layerValue(snapshot.value, field)
      return value === undefined ? CLIENT_DEFAULTS[field] : value
    }

    function inheritedValue(snapshot, field) {
      const value = layerValue(snapshot.base, field)
      return value === undefined ? CLIENT_DEFAULTS[field] : value
    }

    function isOverridden(snapshot, field) {
      return hasOwn(snapshot.user, field)
    }

    function fieldText(field, value) {
      const definition = FIELD_DEFS[field]
      if (!definition) return ''
      if (definition.kind === 'boolean') return value === true ? 'true' : 'false'
      if (field === 'mode') return value === 'authorization_code' ? 'authorization_code' : 'pkce'
      if (definition.kind === 'number') return value == null ? '' : String(value)
      return value == null ? '' : String(value)
    }

    function outputValue(field, value) {
      const definition = FIELD_DEFS[field]
      if (!definition) return value
      if (definition.kind === 'number') return parseInteger(value)
      if (definition.kind === 'boolean') return value === true
      return trimText(value)
    }

    function emptyStaging() {
      return { edits: {}, resets: new Set(), revision: null }
    }

    function withoutField(object, field) {
      if (!hasOwn(object, field)) return object
      const next = { ...object }
      delete next[field]
      return next
    }

    function withoutReset(resets, field) {
      if (!resets.has(field)) return resets
      const next = new Set(resets)
      next.delete(field)
      return next
    }

    function stagingReducer(state, action) {
      switch (action.type) {
        case 'edit': {
          const resets = withoutReset(state.resets, action.field)
          const edits = { ...state.edits, [action.field]: action.value }
          return { edits, resets, revision: state.revision ?? action.revision ?? null }
        }
        case 'reset': {
          if (state.resets.has(action.field) && !hasOwn(state.edits, action.field)) return state
          const edits = withoutField(state.edits, action.field)
          const resets = new Set(state.resets)
          resets.add(action.field)
          return { edits, resets, revision: state.revision ?? action.revision ?? null }
        }
        case 'clear-field': {
          const edits = withoutField(state.edits, action.field)
          const resets = withoutReset(state.resets, action.field)
          if (edits === state.edits && resets === state.resets) return state
          if (Object.keys(edits).length === 0 && resets.size === 0) return emptyStaging()
          return { edits, resets, revision: state.revision }
        }
        case 'reset-all': {
          let edits = state.edits
          let resets = state.resets
          let changed = false
          for (const field of action.fields) {
            if (!resets.has(field) || hasOwn(edits, field)) {
              changed = true
              edits = withoutField(edits, field)
              if (!resets.has(field)) {
                if (resets === state.resets) resets = new Set(resets)
                resets.add(field)
              }
            }
          }
          if (!changed) return state
          return { edits, resets, revision: state.revision ?? action.revision ?? null }
        }
        case 'discard':
        case 'saved':
          return emptyStaging()
        default:
          return state
      }
    }

    function buildOps(staging, snapshot) {
      const ops = []
      for (const field of FIELD_ORDER) {
        if (staging.resets.has(field)) {
          ops.push({ op: 'unset', path: [field] })
          continue
        }
        if (!hasOwn(staging.edits, field)) continue
        const draft = staging.edits[field]
        const current = effectiveValue(snapshot, field)
        const inherited = inheritedValue(snapshot, field)
        if (sameValue(field, draft, current)) continue
        if (isOverridden(snapshot, field) && sameValue(field, draft, inherited)) {
          ops.push({ op: 'unset', path: [field] })
        } else {
          ops.push({ op: 'set', path: [field], value: outputValue(field, draft) })
        }
      }
      return ops
    }

    function displayValue(field, snapshot, staging) {
      const reset = staging.resets.has(field)
      const edited = hasOwn(staging.edits, field)
      if (reset) return inheritedValue(snapshot, field)
      if (edited) return staging.edits[field]
      return effectiveValue(snapshot, field)
    }

    function FieldRow(props) {
      const { field, definition, snapshot, staging, disabled, invalidKey, t, uid, onChange, onReset, onClear } = props
      const id = `${uid}-${field}`
      const labelId = `${id}-label`
      const messageId = `${id}-message`
      const value = displayValue(field, snapshot, staging)
      const overridden = isOverridden(snapshot, field)
      const resetStaged = staging.resets.has(field)
      const edited = hasOwn(staging.edits, field)
      const invalid = invalidKey !== null
      const message = invalid ? t(invalidKey) : t(`${field}Hint`)
      const badges = []
      if (overridden && !resetStaged) badges.push(h('span', { key: 'overridden', className: 'badge' }, t('overridden')))
      if (resetStaged) badges.push(h('span', { key: 'will-reset', className: 'badge' }, t('willReset')))
      if (edited) badges.push(h('span', { key: 'unsaved', className: 'badge' }, t('unsaved')))
      const actions = []
      if (overridden && !resetStaged) {
        actions.push(h('button', {
          key: 'reset',
          type: 'button',
          className: 'action',
          disabled,
          onClick: () => { onReset(field) },
        }, t('reset')))
      }
      if (edited || resetStaged) {
        actions.push(h('button', {
          key: 'revert',
          type: 'button',
          className: 'action',
          disabled,
          onClick: () => { onClear(field) },
        }, t(resetStaged ? 'undoReset' : 'revert')))
      }

      let control
      if (definition.kind === 'boolean') {
        const checked = value === true
        control = h('button', {
          id,
          type: 'button',
          role: 'switch',
          className: 'switch',
          'aria-checked': checked,
          'aria-labelledby': labelId,
          'aria-describedby': messageId,
          disabled,
          onClick: () => { onChange(field, !checked) },
        }, h('span', { className: 'knob' }))
      } else if (definition.kind === 'select') {
        const selected = fieldText(field, value)
        control = h('select', {
          id,
          className: 'select',
          value: selected,
          'aria-invalid': invalid || undefined,
          'aria-describedby': messageId,
          disabled,
          onChange: event => { onChange(field, event.target.value) },
        },
        h('option', { value: 'pkce' }, t('modePkce')),
        h('option', { value: 'authorization_code' }, t('modeAuthorizationCode')))
      } else {
        control = h('input', {
          id,
          className: 'input',
          type: 'text',
          inputMode: definition.kind === 'number' ? 'numeric' : undefined,
          autoComplete: 'off',
          spellCheck: false,
          value: fieldText(field, value),
          'aria-invalid': invalid || undefined,
          'aria-describedby': messageId,
          disabled,
          onChange: event => { onChange(field, event.target.value) },
        })
      }

      return h('div', { className: 'field', key: field },
        h('div', { className: 'head' },
          h('label', { id: labelId, className: 'label', htmlFor: id }, t(field)),
          (badges.length > 0 || actions.length > 0)
            ? h('span', { className: 'badges' }, badges, actions)
            : null),
        control,
        h('p', { id: messageId, className: invalid ? 'invalid' : 'hint' }, message))
    }

    function PluginConfigPage(props) {
      const { form, t } = props
      const [snapshot, setSnapshot] = React.useState(() => form.getSnapshot())
      const [staging, dispatch] = React.useReducer(stagingReducer, undefined, emptyStaging)
      const [saving, setSaving] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const mounted = React.useRef(true)
      const uid = React.useId()

      React.useEffect(() => {
        mounted.current = true
        const update = () => { setSnapshot(form.getSnapshot()) }
        update()
        const unsubscribe = form.subscribe(update)
        return () => {
          mounted.current = false
          unsubscribe()
        }
      }, [form])

      if (snapshot.status === 'loading') {
        return h('p', { className: 'job', role: 'status' }, t('loading'))
      }
      if (snapshot.status === 'unavailable') {
        return h('p', { className: 'job', role: 'status' }, t('unavailable'))
      }

      const disabled = !snapshot.writable || saving
      const invalidKeys = {}
      for (const field of FIELD_ORDER) invalidKeys[field] = validationKey(field, displayValue(field, snapshot, staging))
      const invalidFields = FIELD_ORDER.filter(field => invalidKeys[field] !== null)
      const anyInvalid = invalidFields.length > 0
      const ops = anyInvalid ? [] : buildOps(staging, snapshot)
      const hasStaged = Object.keys(staging.edits).length > 0 || staging.resets.size > 0
      const stale = hasStaged && staging.revision !== null && snapshot.revision != null && staging.revision !== snapshot.revision
      const incomplete = ['authUrl', 'tokenUrl', 'clientId'].some(field => trimText(displayValue(field, snapshot, staging)) === '')
      const overriddenFields = FIELD_ORDER.filter(field => isOverridden(snapshot, field))
      const resetTargets = overriddenFields.some(field => !staging.resets.has(field) || hasOwn(staging.edits, field))
      const canSave = snapshot.writable && !saving && hasStaged && !anyInvalid && ops.length > 0 && !stale
      const canDiscard = !saving && hasStaged

      function changeField(field, value) {
        const current = effectiveValue(snapshot, field)
        if (sameValue(field, value, current)) {
          dispatch({ type: 'clear-field', field })
        } else {
          dispatch({ type: 'edit', field, value, revision: snapshot.revision ?? null })
        }
        setNotice(null)
      }

      function resetField(field) {
        dispatch({ type: 'reset', field, revision: snapshot.revision ?? null })
        setNotice(null)
      }

      function clearField(field) {
        dispatch({ type: 'clear-field', field })
        setNotice(null)
      }

      function resetAll() {
        dispatch({ type: 'reset-all', fields: overriddenFields, revision: snapshot.revision ?? null })
        setNotice(null)
      }

      function discard() {
        dispatch({ type: 'discard' })
        setNotice(null)
      }

      function loadLatest() {
        setSnapshot(form.getSnapshot())
        dispatch({ type: 'discard' })
        setNotice(null)
      }

      async function save() {
        if (!canSave) return
        const expected = staging.revision === null ? undefined : staging.revision
        setSaving(true)
        setNotice(null)
        try {
          const accepted = await form.mutate(ops, expected)
          if (!mounted.current) return
          if (accepted) {
            dispatch({ type: 'saved' })
            setSnapshot(form.getSnapshot())
            setNotice({ tone: 'success', text: t('saved') })
          } else {
            const latest = form.getSnapshot()
            setSnapshot(latest)
            const changed = expected !== undefined && latest.revision != null && latest.revision !== expected
            setNotice({ tone: changed ? 'warning' : 'error', text: t(changed ? 'stale' : 'couldNotSave') })
          }
        } catch (error) {
          if (mounted.current) {
            setNotice({
              tone: 'error',
              text: t('transport', { message: error && typeof error.message === 'string' ? error.message : String(error) }),
            })
          }
        } finally {
          if (mounted.current) setSaving(false)
        }
      }

      const sections = SECTIONS.map(section => h('section', {
        key: section.key,
        className: 'section',
        'aria-labelledby': `${uid}-${section.key}`,
      },
      h('h3', { id: `${uid}-${section.key}`, className: 'heading' }, t(section.key)),
      h('div', { className: 'fields' }, section.fields.map(field => h(FieldRow, {
        key: field,
        field,
        definition: FIELD_DEFS[field],
        snapshot,
        staging,
        disabled,
        invalidKey: invalidKeys[field],
        t,
        uid,
        onChange: changeField,
        onReset: resetField,
        onClear: clearField,
      })))))

      const status = saving
        ? t('savingStatus')
        : stale
          ? t('stale')
          : notice
            ? notice.text
            : hasStaged
              ? t('unsavedStatus')
              : ''
      const statusTone = !saving && stale ? 'warning' : notice?.tone ?? ''

      return h('div', { className: 'dsh-oauth2cfg' },
        h('style', null, CSS),
        h('div', { className: 'callout' },
          h('p', null, t('intro')),
          h('p', null, t('stillNeeded'))),
        !snapshot.writable ? h('p', { className: 'job', role: 'status' }, t('readOnly')) : null,
        incomplete && !anyInvalid ? h('p', { className: 'job', role: 'status' }, t('incomplete')) : null,
        sections,
        h('p', { className: 'idNote' }, t('idNote')),
        h('div', { className: 'footer' },
          h('div', { className: 'actions' },
            h('button', {
              type: 'button',
              className: 'primary',
              disabled: !canSave,
              onClick: save,
            }, saving ? t('saveBusy') : t('save')),
            h('button', {
              type: 'button',
              className: 'secondary',
              disabled: !canDiscard,
              onClick: discard,
            }, t('discard')),
            h('button', {
              type: 'button',
              className: 'secondary',
              disabled: disabled || !resetTargets,
              onClick: resetAll,
            }, t('resetAll')),
            stale
              ? h('button', {
                type: 'button',
                className: 'secondary',
                disabled: saving,
                onClick: loadLatest,
              }, t('loadLatest'))
              : null),
          status
            ? h('p', {
              className: `status${statusTone ? ` ${statusTone}` : ''}`,
              role: 'status',
            }, status)
            : null))
    }

    function Page(props) {
      if (props.view === 'summary') return props.t('summary')
      return h(PluginConfigPage, { form: props.form, t: props.t })
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }))
      ctx.effect(() => ctx.configForms.whileServed([ENTRY_ID], () => {
        const form = ctx.configForms.get(ENTRY_ID)
        return ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: SLOT_KEY,
          locale: NS,
        }, props => h(Page, { ...props, form })))
      }))
    }

    return { inject: ['slots', 'locale', 'configForms'], apply }
  },
})
