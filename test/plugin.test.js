import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  apply,
  CLAUDE_DISCOVERY_API,
  anthropicModelsUrl,
  CLAUDE_KNOWN_MODELS,
  CLAUDE_PROVIDER_SETTINGS_NS,
  CLAUDE_PROVIDER_TYPE,
  discoverAnthropicModels,
  isClaudeProviderType,
  readAnthropicModelPage,
  withKnownModelMetadata,
} from '../src/index.js'

const builtClient = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
const packageManifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const helperSource = builtClient.slice(builtClient.indexOf('// BEGIN CLAUDE HELPERS'), builtClient.indexOf('// END CLAUDE HELPERS'))
const helperNames = [...helperSource.matchAll(/function (\w+)\(/g)].map(match => match[1])
const helperBindings = new Function(`${helperSource}; return { ${helperNames.join(', ')}, CLAUDE_KNOWN_MODELS };`)()

function clientFunction(name, bindings = {}) {
  const start = builtClient.indexOf(`function ${name}(`)
  const end = builtClient.indexOf('\n\t\t}', start)
  assert.ok(start >= 0 && end > start)
  const scope = { ...helperBindings, ...bindings }
  return new Function(...Object.keys(scope), `${builtClient.slice(start, end + 4)}; return ${name};`)(...Object.values(scope))
}

test('known Claude input defaults preserve explicit choices and unknown models', () => {
  const defaults = clientFunction('withKnownClaudeInput', { CLAUDE_KNOWN_MODELS })
  for (const id of Object.keys(CLAUDE_KNOWN_MODELS)) {
    assert.deepEqual(defaults({ id }).input, ['text', 'image'])
    assert.deepEqual(defaults({ id, input: ['text'] }).input, ['text'])
    assert.deepEqual(defaults({ id, input: [] }).input, [])
  }
  assert.deepEqual(defaults({ id: 'unknown' }), { id: 'unknown' })
  const native = clientFunction('withNativeClaudeModel', {
    withKnownClaudeInput: defaults,
    withDefaultClaudeReasoning: model => model,
  })
  const model = { id: 'claude-opus-5', reasoningEfforts: { low: 'low', medium: 'medium', high: 'high', max: 'max' }, compat: { custom: true } }
  assert.equal(native(model).input, undefined)
  assert.deepEqual(native(model).compat, { custom: true, forceAdaptiveThinking: true })
  assert.deepEqual(native({ ...model, input: ['text'] }).input, ['text'])
})

test('shared model row keeps native reasoning controls and scopes adaptive controls to Claude', () => {
  const jsx = (type, props) => ({ type, props })
  const row = clientFunction('ModelRow', {
    react_jsx_runtime: { jsx, jsxs: jsx },
    react: { useId: () => "row-test" },
    textOf$2: clientFunction('textOf$2'),
    ModelsSection_module_css_default: {},
    _deepseek_ai_dsh_client_ui_primitives_client: { useRowDragPreview: () => ({}) },
    ModelInputTypes: 'input-types',
    ModelReasoningEfforts: 'reasoning-editor',
  })
  const collect = (tree, type) => {
    if (!tree || typeof tree !== 'object') return []
    if (Array.isArray(tree)) return tree.flatMap(item => collect(item, type))
    return [...(tree.type === type ? [tree] : []), ...collect(tree.props?.children, type)]
  }
  let changed
  const model = { id: 'claude-opus-5', input: ['text'], maxTokens: 123 }
  const props = { model, order: {}, position: 1, t: key => key, expanded: true, disabled: false, failures: new Map(),
    inputField: 'input', inputFallback: ['text', 'image'], contextWindow: {}, maxTokens: {},
    onChange: next => { changed = next } }
  assert.equal(collect(row(props), 'select').length, 0)
  const tree = row({ ...props, thinkingPresets: true, reasoningLevels: ['off', 'high'], adaptiveFallback: true })
  assert.equal(collect(tree, 'input-types').length, 1)
  assert.equal(collect(tree, 'select').length, 0)
  const editor = collect(tree, 'reasoning-editor')[0]
  assert.equal(editor.props.claude, true)
  assert.equal(editor.props.adaptiveFallback, true)
  editor.props.onChange({ ...model, reasoningEfforts: { high: 'custom-high' } })
  assert.deepEqual(changed.reasoningEfforts, { high: 'custom-high' })
})

test('RC2 URL validation accepts HTTP endpoints and rejects invalid protocols', () => {
  const valid = clientFunction('isHttpUrl')
  assert.equal(valid('https://gateway.example/v1'), true)
  assert.equal(valid('http://localhost:8080'), true)
  for (const url of ['', 'gateway.example', 'ftp://gateway.example', 'javascript:alert(1)']) {
    assert.equal(valid(url), false)
  }
  assert.match(builtClient, /baseURL: normalizedBaseURL/)
  assert.match(builtClient, /probeBlocked:\s*baseUrlInvalid\s*\? "customBaseUrlInvalid"/)
})

test('RC2 provider diagnostics survive the directory join even for inactive providers', () => {
  const join = clientFunction('joinProviderDirectory')
  const rows = join([], [{ provider: 'broken', displayName: 'Broken', settingsNs: 'llm-pi-ai',
    settingsPath: ['providers', 'broken'], error: 'Model configuration needs repair' }])
  assert.equal(rows[0].active, false)
  assert.equal(rows[0].error, 'Model configuration needs repair')
  assert.match(builtClient, /role: "alert",[\s\S]*?children: row\.entry\.error/)
})

test('builds the forked section against DSH 0.4.0-alpha.1', () => {
  assert.equal(packageManifest.exports['./client'], './lib/client.js')
  assert.equal(packageManifest.scripts.build, 'node scripts/build-client.mjs')
  assert.equal(packageManifest.devDependencies['@deepseek-ai/dsh-client-ui-settings-models'], '0.4.0-alpha.1')
  assert.ok(!packageManifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-runtime'))
})

test('model selection removes unchecked listed rows while preserving custom settings and unlisted rows', () => {
  const start = builtClient.indexOf('const configuredIds =');
  const end = builtClient.indexOf('const toggle =', start);
  const reconcile = new Function('react', 'TextSearchIndex', 'models', 'candidates', 'flipped', 'adopt', 'props', 'withFetchedClaudeMetadata', 'textOf$1', 'onChange', 'rowState', 'closePicker',
    builtClient.slice(start, end) + '; return { adoptPicked, emptiesList };');
  const custom = { id: 'claude-opus-5', contextWindow: 456000, reasoningEfforts: { high: 'max' }, compat: { forceAdaptiveThinking: false } };
  const unlisted = { id: 'private-model' };
  let saved, removed;
  const run = (models, candidates, flipped) => reconcile({ useMemo: fn => fn(), useCallback: fn => fn }, class {}, models, candidates, new Set(flipped), x => ({ ...x }), { thinkingPresets: true }, helperBindings.withFetchedClaudeMetadata, (x, k) => x[k], x => { saved = x }, { forget: x => { removed = x } }, () => {});
  const result = run([custom, { id: 'old-model' }, unlisted], [{ id: custom.id }, { id: 'old-model' }, { id: 'claude-haiku-4-5' }], ['old-model', 'claude-haiku-4-5']);
  assert.equal(result.emptiesList, false);
  result.adoptPicked();
  assert.equal(saved[0], custom);
  assert.equal(saved[1], unlisted);
  assert.deepEqual([...removed], [1]);
  assert.equal(saved[2].compat.forceAdaptiveThinking, false);
  assert.deepEqual(saved[2].reasoningEfforts, { off: null, high: 'high' });
  assert.equal(run([{ id: 'only' }], [{ id: 'only' }], ['only']).emptiesList, true);
});

test('filtered selection changes only visible candidates', () => {
  const start = builtClient.indexOf('const toggleVisibleCandidates =');
  const end = builtClient.indexOf('const askable =', start);
  const toggle = new Function('react', 'visibleCandidates', 'allVisibleCandidatesPicked', 'pickedByDefault', 'setFlipped', builtClient.slice(start, end) + '; return toggleVisibleCandidates;');
  let flipped = new Set(['hidden-model']);
  toggle({ useCallback: fn => fn }, [{ id: 'visible-model' }], false, () => false, update => { flipped = update(flipped) })();
  assert.deepEqual([...flipped].sort(), ['hidden-model', 'visible-model']);
  toggle({ useCallback: fn => fn }, [{ id: 'visible-model' }], true, () => false, update => { flipped = update(flipped) })();
  assert.deepEqual([...flipped], ['hidden-model']);
});

test('built client patches the alpha operations world, not the removed rc APIs', () => {
  assert.match(builtClient, /operations\.writeSettings\(\s*CLAUDE_PROVIDER_SETTINGS_NS/)
  assert.match(builtClient, /thinkingPresets: isClaudeProvider\(row, state\)/)
  assert.match(builtClient, /claudeCustomAdd/)
  assert.doesNotMatch(builtClient, /api\.settings\.mutate/)
  assert.doesNotMatch(builtClient, /require\("@deepseek-ai\/dsh-client-runtime\/client"\)/)
  assert.doesNotMatch(builtClient, /require\("@deepseek-ai\/dsh-client-schema-form"\)/)
})

test('built client writes native adaptive-thinking settings', () => {
  assert.match(builtClient, /forceAdaptiveThinking: enabled/)
  assert.match(builtClient, /withNativeClaudeProfile\(credentialDraft\)/)
  assert.match(builtClient, /reasoningEfforts: reasoningEffortsForPreset/)
})

test('saving a single custom level preserves its wire value and independent adaptive state', () => {
  const { withNativeClaudeModel, withClaudeAdaptive } = helperBindings
  const model = { id: 'claude-opus-5', input: [], reasoningEfforts: { high: 'max' }, compat: { other: 7, forceAdaptiveThinking: true } }
  assert.deepEqual(withNativeClaudeModel(model), model)
  const disabled = withClaudeAdaptive(model, false)
  assert.deepEqual(withNativeClaudeModel(disabled), { ...model, compat: { other: 7, forceAdaptiveThinking: false } })
  assert.equal(model.compat.forceAdaptiveThinking, true)
})

test('turning native reasoning configuration off stays off across save and drops an invalid profile default', () => {
  const withoutEfforts = clientFunction('withEfforts')({ id: 'claude-opus-5', reasoningEfforts: { high: 'high' }, compat: { forceAdaptiveThinking: true } }, undefined)
  const saved = helperBindings.withNativeClaudeProfile({ api: 'anthropic-messages', reasoning: 'high', models: [withoutEfforts] })
  assert.equal(Object.hasOwn(saved.models[0], 'reasoningEfforts'), false)
  assert.equal(Object.hasOwn(saved, 'reasoning'), false)
  assert.equal(saved.models[0].compat.forceAdaptiveThinking, true)
  assert.deepEqual(helperBindings.withNativeClaudeProfile(saved), saved)
})

test('Claude 4.5 aliases initialize capacities, vision and off/high without adaptive thinking', () => {
  for (const id of ['claude-haiku-4-5', 'claude-haiku-4-5-20251001',
    'claude-opus-4-5', 'claude-opus-4-5-20251101',
    'claude-sonnet-4-5', 'claude-sonnet-4-5-20250929']) {
    const model = helperBindings.withFetchedClaudeMetadata({ id })
    assert.deepEqual(helperBindings.CLAUDE_KNOWN_MODELS[id], CLAUDE_KNOWN_MODELS[id])
    assert.equal(model.contextWindow, 200000)
    assert.equal(model.maxTokens, 64000)
    assert.deepEqual(model.input, ['text', 'image'])
    assert.deepEqual(withKnownModelMetadata({ id }), { id, contextWindow: 200000, maxTokens: 64000 })
    assert.deepEqual(model.reasoningEfforts, { off: null, high: 'high' })
    assert.equal(model.compat.forceAdaptiveThinking, false)
    assert.equal(helperBindings.withNativeClaudeModel({ ...model, compat: { forceAdaptiveThinking: true } }).compat.forceAdaptiveThinking, false)
  }
})

test('new model identity applies defaults once without replacing later custom edits', () => {
  const { newClaudeModel, carryClaudeDraft, finishClaudeDraft, withNativeClaudeModel } = helperBindings
  const blank = newClaudeModel()
  const typed = carryClaudeDraft(blank, { ...blank, id: 'claude-haiku-4-5', maxTokens: 12000, input: ['text'] })
  const initialized = finishClaudeDraft(typed)
  assert.deepEqual(initialized.reasoningEfforts, { off: null, high: 'high' })
  assert.equal(initialized.maxTokens, 12000)
  assert.deepEqual(initialized.input, ['text'])
  const custom = { ...initialized, reasoningEfforts: { high: 'custom' } }
  assert.equal(finishClaudeDraft(custom), custom)
  assert.deepEqual(withNativeClaudeModel(custom).reasoningEfforts, { high: 'custom' })
  const unknown = carryClaudeDraft(newClaudeModel(), { id: 'proxy-claude-model' })
  assert.equal(finishClaudeDraft(unknown).compat.forceAdaptiveThinking, true)
})

test('profile adaptive fallback migrates without overwriting explicit per-model choices', () => {
  const profile = { api: 'anthropic-messages', reasoning: 'high', compat: { forceAdaptiveThinking: true, retained: true }, models: [
    { id: 'proxy-a', reasoningEfforts: { high: 'custom' } },
    { id: 'proxy-b', reasoningEfforts: { high: 'high' }, compat: { forceAdaptiveThinking: false } }
  ] }
  const saved = helperBindings.withNativeClaudeProfile(profile)
  assert.equal(saved.models[0].compat.forceAdaptiveThinking, true)
  assert.equal(saved.models[1].compat.forceAdaptiveThinking, false)
  assert.deepEqual(saved.compat, { retained: true })
  assert.equal(saved.reasoning, 'high')
  assert.equal(profile.models[0].compat, undefined)
})

test('official optional Off value is editable and retired preset notices are absent', () => {
  assert.match(builtClient, /placeholder: level === "off" \? t\("modelReasoningOffValuePlaceholder"\) : level/)
  assert.match(builtClient, /modelReasoningOffValuePlaceholder: "可选"/)
  assert.match(builtClient, /"aria-invalid": !acceptedValue\(level, wire\),\s*disabled: disabled \|\| levelsOnly/)
  assert.doesNotMatch(builtClient, /thinkingPresetToggle|adaptiveClaudeEnabled|已按模型自动填入|已自动关闭/)
})

test('builds the Anthropic models endpoint from the Messages base URL', () => {
  assert.equal(anthropicModelsUrl('https://api.anthropic.com').href, 'https://api.anthropic.com/v1/models')
  assert.equal(anthropicModelsUrl('https://proxy.example.com/v1').href, 'https://proxy.example.com/v1/models')
  assert.equal(anthropicModelsUrl('https://proxy.example.com/v1/?x=1#y').href, 'https://proxy.example.com/v1/models')
  assert.throws(() => anthropicModelsUrl('ftp://api.anthropic.com'), /http 或 https/)
  assert.throws(() => anthropicModelsUrl('not a url'), /有效 URL/)
})

test('parses Anthropic model pages and skips malformed rows', () => {
  const page = readAnthropicModelPage({
    data: [
      { id: 'claude-opus-5', display_name: 'Claude Opus 5', context_window: 1000000, max_output_tokens: 128000 },
      { id: '' },
      null,
      { name: 'no id' },
      { id: 'claude-sonnet-5' },
    ],
    has_more: true,
    last_id: 'claude-sonnet-5',
  })
  assert.deepEqual(page.models, [
    { id: 'claude-opus-5', name: 'Claude Opus 5', contextWindow: 1000000, maxTokens: 128000 },
    { id: 'claude-sonnet-5' },
  ])
  assert.equal(page.hasMore, true)
  assert.equal(page.lastId, 'claude-sonnet-5')
  assert.throws(() => readAnthropicModelPage({}), /data 数组/)
})

test('fills recorded capacities for known Claude model ids', () => {
  assert.deepEqual(withKnownModelMetadata({ id: 'claude-opus-5' }), {
    id: 'claude-opus-5',
    contextWindow: CLAUDE_KNOWN_MODELS['claude-opus-5'].contextWindow,
    maxTokens: CLAUDE_KNOWN_MODELS['claude-opus-5'].maxTokens,
  })
  assert.deepEqual(withKnownModelMetadata({ id: 'unknown-model', maxTokens: 5 }), { id: 'unknown-model', maxTokens: 5 })
  assert.deepEqual(CLAUDE_KNOWN_MODELS['claude-fable-5-1'], { contextWindow: 1000000, maxTokens: 128000, preset: 'five' })
})

function jsonResponse(body) {
  const text = JSON.stringify(body)
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-length': String(text.length) }),
    body: new Blob([text]).stream(),
  }
}

test('discovery follows cursor pagination, dedupes, and applies recorded metadata', async () => {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(url.href)
    if (url.searchParams.get('after_id') === null) {
      return jsonResponse({ data: [{ id: 'claude-opus-5' }, { id: 'other-model' }], has_more: true, last_id: 'other-model' })
    }
    return jsonResponse({ data: [{ id: 'other-model' }, { id: 'claude-haiku-4-5' }], has_more: false })
  }
  const models = await discoverAnthropicModels({ baseURL: 'https://api.anthropic.com', apiKey: 'sk-test', fetchImpl })
  assert.deepEqual(models.map(model => model.id), ['claude-opus-5', 'other-model', 'claude-haiku-4-5'])
  assert.equal(models[0].contextWindow, 1000000)
  assert.equal(models[1].contextWindow, undefined)
  assert.deepEqual(calls, [
    'https://api.anthropic.com/v1/models',
    'https://api.anthropic.com/v1/models?after_id=other-model',
  ])
})

test('discovery honors the caller signal', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    discoverAnthropicModels({ baseURL: 'https://api.anthropic.com', apiKey: 'sk-test', signal: controller.signal, fetchImpl: async () => { throw new Error('unreachable') } }),
    /已取消/,
  )
})

