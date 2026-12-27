import { API_ORIGIN, ApiError, request } from './client'

export type ModelEffortInfo = {
  /** 开启思考时模型支持的档位，顺序与接口建议的展示顺序一致 */
  supportedLevels: string[]
  defaultLevel?: string
}

export type AvailableModel = {
  id: string
  name?: string
  contextWindow?: number
  maxOutputTokens?: number
  inputModalities?: string[]
  outputModalities?: string[]
  effort?: ModelEffortInfo
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const optionalString = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

const optionalPositiveInteger = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined

const optionalStrings = (value: unknown) =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')
    ? (value as string[])
    : undefined

/** 解析 GET /models 的响应；模型名称、上下文窗口与推理强度档位都以接口返回为准。 */
export const parseModelList = (body: unknown): AvailableModel[] => {
  if (!isRecord(body) || !Array.isArray(body.data)) {
    throw new ApiError('protocol', 'Invalid model list response')
  }
  const models: AvailableModel[] = []
  for (const item of body.data) {
    if (!isRecord(item)) {
      continue
    }
    const id = optionalString(item.id)
    if (!id) {
      continue
    }
    const effortRaw = isRecord(item.effort) ? item.effort : undefined
    const supportedLevels = optionalStrings(effortRaw?.supported_levels) ?? []
    const defaultLevel = optionalString(effortRaw?.default_level)
    const effort =
      effortRaw && supportedLevels.length > 0
        ? {
            supportedLevels,
            ...(defaultLevel && supportedLevels.includes(defaultLevel) ? { defaultLevel } : {}),
          }
        : undefined
    const name = optionalString(item.name)
    const contextWindow = optionalPositiveInteger(item.context_window)
    const maxOutputTokens = optionalPositiveInteger(item.max_output_tokens)
    const inputModalities = optionalStrings(item.input_modalities)
    const outputModalities = optionalStrings(item.output_modalities)
    models.push({
      id,
      ...(name ? { name } : {}),
      ...(contextWindow ? { contextWindow } : {}),
      ...(maxOutputTokens ? { maxOutputTokens } : {}),
      ...(inputModalities ? { inputModalities } : {}),
      ...(outputModalities ? { outputModalities } : {}),
      ...(effort ? { effort } : {}),
    })
  }
  return models
}

/** GET /models：获取当前 API Key 可用的模型、展示名和推理强度档位。 */
export const getAvailableModels = async (
  apiKey: string,
  signal?: AbortSignal
): Promise<AvailableModel[]> => {
  const response = await request(`${API_ORIGIN}/models`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal,
  })
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new ApiError('protocol', 'Invalid model list response')
  }
  return parseModelList(body)
}
