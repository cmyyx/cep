/**
 * 数据导入/导出共享工具
 *
 * 模块定义、统一计数、摘要生成 — DataExporter 与 DataImporter 共用。
 */

import type { useTranslations } from 'next-intl'

export interface IoModule {
  id: string
  key: string
  label: string
}

export function getIoModules(t: ReturnType<typeof useTranslations>): IoModule[] {
  return [
    { id: 'essence-settings', key: 'essence-settings', label: t('dataCleaner.modules.essence-settings.label') },
    { id: 'matrix-session', key: 'matrix-session', label: t('dataCleaner.modules.matrix-session.label') },
    { id: 'refinement-session', key: 'refinement-session', label: t('dataCleaner.modules.refinement-session.label') },
    // Growth planner / panel preview persist under camelCase names
    // (see useGrowthPlannerStore.ts / usePanelPreviewStore.ts).
    { id: 'growth-planner', key: 'growthPlanner', label: t('nav.growthPlanner') },
    { id: 'panel-preview', key: 'panelPreview', label: t('nav.panelPreview') },
    { id: 'cep-settings', key: 'cep-settings', label: t('dataCleaner.modules.cep-settings.label') },
    { id: 'editor-drafts', key: 'cep-editor-drafts', label: t('dataCleaner.modules.editor-drafts.label') },
    { id: 'announcement-read', key: 'cep-announcement-read-ids', label: t('dataCleaner.modules.announcement-read.label') },
  ]
}

/** 统计模块实质性条目数。返回 0 表示无有效内容。 */
export function countItems(moduleId: string, data: unknown): number {
  if (data === null || data === undefined || typeof data !== 'object') return 0

  switch (moduleId) {
    case 'essence-settings': {
      const d = data as Record<string, unknown>
      // Protocol v3: marks live inside accounts[]; the flat weaponOwnership /
      // essenceStatus / weaponNotes fields are only the ACTIVE account's mirror
      // (see useEssenceSettingsStore) and must not be counted twice.
      const accounts = Array.isArray(d.accounts) ? d.accounts : []
      let marks = 0
      let foldOverrides = 0
      if (accounts.length > 0) {
        for (const account of accounts) {
          if (account === null || typeof account !== 'object') continue
          const a = account as Record<string, unknown>
          marks += Object.keys((a.weaponOwnership as object) ?? {}).length
          marks += Object.keys((a.essenceStatus as object) ?? {}).length
          marks += Object.keys((a.weaponNotes as object) ?? {}).length
          // 按账号分隔的基质已选武器也是用户数据（旧文件没有这个字段）。
          marks += Array.isArray(a.selectedWeaponIds) ? a.selectedWeaponIds.length : 0
          if (a.weaponCollapseOverrides && typeof a.weaponCollapseOverrides === 'object' && !Array.isArray(a.weaponCollapseOverrides)) {
            foldOverrides += Object.keys(a.weaponCollapseOverrides).length
          }
        }
      } else {
        marks += Object.keys((d.weaponOwnership as object) ?? {}).length
        marks += Object.keys((d.essenceStatus as object) ?? {}).length
        marks += Object.keys((d.weaponNotes as object) ?? {}).length
        marks += Array.isArray(d.selectedWeaponIds) ? d.selectedWeaponIds.length : 0
      }
      const cw = Array.isArray(d.customWeapons) ? d.customWeapons.length : 0
      const flagKeys = ['hideEssenceOwnedWeaponsList','hideUnownedWeaponsList','hideFourStarWeaponsList','hideThreeStarWeaponsList','onlyHideWhenBothOwnedList','enableOwnershipEditList','enableNotesList','hideEssenceOwnedWeaponsPlans','hideUnownedWeaponsPlans','hideFourStarWeaponsPlans','hideThreeStarWeaponsPlans','onlyHideWhenBothOwnedPlans','enableOwnershipEditPlans','enableNotesPlans','separateSelectionPerAccount']
      let flags = 0
      for (const k of flagKeys) { if (d[k] === true) flags++ }
      const regions = (d.regionFirst || d.regionSecond) ? 1 : 0
      const hiddenCategories = (Array.isArray(d.hiddenAcquisitionCategoriesList) ? d.hiddenAcquisitionCategoriesList.length : 0) + (Array.isArray(d.hiddenAcquisitionCategoriesPlans) ? d.hiddenAcquisitionCategoriesPlans.length : 0)
      return marks + cw + flags + regions + hiddenCategories + foldOverrides
    }
    case 'matrix-session': {
      const d = data as Record<string, unknown>
      const ids = Array.isArray(d.selectedWeaponIds) ? d.selectedWeaponIds.length : 0
      const s1 = Object.keys((d.dungeonS1Selections as object) ?? {}).length
      const reg = Array.isArray(d.selectedRegions) ? d.selectedRegions.length : 0
      const sub = Array.isArray(d.selectedSubRegions) ? d.selectedSubRegions.length : 0
      return ids + s1 + reg + sub
    }
    case 'refinement-session': {
      const d = data as Record<string, unknown>
      const equip = d.selectedEquipId ? 1 : 0
      const sets = Object.keys((d.collapsedSets as object) ?? {}).length
      return equip + sets
    }
    case 'growth-planner': {
      const d = data as Record<string, unknown>
      const configs = Array.isArray(d.configs) ? d.configs.length : 0
      // removedConfigs is a restorable cache (re-adding an entity revives its config),
      // so it counts as real content worth exporting.
      const removed = Array.isArray(d.removedConfigs) ? d.removedConfigs.length : 0
      return configs + removed
    }
    case 'panel-preview': {
      const d = data as Record<string, unknown>
      const config = d.config
      if (!config || typeof config !== 'object') return 0
      return typeof (config as Record<string, unknown>).characterId === 'string' ? 1 : 0
    }
    case 'cep-settings': {
      const d = data as Record<string, unknown>
      let count = 0
      if (d.theme && d.theme !== 'auto') count++
      if (d.backgroundEnabled === false) count++
      if (d.backgroundBlur === false) count++
      if (typeof d.backgroundUrl === 'string' && d.backgroundUrl.length > 0) count++
      return count
    }
    case 'editor-drafts': {
      if (Array.isArray(data)) return data.length
      const d = data as Record<string, unknown> | null
      if (d) {
        const arr = d.drafts ?? d.items ?? d.data
        if (Array.isArray(arr)) return arr.length
        return Object.keys(d).length
      }
      return 0
    }
    case 'announcement-read': {
      const d = data as Record<string, unknown> | null
      if (d) {
        const ids = d.readIds ?? d.ids ?? d
        if (Array.isArray(ids)) return ids.length
      }
      return 0
    }
    default:
      return Object.keys(data as object).length
  }
}

