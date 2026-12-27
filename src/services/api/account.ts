import { API_ORIGIN, ApiError, request } from './client'

export type BalanceInfo = {
  currency: string
  total_balance: string
  granted_balance: string
  topped_up_balance: string
}

export type UserBalance = {
  is_available: boolean
  balance_infos: BalanceInfo[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isBalanceInfo = (value: unknown): value is BalanceInfo =>
  isRecord(value) &&
  typeof value.currency === 'string' &&
  typeof value.total_balance === 'string' &&
  typeof value.granted_balance === 'string' &&
  typeof value.topped_up_balance === 'string'

/** GET /user/balance：查询当前 API Key 对应账户的可用余额。 */
export const getUserBalance = async (
  apiKey: string,
  signal?: AbortSignal
): Promise<UserBalance> => {
  const response = await request(`${API_ORIGIN}/user/balance`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal,
  })
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new ApiError('protocol', 'Invalid balance response')
  }
  if (
    !isRecord(body) ||
    typeof body.is_available !== 'boolean' ||
    !Array.isArray(body.balance_infos) ||
    !body.balance_infos.every(isBalanceInfo)
  ) {
    throw new ApiError('protocol', 'Invalid balance response')
  }
  return { is_available: body.is_available, balance_infos: body.balance_infos }
}
