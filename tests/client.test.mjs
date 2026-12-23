import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function loadClientModule() {
  const source = readFileSync(resolve(root, 'client.js'), 'utf8')
  let definition
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(module) {
          definition = module
        },
      },
    },
  }
  vm.runInNewContext(source, sandbox, { filename: resolve(root, 'client.js') })
  assert.ok(definition, 'client.js registers one module with the DSH module loader')
  return definition
}

function fakeClientContext() {
  const registrations = []
  const localeRegistrations = []
  const whileServedCalls = []
  const formCalls = []
  const slotInjections = []
  const disposers = []
  const form = { fake: 'oauth2-provider-form' }
  const ctx = {
    effect(callback) {
      const result = callback()
      if (typeof result === 'function') disposers.push(result)
      return () => {}
    },
    locale: {
      register(namespace, dictionaries) {
        localeRegistrations.push({ namespace, dictionaries })
        return () => {}
      },
    },
    configForms: {
      get(entryId) {
        formCalls.push(entryId)
        return form
      },
      whileServed(entryIds, register) {
        whileServedCalls.push(entryIds)
        return register()
      },
    },
    slots: {
      inject(name, register) {
        slotInjections.push(name)
        return register()
      },
      register(metadata, component) {
        registrations.push({ metadata, component })
        return () => {}
      },
    },
  }
  return {
    ctx,
    form,
    registrations,
    localeRegistrations,
    whileServedCalls,
    formCalls,
    slotInjections,
    dispose: () => disposers.forEach((dispose) => dispose()),
  }
}

test('client module loads with the expected id and wires the Plugins row config page', () => {
  const definition = loadClientModule()
  assert.equal(definition.id, '@opentj/dsh-oauth2-provider')
  assert.equal(typeof definition.factory, 'function')

  const required = []
  const React = {
    createElement(type, props, ...children) {
      return { type, props, children }
    },
  }
  const exported = definition.factory((name) => {
    required.push(name)
    assert.equal(name, 'react')
    return React
  })
  assert.deepEqual(required, ['react'])
  assert.deepEqual(Array.from(exported.inject), ['slots', 'locale', 'configForms'])
  assert.equal(typeof exported.apply, 'function')

  const fake = fakeClientContext()
  exported.apply(fake.ctx)
  assert.deepEqual(fake.whileServedCalls.map((entryIds) => Array.from(entryIds)), [['oauth2-provider']])
  assert.deepEqual(fake.formCalls, ['oauth2-provider'])
  assert.deepEqual(fake.slotInjections, ['plugins.row.config'])
  assert.equal(fake.registrations.length, 1)
  assert.deepEqual({ ...fake.registrations[0].metadata }, {
    name: 'plugins.row.config',
    key: '@opentj/dsh-oauth2-provider#oauth2-provider',
    locale: 'oauth2Settings',
  })
  assert.equal(typeof fake.registrations[0].component, 'function')

  // The registered component closes over the form returned by configForms.
  const page = fake.registrations[0].component({ view: 'summary', t: (key) => `translated:${key}` })
  assert.equal(page.props.form, fake.form)
  assert.equal(page.type(page.props), 'translated:summary')
  fake.dispose()
})

test('client locale covers both languages with matching keys and the configuration caveats', () => {
  const definition = loadClientModule()
  const exported = definition.factory(() => ({ createElement() {} }))
  const fake = fakeClientContext()
  exported.apply(fake.ctx)

  assert.equal(fake.localeRegistrations.length, 1)
  const { namespace, dictionaries } = fake.localeRegistrations[0]
  assert.equal(namespace, 'oauth2Settings')
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())
  assert.match(dictionaries.zh.intro, /llm-pi-ai/)
  assert.match(dictionaries.zh.stillNeeded, /llm-pi-ai/)
  assert.match(dictionaries.en.intro, /llm-pi-ai/)
  assert.match(dictionaries.en.intro, /default model/)
  assert.match(dictionaries.en.stillNeeded, /default model/)
  fake.dispose()
})
