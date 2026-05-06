<template>
  <div ref="chartEl" class="echart-container" :style="{ height: height + 'px' }" />
</template>

<script setup lang="ts">
import { useECharts, type EChartsOption } from '../composables/useECharts'
import { ref, watch, onMounted } from 'vue'

const props = withDefaults(
  defineProps<{
    option: EChartsOption
    height?: number
  }>(),
  { height: 280 },
)

const chartEl = ref<HTMLElement | null>(null)
const { setOption } = useECharts(chartEl, () => props.option)

watch(
  () => props.option,
  (opt) => setOption(opt),
  { deep: true },
)

onMounted(() => {
  // trigger init via watcher
})
</script>

<style scoped>
.echart-container {
  width: 100%;
}
</style>