/** 模块白名单 — 导入时只接受这些 ID。 */
export function getKnownModuleIds(t: ReturnType<typeof useTranslations>): Set<string> {
  return new Set(getIoModules(t).map((m) => m.id))
}

/**
 * CEP 导出文件格式版本。
 *
 * v1: essence-settings 模块同时含 accounts 与激活账号平铺镜像。
 * v2: 只保留 accounts（一个标记只存一份）；导入器仍兼容 v1 文件。
 */
export const EXPORT_FORMAT_VERSION = 2

/** 每个模块的条目数上限，超过则跳过该模块。 */
export const MAX_ITEMS_PER_MODULE: Record<string, number> = {
  'essence-settings': 10000,
  'matrix-session': 5000,
  'refinement-session': 500,
  'growth-planner': 500,
  'panel-preview': 5,
  'cep-settings': 100,
  'editor-drafts': 500,
  'announcement-read': 500,
}

/**
 * Read markers have been persisted in several shapes over time:
 * `{ readIds: [...] }` (current), `{ ids: [...] }` and a bare array (legacy exports).
 * Mirrors what `countItems('announcement-read', …)` accepts.
 */
export function extractReadIds(data: unknown): string[] {
  let source: unknown[] = []
  if (Array.isArray(data)) {
    source = data
  } else if (data !== null && typeof data === 'object') {
    const d = data as Record<string, unknown>
    if (Array.isArray(d.readIds)) source = d.readIds
    else if (Array.isArray(d.ids)) source = d.ids
  }
  return source.filter((v): v is string => typeof v === 'string')
}

/**
 * 递归消毒导入数据：移除原型污染 key、截断超深嵌套。
 * JSON.parse 本身不会产生函数/undefined，只需防 __proto__ 注入。
 */
export function sanitizeObject(obj: unknown, maxDepth: number = 20): unknown {
  if (maxDepth <= 0) return null
  if (Array.isArray(obj)) {
    return obj.map((v) => sanitizeObject(v, maxDepth - 1))
  }
  if (obj !== null && typeof obj === 'object') {
    const result: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      result[k] = sanitizeObject(v, maxDepth - 1)
    }
    return result
  }
  return obj
}

export function buildSummary(moduleId: string, data: unknown, t: ReturnType<typeof useTranslations>): string {
  const n = countItems(moduleId, data)
  return n > 0 ? t('settings.importSummaryItems', { count: n }) : t('settings.importSummaryEmpty')
}

/** 从 localStorage 读取模块数据，自动解包 Zustand persist {state:...} 格式。 */
export function readModule(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && 'state' in parsed) {
      return parsed.state
    }
    return parsed
  } catch {
    return null
  }
}

/**
 * 导出用的 essence-settings 投影。
 *
 * 持久化 / 同步状态里，顶层的 weaponOwnership / essenceStatus / weaponNotes 是
 * 激活账号的平铺镜像（component 读取用），与 accounts[active] 完全重复。导出文件
 * 只保留 accounts，去除这三份镜像 —— 一个标记只存一份。
 */
export function projectEssenceSettingsForExport(data: unknown): Record<string, unknown> | null {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return null
  const projected = { ...(data as Record<string, unknown>) }
  delete projected.weaponOwnership
  delete projected.essenceStatus
  delete projected.weaponNotes
  return projected
}
