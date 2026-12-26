import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

/**
 * 拖拽上传：页面任意位置拖入文件即显示全屏遮罩，松手后交给 onDrop。
 * 使用原生 Vue Composition API，监听器只注册一次，回调保持最新引用。
 */
export const useFileDrop = (onDrop: (files: File[]) => void) => {
  const dragging = ref(false)
  let currentOnDrop = onDrop
  watch(
    () => onDrop,
    (next) => {
      currentOnDrop = next
    }
  )

  // dragenter / dragleave 会在子元素间反复触发，用计数判断是否真正离开页面
  let depth = 0
  const enter = (event: DragEvent) => {
    if (hasFiles(event)) {
      depth++
      dragging.value = true
    }
  }
  const leave = (event: DragEvent) => {
    if (hasFiles(event) && --depth <= 0) {
      depth = 0
      dragging.value = false
    }
  }
  const over = (event: DragEvent) => {
    if (hasFiles(event)) {
      event.preventDefault()
    }
  }
  const drop = (event: DragEvent) => {
    if (!hasFiles(event)) {
      return
    }
    event.preventDefault()
    depth = 0
    dragging.value = false
    currentOnDrop(Array.from(event.dataTransfer?.files ?? []))
  }

  onMounted(() => {
    document.addEventListener('dragenter', enter)
    document.addEventListener('dragleave', leave)
    document.addEventListener('dragover', over)
    document.addEventListener('drop', drop)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('dragenter', enter)
    document.removeEventListener('dragleave', leave)
    document.removeEventListener('dragover', over)
    document.removeEventListener('drop', drop)
  })

  return dragging
}
