/**
 * Tiny Zustand-compatible store API backed by Vue reactivity.
 * Store state remains plain data (safe for IndexedDB / structuredClone);
 * a version signal invalidates Vue computeds and render effects.
 */
import { computed, shallowRef, type ComputedRef } from 'vue'

export type StoreListener<T> = (state: T, previousState: T) => void
export type StoreSetState<T> = (
  partial: T | Partial<T> | ((state: T) => T | Partial<T>),
  replace?: boolean,
) => void

export type StoreApi<T> = {
  getState: () => T
  setState: StoreSetState<T>
  subscribe: (listener: StoreListener<T>) => () => void
}

export type UseStore<T> = {
  (): ComputedRef<T>
  <U>(selector: (state: T) => U): ComputedRef<U>
} & StoreApi<T>

export function create<T extends object>(
  initializer: (
    setState: StoreSetState<T>,
    getState: () => T,
  ) => T,
): UseStore<T> {
  const version = shallowRef(0)
  const listeners = new Set<StoreListener<T>>()
  let state: T
  let initialized = false

  const getState = (): T => state
  const setState: StoreSetState<T> = (partial, replace) => {
    const previous = state
    const nextState =
      typeof partial === 'function'
        ? (partial as (state: T) => T | Partial<T>)(previous)
        : partial
    if (Object.is(nextState, previous)) {
      return
    }
    state =
      replace || nextState === null || typeof nextState !== 'object'
        ? (nextState as T)
        : Object.assign({}, previous, nextState)
    version.value += 1
    for (const listener of Array.from(listeners)) {
      listener(state, previous)
    }
  }

  state = initializer(setState, getState)
  initialized = true
  void initialized

  const useStore = ((selector?: (state: T) => unknown) =>
    computed(() => {
      // Reading the version makes every selector recompute after setState.
      void version.value
      return selector ? selector(state) : state
    })) as UseStore<T>

  useStore.getState = getState
  useStore.setState = setState
  useStore.subscribe = (listener) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  return useStore
}