test('recognizes only provider ids explicitly registered under the Claude provider type', () => {
  const settings = { providerTypes: { xiaobai: CLAUDE_PROVIDER_TYPE } }
  assert.equal(isClaudeProviderType(settings, 'xiaobai'), true)
  assert.equal(isClaudeProviderType(settings, 'generic-anthropic-route'), false)
  assert.equal(isClaudeProviderType({ providerTypes: { xiaobai: 'other-type' } }, 'xiaobai'), false)
  assert.equal(isClaudeProviderType(undefined, 'xiaobai'), false)
})

function fakeContext({ typed }) {
  const cleanups = []
  const llm = { discoverModels: async () => ['upstream'], listConfigurableProviders: () => [{ provider: 'test', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'test'] }] }
  const ctx = {
    llm,
    settings: {
      register: (ns, _schema, _options) => {
        assert.equal(ns, CLAUDE_PROVIDER_SETTINGS_NS)
        return { get: () => ({ providerTypes: typed ? { myclaude: CLAUDE_PROVIDER_TYPE } : {} }) }
      },
    },
    get: () => undefined,
    effect: (factory) => { cleanups.push(factory()) },
  }
  return { ctx, llm, dispose: () => { for (const cleanup of cleanups) cleanup() } }
}

test('leaves every non-Claude interrogation upstream with the alpha signal parameter', async () => {
  const { ctx, llm, dispose } = fakeContext({ typed: false })
  let seen
  llm.discoverModels = async function (settingsNs, request, signal) {
    seen = { settingsNs, request, signal }
    return ['upstream']
  }
  apply(ctx)
  const signal = new AbortController().signal
  assert.deepEqual(await llm.discoverModels('llm-pi-ai', { provider: 'generic', api: 'anthropic-messages' }, signal), ['upstream'])
  assert.equal(seen.signal, signal)
  assert.equal(seen.request.api, 'anthropic-messages')
  dispose()
})

