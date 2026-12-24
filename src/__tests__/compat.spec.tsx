// @vitest-environment jsdom
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  defineVue,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from '../lib/vue-compat.js'
import { create } from '../lib/zustand-vue.js'

const useCounter = create<{ n: number }>(() => ({ n: 0 }))
const increment = () => useCounter.setState((state) => ({ n: state.n + 1 }))
const effectMounted = vi.fn<() => void>()
const effectCleaned = vi.fn<() => void>()

const Counter = defineVue<{ label: string; onChanged: (n: number) => void }>(
  ['label', 'onChanged'],
  (props, { attrs }) => {
    const [count, setCount] = useState(2)
    const inputRef = useRef<HTMLInputElement>(null)
    const rerender = useReducer((n: number) => n + 1, 0)[1]
    const storeCount = useCounter((state) => state.n)
    const doubled = useMemo(() => count.value * 2, [count])
    const doubledIncrement = useMemo(() => storeCount.value * 2, [storeCount])
    const add = useCallback(() => {
      setCount((value) => value + 1)
      props.onChanged(count.value)
    }, [])
    useEffect(() => {
      effectMounted()
      return effectCleaned
    }, [])
    return () => (
      <div {...attrs}>
        <span class="label">{props.label}</span>
        <span class="count">{count.value}</span>
        <span class="doubled">{doubled.value}</span>
        <span class="store">{doubledIncrement.value}</span>
        <span class="rerenders">{rerender}</span>
        <input ref={inputRef} />
        <button class="add" onClick={add}>add</button>
        <button class="store-add" onClick={increment}>store</button>
      </div>
    )
  },
)

describe('Vue compatibility layer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useCounter.setState({ n: 0 })
  })

  it('updates local state, computed values, props callbacks and DOM refs', async () => {
    const onChanged = vi.fn<(n: number) => void>()
    const wrapper = mount(Counter, { props: { label: 'hello', onChanged } })
    expect(wrapper.get('.label').text()).toBe('hello')
    expect(wrapper.get('.count').text()).toBe('2')
    expect(wrapper.get('.doubled').text()).toBe('4')
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('')
    await wrapper.get('.add').trigger('click')
    await nextTick()
    expect(wrapper.get('.count').text()).toBe('3')
    expect(wrapper.get('.doubled').text()).toBe('6')
    expect(onChanged).toHaveBeenCalledWith(3)
  })

  it('invalidates Vue computeds when a plain-data store changes', async () => {
    const wrapper = mount(Counter, { props: { label: 'x', onChanged: vi.fn<(n: number) => void>() } })
    const before = Number(wrapper.get('.store').text())
    await wrapper.get('.store-add').trigger('click')
    await nextTick()
    expect(Number(wrapper.get('.store').text())).toBe(before + 2)
  })

  it('runs mount effect and its cleanup on unmount', () => {
    const wrapper = mount(Counter, { props: { label: 'x', onChanged: vi.fn<(n: number) => void>() } })
    expect(effectMounted).toHaveBeenCalledTimes(1)
    expect(effectCleaned).not.toHaveBeenCalled()
    wrapper.unmount()
    expect(effectCleaned).toHaveBeenCalledTimes(1)
  })
})
