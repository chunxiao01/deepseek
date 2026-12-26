import { createPinia, getActivePinia, type Pinia } from 'pinia'

/** 应用唯一的 Pinia 实例。纯模块/服务函数通过 resolvePinia() 显式访问它。 */
export const pinia = createPinia()

/**
 * 组件内使用当前激活的 Pinia（便于测试注入独立实例）；
 * 组件外的动作或启动逻辑使用应用实例作为回退。
 */
export const resolvePinia = (): Pinia =>
  typeof window === 'undefined' ? pinia : (getActivePinia() ?? pinia)
