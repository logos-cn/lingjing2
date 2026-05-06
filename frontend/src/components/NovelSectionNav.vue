<template>
  <nav class="subnav">
    <RouterLink :to="`/novels/${novelId}/write`" class="subnav__item">写作台</RouterLink>
    <RouterLink :to="`/novels/${novelId}/worldbook`" class="subnav__item">世界书</RouterLink>
    <RouterLink :to="`/novels/${novelId}/characters`" class="subnav__item">角色卡</RouterLink>
    <RouterLink :to="`/novels/${novelId}/events`" class="subnav__item">事件库</RouterLink>
    <RouterLink :to="`/novels/${novelId}/review`" class="subnav__item">抽取审核</RouterLink>
    <RouterLink :to="`/novels/${novelId}/settings`" class="subnav__item">项目设置</RouterLink>
    <RouterLink :to="`/novels/${novelId}/ai-config`" class="subnav__item">AI 设定</RouterLink>
  </nav>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

defineProps<{
  novelId: string
}>()
</script>
