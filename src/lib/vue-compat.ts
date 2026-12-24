/* eslint-disable @typescript-eslint/no-explicit-any -- compatibility boundary for React-shaped props and refs */
/**
 * Small Vue 3 composition helpers used by the React -> Vue port.
 * They keep the original component logic readable while all rendering,
 * reactivity, scheduling and lifecycle are handled by Vue.
 */
import {
  computed,
  defineComponent,
  isRef,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  watchEffect,
  type ComputedRef,
  type FunctionalComponent,
  type Ref,
  type SetupContext,
  type VNodeChild,
} from 'vue'

export type ReactNode = VNodeChild
export type DependencyList = readonly unknown[]

export function defineVue<P extends Record<string, any> = Record<string, any>>(
  propNames: readonly (keyof P & string)[] | readonly string[],
  setup: (props: P, ctx: SetupContext) => () => VNodeChild,
): FunctionalComponent<P & Record<string, any>> {
  return defineComponent({
    inheritAttrs: false,
    props: propNames as string[],
    setup(props, ctx) {
      return setup(props as unknown as P, ctx)
    },
  }) as unknown as FunctionalComponent<P & Record<string, any>>
}

export type SetState<T> = (value: T | ((previous: T) => T)) => void

/** Local reactive state. Read and write it through `.value` in TSX. */
export function useState<T>(initial: T | (() => T)): [Ref<T>, SetState<T>] {
  const state = ref(
    typeof initial === 'function' ? (initial as () => T)() : initial,
  ) as Ref<T>
  const setState: SetState<T> = (next) => {
    state.value =
      typeof next === 'function' ? (next as (previous: T) => T)(state.value) : next
  }
  return [state, setState]
}

/** A Vue ref with a React-style `.current` alias (also accepted by JSX `ref`). */
export type MutableRef<T> = Ref<T> & { current: T }

export function useRef<T>(initial: T): MutableRef<T>
export function useRef<T>(initial: T | null): MutableRef<T | null>
export function useRef<T>(initial: T | undefined): MutableRef<T | undefined>
export function useRef<T>(initial?: T | null | undefined): MutableRef<T | null | undefined>
export function useRef<T>(initial?: T | null): MutableRef<any> {
  const state = ref(initial) as Ref<any>
  Object.defineProperty(state, 'current', {
    get: () => state.value,
    set: (value: unknown) => {
      state.value = value
    },
    configurable: true,
  })
  return state as unknown as MutableRef<any>
}

/** Derived value; memoizes on the Vue reactive dependencies read by the factory. */
export function useMemo<T>(factory: () => T, _deps?: DependencyList): ComputedRef<T> {
  return computed(factory)
}

/** Vue events do not need React's identity-stability wrappers. */
export function useCallback<T extends (...args: any[]) => any>(
  callback: T,
  _deps?: DependencyList,
): T {
  return callback
}

type EffectCallback = () => void | (() => void)

function runEffect(effect: EffectCallback): () => void {
  const cleanup = effect()
  return typeof cleanup === 'function' ? cleanup : () => {}
}

/** Run after the component's DOM update, with React-style dependency filtering. */
export function useEffect(effect: EffectCallback, deps?: DependencyList): void {
  let cleanup: (() => void) | undefined
  const run = () => {
    cleanup?.()
    cleanup = runEffect(effect)
  }

  if (deps === undefined) {
    const stop = watchEffect(
      () => {
        run()
      },
      { flush: 'post' },
    )
    onBeforeUnmount(() => {
      stop()
      cleanup?.()
    })
    return
  }

  if (deps.length === 0) {
    let started = false
    onMounted(() => {
      if (!started) {
        started = true
        run()
      }
    })
    onBeforeUnmount(() => cleanup?.())
    return
  }

  const readDeps = () => deps.map((item) => (isRef(item) ? item.value : item))
  let previous: unknown[] = readDeps()
  let active = false
  const stop = watch(
    readDeps,
    (next) => {
      // The first run is scheduled from onMounted below. Vue's `immediate`
      // would run synchronously during setup, before template refs exist.
      if (!active) {
        return
      }
      const previousSnapshot = previous
      previous = next
      if (
        previousSnapshot.length === next.length &&
        previousSnapshot.every((value, index) => Object.is(value, next[index]))
      ) {
        return
      }
      run()
    },
    { flush: 'post' },
  )
  onMounted(() => {
    active = true
    previous = readDeps()
    run()
  })
  onBeforeUnmount(() => {
    stop()
    cleanup?.()
  })
}

/** Kept separate for readability at call sites; Vue flushes both before paint. */
export function useLayoutEffect(effect: EffectCallback, deps?: DependencyList): void {
  useEffect(effect, deps)
}

/** Minimal reducer compatibility for the one legacy counter component. */
export function useReducer<S, A = void>(
  reducer: (state: S, action: A) => S,
  initialState: S,
): [Ref<S>, (action?: A) => void] {
  const state = ref(initialState) as Ref<S>
  return [
    state,
    (action?: A) => {
      state.value = reducer(state.value, action as A)
    },
  ]
}

export function memo<T>(component: T): T {
  return component
}

export { useId, Teleport, Teleport as Portal } from 'vue'
