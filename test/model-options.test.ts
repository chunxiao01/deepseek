import './setup.js'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, test } from 'vitest'
import { parseModelList } from '../src/services/api/models.js'
import { useSettingsStore } from '../src/stores/settings.js'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

test('从 /models 解析展示名、上下文与每个模型的推理强度档位', () => {
  const models = parseModelList({
    object: 'list',
    data: [
      {
        id: 'deepseek-flash',
        object: 'model',
        owned_by: 'deepseek',
        name: 'DeepSeek-V4.1-Flash-1214',
        context_window: 1048576,
        max_output_tokens: 393216,
        effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' },
        input_modalities: ['text', 'image'],
      },
      {
        id: 'custom-model',
        object: 'model',
        owned_by: 'deepseek',
        effort: { supported_levels: ['low'], default_level: 'unknown' },
      },
    ],
  })

  assert.equal(models[0]?.name, 'DeepSeek-V4.1-Flash-1214')
  assert.equal(models[0]?.contextWindow, 1048576)
  assert.deepEqual(models[0]?.effort, {
    supportedLevels: ['low', 'high', 'max'],
    defaultLevel: 'high',
  })
  assert.equal(models[1]?.name, undefined)
  assert.deepEqual(models[1]?.effort, { supportedLevels: ['low'] })
  assert.throws(() => parseModelList({ object: 'list' }))
})

test('模型与推理强度选择会持久化，并保留默认模型', () => {
  const settings = useSettingsStore()
  assert.equal(settings.model, 'deepseek-flash')
  assert.equal(settings.reasoningEffort, null)

  settings.setModel('deepseek-v4-pro')
  settings.setReasoningEffort('max')
  assert.equal(settings.model, 'deepseek-v4-pro')
  assert.equal(settings.reasoningEffort, 'max')
  assert.equal(localStorage.getItem('chat-demo:model'), 'deepseek-v4-pro')
  assert.equal(localStorage.getItem('chat-demo:reasoning-effort'), 'max')

  settings.setReasoningEffort(null)
  assert.equal(settings.reasoningEffort, null)
  assert.equal(localStorage.getItem('chat-demo:reasoning-effort'), null)

  settings.setModel('')
  assert.equal(settings.model, 'deepseek-flash')
})
