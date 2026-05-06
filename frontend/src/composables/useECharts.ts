/**
 * ECharts composable — lightweight init/resize/dispose lifecycle
 * for direct echarts usage in Vue 3 components.
 */
import * as echarts from 'echarts/core'
import { BarChart, LineChart, PieChart } from 'echarts/charts'
import {
  TitleComponent,
  TooltipComponent,
  GridComponent,
  LegendComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { onBeforeUnmount, type Ref, ref, watch } from 'vue'

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  TitleComponent,
  TooltipComponent,
  GridComponent,
  LegendComponent,
  CanvasRenderer,
])

export type EChartsOption = echarts.EChartsCoreOption

export function useECharts(
  containerRef: Ref<HTMLElement | null>,
  optionFactory: () => EChartsOption,
) {
  const instance = ref<echarts.ECharts | null>(null)

  function init() {
    if (!containerRef.value) return
    instance.value = echarts.init(containerRef.value, undefined, { renderer: 'canvas' })
    instance.value.setOption(optionFactory())
  }

  function resize() {
    instance.value?.resize()
  }

  function setOption(opt?: EChartsOption) {
    instance.value?.setOption(opt ?? optionFactory(), true)
  }

  watch(
    containerRef,
    (el) => {
      if (el && !instance.value) init()
    },
    { flush: 'post' },
  )

  onBeforeUnmount(() => {
    instance.value?.dispose()
    instance.value = null
  })

  // Observe resize
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => resize())
    watch(containerRef, (el, _, onCleanup) => {
      if (el) ro.observe(el)
      onCleanup(() => ro.disconnect())
    })
  }

  return { instance, init, resize, setOption }
}