test('maps the built-in anthropic route back to its stock catalog', async () => {
  const { ctx, llm, dispose } = fakeContext({ typed: true })
  let seen
  llm.discoverModels = async function (settingsNs, request, signal) {
    seen = { settingsNs, request, signal }
    return ['upstream']
  }
  apply(ctx)
  assert.deepEqual(await llm.discoverModels('llm-pi-ai', { provider: 'anthropic', api: CLAUDE_DISCOVERY_API }), ['upstream'])
  assert.equal(seen.request.api, 'anthropic-messages')
  dispose()
})

test('intercepts only the Claude discovery api and requires a baseURL', async () => {
  const { ctx, llm, dispose } = fakeContext({ typed: true })
  apply(ctx)
  await assert.rejects(
    llm.discoverModels('llm-pi-ai', { provider: 'myclaude', api: CLAUDE_DISCOVERY_API }),
    /API 地址/,
  )
  dispose()
})

test('restores the upstream discovery on disposal', async () => {
  const { ctx, llm, dispose } = fakeContext({ typed: true })
  const upstream = llm.discoverModels
  apply(ctx)
  assert.notEqual(llm.discoverModels, upstream)
  dispose()
  assert.equal(llm.discoverModels, upstream)
})

test('Opus 5.5 discovery and saved model use official capacities, vision and adaptive five-level thinking', async () => {
  const id = 'claude-opus-5-5'
  const models = await discoverAnthropicModels({
    baseURL: 'https://example.com', apiKey: 'test-key',
    fetchImpl: async () => jsonResponse({ data: [{ id }], has_more: false }),
  })
  assert.equal(models[0].contextWindow, 1000000)
  assert.equal(models[0].maxTokens, 128000)
  const tableStart = builtClient.indexOf('const CLAUDE_KNOWN_MODELS = ')
  const tableEnd = builtClient.indexOf('\n\t\t});', tableStart)
  const clientModels = new Function(`${builtClient.slice(tableStart, tableEnd + 7)}; return CLAUDE_KNOWN_MODELS;`)()
  assert.deepEqual(clientModels[id], CLAUDE_KNOWN_MODELS[id])
  const five = { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' }
  const reasoningEffortsForPreset = clientFunction('reasoningEffortsForPreset', { CLAUDE_FIVE_EFFORTS: five })
  const withDefaultClaudeReasoning = clientFunction('withDefaultClaudeReasoning', { reasoningEffortsForPreset })
  const withKnownClaudeInput = clientFunction('withKnownClaudeInput', { CLAUDE_KNOWN_MODELS: clientModels })
  const fetched = clientFunction('withFetchedClaudeMetadata', { CLAUDE_KNOWN_MODELS: clientModels, withKnownClaudeInput, withDefaultClaudeReasoning, reasoningEffortsForPreset })(models[0])
  const saved = clientFunction('withNativeClaudeModel', { withKnownClaudeInput, withDefaultClaudeReasoning })(fetched)
  assert.equal(saved.contextWindow, 1000000)
  assert.equal(saved.maxTokens, 128000)
  assert.deepEqual(saved.input, ['text', 'image'])
  assert.deepEqual(saved.reasoningEfforts, five)
  assert.equal(saved.compat.forceAdaptiveThinking, true)
})

test('Sonnet 5.5 discovery and saved model use official capacities, vision and adaptive five-level thinking', async () => {
  const id = 'claude-sonnet-5-5'
  const models = await discoverAnthropicModels({
    baseURL: 'https://example.com', apiKey: 'test-key',
    fetchImpl: async () => jsonResponse({ data: [{ id }], has_more: false }),
  })
  assert.equal(models[0].contextWindow, 1000000)
  assert.equal(models[0].maxTokens, 128000)
  const tableStart = builtClient.indexOf('const CLAUDE_KNOWN_MODELS = ')
  const tableEnd = builtClient.indexOf('\n\t\t});', tableStart)
  const clientModels = new Function(`${builtClient.slice(tableStart, tableEnd + 7)}; return CLAUDE_KNOWN_MODELS;`)()
  assert.deepEqual(clientModels[id], CLAUDE_KNOWN_MODELS[id])
  const five = { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' }
  const reasoningEffortsForPreset = clientFunction('reasoningEffortsForPreset', { CLAUDE_FIVE_EFFORTS: five })
  const withDefaultClaudeReasoning = clientFunction('withDefaultClaudeReasoning', { reasoningEffortsForPreset })
  const withKnownClaudeInput = clientFunction('withKnownClaudeInput', { CLAUDE_KNOWN_MODELS: clientModels })
  const fetched = clientFunction('withFetchedClaudeMetadata', { CLAUDE_KNOWN_MODELS: clientModels, withKnownClaudeInput, withDefaultClaudeReasoning, reasoningEffortsForPreset })(models[0])
  const saved = clientFunction('withNativeClaudeModel', { withKnownClaudeInput, withDefaultClaudeReasoning })(fetched)
  assert.equal(saved.contextWindow, 1000000)
  assert.equal(saved.maxTokens, 128000)
  assert.deepEqual(saved.input, ['text', 'image'])
  assert.deepEqual(saved.reasoningEfforts, five)
  assert.equal(saved.compat.forceAdaptiveThinking, true)
})

test('Fable 5.2 discovery and saved model use official capacities, vision and adaptive five-level thinking', async () => {
  const id = 'claude-fable-5-2'
  const models = await discoverAnthropicModels({
    baseURL: 'https://example.com', apiKey: 'test-key',
    fetchImpl: async () => jsonResponse({ data: [{ id }], has_more: false }),
  })
  assert.equal(models[0].contextWindow, 1000000)
  assert.equal(models[0].maxTokens, 128000)
  const tableStart = builtClient.indexOf('const CLAUDE_KNOWN_MODELS = ')
  const tableEnd = builtClient.indexOf('\n\t\t});', tableStart)
  const clientModels = new Function(`${builtClient.slice(tableStart, tableEnd + 7)}; return CLAUDE_KNOWN_MODELS;`)()
  assert.deepEqual(clientModels[id], CLAUDE_KNOWN_MODELS[id])
  const five = { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' }
  const reasoningEffortsForPreset = clientFunction('reasoningEffortsForPreset', { CLAUDE_FIVE_EFFORTS: five })
  const withDefaultClaudeReasoning = clientFunction('withDefaultClaudeReasoning', { reasoningEffortsForPreset })
  const withKnownClaudeInput = clientFunction('withKnownClaudeInput', { CLAUDE_KNOWN_MODELS: clientModels })
  const fetched = clientFunction('withFetchedClaudeMetadata', { CLAUDE_KNOWN_MODELS: clientModels, withKnownClaudeInput, withDefaultClaudeReasoning, reasoningEffortsForPreset })(models[0])
  const saved = clientFunction('withNativeClaudeModel', { withKnownClaudeInput, withDefaultClaudeReasoning })(fetched)
  assert.equal(saved.contextWindow, 1000000)
  assert.equal(saved.maxTokens, 128000)
  assert.deepEqual(saved.input, ['text', 'image'])
  assert.deepEqual(saved.reasoningEfforts, five)
  assert.equal(saved.compat.forceAdaptiveThinking, true)
  const manual = helperBindings.finishClaudeDraft(helperBindings.carryClaudeDraft(helperBindings.newClaudeModel(), { id }))
  assert.equal(manual.contextWindow, 1000000)
  assert.equal(manual.maxTokens, 128000)
  assert.deepEqual(manual.reasoningEfforts, five)
  assert.equal(manual.compat.forceAdaptiveThinking, true)
  const customized = { ...manual, contextWindow: 500000, reasoningEfforts: { high: 'max' } }
  assert.deepEqual(helperBindings.withNativeClaudeModel(customized), customized)
})

test('Haiku 5.5 discovery and saved model use official capacities, vision and adaptive five-level thinking', async () => {
  const id = 'claude-haiku-5-5'
  const models = await discoverAnthropicModels({
    baseURL: 'https://example.com', apiKey: 'test-key',
    fetchImpl: async () => jsonResponse({ data: [{ id }], has_more: false }),
  })
  assert.equal(models[0].contextWindow, 1000000)
  assert.equal(models[0].maxTokens, 128000)
  const tableStart = builtClient.indexOf('const CLAUDE_KNOWN_MODELS = ')
  const tableEnd = builtClient.indexOf('\n\t\t});', tableStart)
  const clientModels = new Function(`${builtClient.slice(tableStart, tableEnd + 7)}; return CLAUDE_KNOWN_MODELS;`)()
  assert.deepEqual(clientModels[id], CLAUDE_KNOWN_MODELS[id])
  const five = { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' }
  const reasoningEffortsForPreset = clientFunction('reasoningEffortsForPreset', { CLAUDE_FIVE_EFFORTS: five })
  const withDefaultClaudeReasoning = clientFunction('withDefaultClaudeReasoning', { reasoningEffortsForPreset })
  const withKnownClaudeInput = clientFunction('withKnownClaudeInput', { CLAUDE_KNOWN_MODELS: clientModels })
  const fetched = clientFunction('withFetchedClaudeMetadata', { CLAUDE_KNOWN_MODELS: clientModels, withKnownClaudeInput, withDefaultClaudeReasoning, reasoningEffortsForPreset })(models[0])
  const saved = clientFunction('withNativeClaudeModel', { withKnownClaudeInput, withDefaultClaudeReasoning })(fetched)
  assert.equal(saved.contextWindow, 1000000)
  assert.equal(saved.maxTokens, 128000)
  assert.deepEqual(saved.input, ['text', 'image'])
  assert.deepEqual(saved.reasoningEfforts, five)
  assert.equal(saved.compat.forceAdaptiveThinking, true)
})

test('rc.2 keeps account-first ordering and does not require API-key credentials for account models', () => {
  const join = clientFunction('joinProviderDirectory')
  const ids = ['claude-a', 'deepseek-official', 'other', 'deepseek-account', 'claude-b']
  const rows = join([], ids.map(provider => ({ provider, displayName: provider, settingsNs: 'example', settingsPath: [] })))
  assert.deepEqual(rows.map(row => row.provider), ['deepseek-account', 'deepseek-official', 'claude-a', 'other', 'claude-b'])
  const usable = clientFunction('providerUsable')
  const account = { entry: { provider: 'deepseek-account', active: true }, accountAvailable: true }
  assert.equal(usable(account), true)
  assert.equal(usable({ ...account, accountAvailable: false }), false)
  assert.equal(usable({ entry: { provider: 'claude-a', active: true }, apiKeyEnv: 'TEST', credential: { configured: false } }), false)
})

test('overlapping model refreshes settle together only after the latest snapshot is ready', async () => {
  const start = builtClient.indexOf('var ModelsSettingsStore = class {')
  const end = builtClient.indexOf('\n\t\t};', start)
  assert.ok(start >= 0 && end > start)
  const createSnapshotStore = state => ({ update: fn => fn(state), getSnapshot: () => state })
  const Store = new Function('_deepseek_ai_dsh_client_store', 'joinProviderDirectory', 'AUXILIARY_NS',
    `${builtClient.slice(start, end + 5)}; return ModelsSettingsStore;`)(
    { createSnapshotStore }, () => [], 'auxiliary-model')
  const requests = []
  const controller = new Store({ remote: { llm: {
    listProviders: () => { const read = Promise.withResolvers(); requests.push(read); return read.promise },
    listConfigurableProviders: async () => ({ ok: true, value: [] }),
  } } }, {}, { ensure: async () => {}, getSnapshot: () => ({ view: { writable: true, namespaces: [] } }) })
  let settled = 0
  const old = controller.load().then(() => settled++)
  const latest = controller.load().then(() => settled++)
  requests[0].resolve({ ok: true, value: [] })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(settled, 0)
  assert.equal(controller.store.getSnapshot().status, 'loading')
  requests[1].resolve({ ok: true, value: [] })
  await Promise.all([old, latest])
  assert.equal(settled, 2)
  assert.equal(controller.store.getSnapshot().status, 'ready')
})

test('alpha.3 shared provider editor preserves Claude controls and credential metadata', () => {
  const render = clientFunction('renderProviderEditor', {
    ProviderEditor: 'editor', react_jsx_runtime: { jsx: (type, props) => ({ type, props }) },
  })
  const credential = { configured: true, source: 'file', writable: true }
  const nativeAuth = { env: ['TEST_API_KEY'], oauth: false }
  const target = { provider: 'myclaude', displayName: 'Claude', settingsPath: ['providers', 'myclaude'], nativeAuth }
  for (const thinkingPresets of [true, false]) {
    const result = render({ target, row: { credential, credentialChecks: { TEST_API_KEY: credential } }, thinkingPresets })
    assert.equal(result.props.thinkingPresets, thinkingPresets)
    assert.equal(result.props.nativeAuth, nativeAuth)
    assert.equal(result.props.credential, credential)
    assert.equal(result.props.credentialChecks.TEST_API_KEY, credential)
  }
})

test('onboarding retains the official configuration source and its false value', async () => {
  const { Config } = await import('../src/index.js')
  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  const expression = patch.split('credentialOnboarding: !!js |\n')[1].split('\n- id:')[0]
  const read = new Function('loader', 'return ' + expression)
  const loader = value => ({ entries: () => [{ options: { id: 'ui-settings-models', config: { credentialOnboarding: value } }, evaluate: () => false }] })
  assert.equal(read(loader(false)), false)
  assert.equal(read(loader(true)), true)
  assert.equal(read(loader(undefined)), true)
  assert.equal(read(loader({ __jsExpr: 'false' })), false)
  assert.equal(Config({ credentialOnboarding: false }).credentialOnboarding.get(), false)
  assert.match(builtClient, /config\.credentialOnboarding\.subscribe/)
  assert.match(builtClient, /stylesheets:/)
  assert.match(builtClient, /window\.__ModuleLoader__\.load/)
})

test('an absent stored credential does not fall back to an environment key', async () => {
  const { ctx, llm } = fakeContext({ typed: true })
  ctx.get = name => ({
    settings: { describe: () => [{ ns: 'llm-pi-ai', value: { providers: { test: { apiKeyEnv: 'TEST_CLAUDE_KEY' } } } }] },
    credentials: { resolve: async () => undefined },
    launchEnvironment: { get: () => ({ value: 'must-not-be-used' }) },
  })[name]
  apply(ctx)
  await assert.rejects(llm.discoverModels('llm-pi-ai', {
    api: CLAUDE_DISCOVERY_API, provider: 'test', baseURL: 'http://127.0.0.1:1',
  }), /未找到已保存的凭据/)
})

test('Claude discovery reads the effective provider directory address', async () => {
  for (const [settingsNs, settingsPath, value] of [
    ['llm-pi-ai', ['providers', 'test'], { providers: { test: { apiKeyEnv: 'LEGACY_KEY' } } }],
    ['independent', [], { apiKeyEnv: 'INDEPENDENT_KEY' }],
    ['independent', ['profile'], { profile: { apiKeyEnv: 'NESTED_KEY' } }],
  ]) {
    const { ctx, llm } = fakeContext({ typed: true })
    llm.listConfigurableProviders = () => [{ provider: 'test', settingsNs, settingsPath }]
    const expected = settingsPath.reduce((v, k) => v[k], value).apiKeyEnv
    ctx.get = name => ({
      settings: { describe: () => [
        { ns: settingsNs, value },
        { ns: 'llm-pi-ai', value: { providers: { test: { apiKeyEnv: 'WRONG_SHADOWED_KEY' } } } },
      ] },
      credentials: { resolve: async ref => { assert.equal(ref, expected); throw new Error('correct credential source') } },
    })[name]
    apply(ctx)
    await assert.rejects(llm.discoverModels('llm-pi-ai', {
      api: CLAUDE_DISCOVERY_API, provider: 'test', baseURL: 'http://127.0.0.1:1',
    }), /correct credential source/)
  }
})

for (const id of ['claude-opus-5-6', 'claude-sonnet-5-6']) {
  test(`${id} uses the same defaults on discovery and manual entry`, async () => {
    const [model] = await discoverAnthropicModels({
      baseURL: 'https://example.com', apiKey: 'test-key',
      fetchImpl: async () => jsonResponse({ data: [{ id }], has_more: false }),
    })
    const { withFetchedClaudeMetadata, newClaudeModel, carryClaudeDraft, withNativeClaudeModel } = helperBindings
    const typed = carryClaudeDraft(newClaudeModel(), { id })
    for (const entry of [withFetchedClaudeMetadata(model), typed]) {
      const saved = withNativeClaudeModel(entry, false)
      assert.equal(saved.contextWindow, 1000000)
      assert.equal(saved.maxTokens, 128000)
      assert.deepEqual(saved.input, ['text', 'image'])
      assert.deepEqual(saved.reasoningEfforts, { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' })
      assert.equal(saved.compat.forceAdaptiveThinking, true)
      assert.deepEqual(withNativeClaudeModel(saved), saved)
    }
    const custom = { id, maxTokens: 4096, input: ['text'], reasoningEfforts: { high: 'custom' } }
    assert.deepEqual(withNativeClaudeModel(custom), { ...custom, compat: { forceAdaptiveThinking: true } })
  })
}
