<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useTranslate } from '@/i18n'
import Select from '@/components/base/Select.vue'
import { isChineseBrowser, useSettingsStore } from '@/stores/settings'
import { getRegionName, provinces, regionCodes } from '@/services/location'
import SettingCell from './SettingCell.vue'
import styles from './Settings.module.css'

const t = useTranslate()
const settingsStore = useSettingsStore()
const { locale, location } = storeToRefs(settingsStore)

const province = computed(() => {
  const current = location.value
  return current?.region === 'CN'
    ? provinces.find((item) => item.code === current.province)
    : undefined
})

const chineseBrowser = isChineseBrowser()

const provinceOptions = provinces.map((item) => ({ value: item.code, label: item.name }))

const cityOptions = computed(
  () => province.value?.cities.map((item) => ({ value: item.code, label: item.name })) ?? [],
)

const regionOptions = computed(() =>
  regionCodes
    .map((code) => ({ value: code, label: getRegionName(code, locale.value) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale.value)),
)

const onProvinceChange = (value: string) => {
  if (value !== province.value?.code) {
    settingsStore.setLocation({ region: 'CN', province: value })
  }
}

const onCityChange = (value: string) => {
  if (province.value) {
    settingsStore.setLocation({ region: 'CN', province: province.value.code, city: value })
  }
}

const onRegionChange = (value: string) => {
  settingsStore.setLocation({ region: value })
}
</script>

<template>
  <SettingCell :label="t('settingsLocation')" :status="null" :class="styles.locationCell">
    <template #action>
      <div :class="styles.locationSelectors">
        <template v-if="chineseBrowser">
          <Select
            :ariaLabel="t('settingsLocationProvince')"
            :class="styles.provinceSelect"
            :value="province?.code ?? ''"
            :placeholder="t('settingsLocationProvince')"
            :options="provinceOptions"
            :on-change="onProvinceChange"
          />
          <Select
            :ariaLabel="t('settingsLocationCity')"
            :class="styles.citySelect"
            :value="province ? (location?.city ?? '') : ''"
            :disabled="!province?.cities.length"
            :placeholder="t('settingsLocationCity')"
            :options="cityOptions"
            :on-change="onCityChange"
          />
        </template>
        <Select
          v-else
          :ariaLabel="t('settingsLocationRegion')"
          :class="styles.regionSelect"
          :value="location?.region ?? ''"
          :placeholder="t('settingsLocationRegion')"
          :options="regionOptions"
          :on-change="onRegionChange"
        />
      </div>
    </template>
  </SettingCell>
</template>
