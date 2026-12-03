'use client'

import { memo, useMemo, useCallback, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { Input } from '@/components/ui/input'
import { FilterGroup } from '@/components/shared/filter-group'
import { FilterPanel } from '@/components/shared/filter-panel'
import { WeaponCard } from './weapon-card'
import { SelectedWeaponsStrip } from './selected-weapons-strip'
import { weapons as staticWeapons } from '@/data/weapons'
import { useMatrixStore } from '@/stores/useMatrixStore'
import { useEssenceSettingsStore } from '@/stores/useEssenceSettingsStore'
import { useBannerStore } from '@/stores/useBannerStore'
import { OwnershipBadge, EditableNote } from './ownership-badge'
import { ALL_PRIMARY_STATS, ALL_ELEMENTAL_DAMAGE, ALL_SPECIAL_ABILITIES } from '@/lib/essence-utils'
import { acquisitionCategoryIds, acquisitionCategoryLabelText } from '@/lib/weapon-acquisition'
import { useWikiTranslations } from '@/hooks/use-wiki-translations'
import { getValidWeaponFilterOptions, matchesWeaponFilters, WEAPON_FILTER_KEYS, type WeaponFilterKey, type WeaponFilterSets } from '@/lib/weapon-filters'
import {
  EMPTY_WEAPON_COLLAPSE_OVERRIDES,
  isWeaponCollapsedBySettings,
  resolveWeaponCollapsed,
} from '@/lib/weapon-collapse'


const ATTR_KEYS: WeaponFilterKey[] = WEAPON_FILTER_KEYS

import type { Weapon } from '@/types/matrix'

/** 返回武器筛选的完整候选值：weaponType 根据传入的 weapons 动态生成；
 *  ALL_PRIMARY_STATS、ALL_ELEMENTAL_DAMAGE、ALL_SPECIAL_ABILITIES
 *  分别在导入时从 dungeon s1Pool/s2Pool/s3Pool 静态计算。 */
function buildAttrValues(weapons: readonly Weapon[]): Record<WeaponFilterKey, string[]> {
  return {
    weaponType: [...new Set(weapons.map((weapon) => weapon.type))].sort(),
    primaryStat: ALL_PRIMARY_STATS,
    elementalDamage: ALL_ELEMENTAL_DAMAGE,
    specialAbility: ALL_SPECIAL_ABILITIES,
    acquisitionCategory: acquisitionCategoryIds(weapons.flatMap((weapon) => weapon.acquisitionSources ?? [])),
  }
}
const ATTR_LABEL_KEYS: Record<WeaponFilterKey, string> = {
  weaponType: 'essence.weaponType',
  primaryStat: 'essence.attrPrimary',
  elementalDamage: 'essence.attrElemental',
  specialAbility: 'essence.attrSpecial',
  acquisitionCategory: 'wiki.filter.acquisitionCategory',
}

/** Weapon type ids in the source data are zh-CN literals; map them to i18n keys. */
export const WEAPON_TYPE_LABEL_KEYS: Record<string, string> = {
  '单手剑': 'essence.weaponTypes.sword',
  '施术单元': 'essence.weaponTypes.artsUnit',
  '双手剑': 'essence.weaponTypes.greatsword',
  '长柄武器': 'essence.weaponTypes.polearm',
  '手铳': 'essence.weaponTypes.handcannon',
}

/** Localized weapon type label; unknown (future) types fall back to the raw value. */
export function weaponTypeLabel(type: string, t: (key: string) => string): string {
  return type in WEAPON_TYPE_LABEL_KEYS ? t(WEAPON_TYPE_LABEL_KEYS[type]) : type
}

/**
 * Search haystack for one weapon: raw zh-CN data (name/type) plus the localized
 * strings actually shown on the card, so non-zh-CN users can search what they see.
 */
export function weaponSearchHaystack(
  weapon: Pick<Weapon, 'name' | 'type'>,
  localizedName: string,
  localizedType: string,
): string[] {
  return [weapon.name, weapon.type, localizedName, localizedType].filter(Boolean)
}

export function matchesWeaponQuery(haystack: readonly string[], query: string): boolean {
  const term = query.trim().toLowerCase()
  if (!term) return true
  return haystack.some((value) => value.toLowerCase().includes(term))
}


function attrFiltersToSets(record: Record<string, string[]>): WeaponFilterSets {
  return {
    weaponType: new Set(record.weaponType ?? []),
    primaryStat: new Set(record.primaryStat ?? []),
    elementalDamage: new Set(record.elementalDamage ?? []),
    specialAbility: new Set(record.specialAbility ?? []),
    acquisitionCategory: new Set(record.acquisitionCategory ?? []),
  }
}

// ─── Selected Weapons Strip ────────────────────────────────────────────────
// Moved to ./selected-weapons-strip.tsx

interface WeaponGridProps {
  onViewAll?: () => void
}

export const WeaponGrid = memo(function WeaponGrid({ onViewAll }: WeaponGridProps) {
  const t = useTranslations()
  const { text: wikiText } = useWikiTranslations()
  const filterCollapsed = useEssenceSettingsStore((s) => s.weaponFilterCollapsed)
  const toggleFilterCollapsed = useEssenceSettingsStore((s) => s.toggleWeaponFilterCollapsed)
  const selectedWeaponIds = useMatrixStore((s) => s.selectedWeaponIds)
  const toggleWeapon = useMatrixStore((s) => s.toggleWeapon)
  // Shared filter state (lifted to store so desktop/mobile instances stay in sync)
  const query = useMatrixStore((s) => s.weaponSearchQuery)
  const setQuery = useMatrixStore((s) => s.setWeaponSearchQuery)
  const storeAttrFilters = useMatrixStore((s) => s.weaponAttrFilters)
  const setStoreAttrFilters = useMatrixStore((s) => s.setWeaponAttrFilters)
  const setVisibleWeaponIds = useMatrixStore((s) => s.setVisibleWeaponIds)

  const filters = useMemo(() => attrFiltersToSets(storeAttrFilters), [storeAttrFilters])

  // Banner UP character names (reactive via store, refreshed every 60s)
  const upCharacterNames = useBannerStore((s) => s.upCharacterNames)
  const upCharSet = useMemo(() => new Set(upCharacterNames), [upCharacterNames])

  // Settings
  const hideFourStar = useEssenceSettingsStore((s) => s.hideFourStarWeaponsList)
  const hideThreeStar = useEssenceSettingsStore((s) => s.hideThreeStarWeaponsList)
  const hiddenAcquisitionCategories = useEssenceSettingsStore((s) => s.hiddenAcquisitionCategoriesList)
  const hideUnowned = useEssenceSettingsStore((s) => s.hideUnownedWeaponsList)
  const hideEssenceOwned = useEssenceSettingsStore((s) => s.hideEssenceOwnedWeaponsList)
  const onlyBothOwned = useEssenceSettingsStore((s) => s.onlyHideWhenBothOwnedList)
  const hiddenCollapsed = useEssenceSettingsStore((s) => s.hiddenWeaponsCollapsed)
  const toggleHiddenCollapsed = useEssenceSettingsStore((s) => s.toggleHiddenWeaponsCollapsed)
  const enableOwnershipEdit = useEssenceSettingsStore((s) => s.enableOwnershipEditList)
  const enableNotes = useEssenceSettingsStore((s) => s.enableNotesList)
  const weaponOwnership = useEssenceSettingsStore((s) => s.weaponOwnership)
  const essenceStatus = useEssenceSettingsStore((s) => s.essenceStatus)
  const weaponNotes = useEssenceSettingsStore((s) => s.weaponNotes)
  const customWeapons = useEssenceSettingsStore((s) => s.customWeapons)
  // Fold overrides are per game account; read the active one from accounts[]
  // instead of duplicating it into another flat store mirror.
  const collapseOverrides = useEssenceSettingsStore((s) => {
    const active = s.accounts.find((account) => account.id === s.activeAccountId) ?? s.accounts[0]
    return active?.weaponCollapseOverrides ?? EMPTY_WEAPON_COLLAPSE_OVERRIDES
  })
  const setWeaponOwnership = useEssenceSettingsStore((s) => s.setWeaponOwnership)
  const setEssenceStatus = useEssenceSettingsStore((s) => s.setEssenceStatus)
  const setWeaponNote = useEssenceSettingsStore((s) => s.setWeaponNote)

  /** Check whether any of a weapon's characters is currently on banner. */
  const isWeaponUp = useCallback(
    (weapon: Weapon) => weapon.chars.length > 0 && weapon.chars.some((c) => upCharSet.has(c)),
    [upCharSet],
  )

  // Combined weapon list: custom → preview → banner UP → rest
  const allWeapons = useMemo(() => {
    const previewWeapons: Weapon[] = []
    const bannerWeapons: Weapon[] = []
    const otherWeapons: Weapon[] = []

    for (const w of staticWeapons) {
      if (isWeaponUp(w)) {
        bannerWeapons.push(w)
      } else if (w.source === 'preview') {
        previewWeapons.push(w)
      } else {
        otherWeapons.push(w)
      }
    }

    const sortWeapons = (weapons: Weapon[]) => {
      return weapons.sort((a, b) => {
        if (a.rarity !== b.rarity) {
          return b.rarity - a.rarity
        }
        return a.name.localeCompare(b.name, 'zh-CN')
      })
    }

    sortWeapons(previewWeapons)
    sortWeapons(bannerWeapons)
    sortWeapons(otherWeapons)

    return [...customWeapons, ...previewWeapons, ...bannerWeapons, ...otherWeapons]
  }, [customWeapons, isWeaponUp])

  // Dynamic attr values based on full weapon list
  const attrValues = useMemo(() => buildAttrValues(allWeapons), [allWeapons])

  // O(1) membership test instead of O(n) Array.includes
  const selectedSet = useMemo(
    () => new Set(selectedWeaponIds),
    [selectedWeaponIds],
  )

  const attrValueLabel = useCallback((key: WeaponFilterKey, value: string): string => {
    if (key === 'weaponType') return weaponTypeLabel(value, t)
    if (key === 'acquisitionCategory') return acquisitionCategoryLabelText(value, wikiText, t)
    return t(`weaponStats.${value}`)
  }, [t, wikiText])

  const toggleFilter = useCallback((key: WeaponFilterKey, value: string) => {
    const prev = useMatrixStore.getState().weaponAttrFilters
    const current = new Set(prev[key] ?? [])
    if (current.has(value)) current.delete(value)
    else current.add(value)
    setStoreAttrFilters({ ...prev, [key]: Array.from(current) })
  }, [setStoreAttrFilters])

  // 已选属性总数: 驱动 FilterPanel 的 activeCount 与「清除已选」按钮
  const activeFilterCount = useMemo(() => {
    let count = 0
    for (const key of WEAPON_FILTER_KEYS) count += (storeAttrFilters[key] ?? []).length
    return count
  }, [storeAttrFilters])

  const clearAttrFilters = useCallback(() => {
    setStoreAttrFilters({ weaponType: [], primaryStat: [], elementalDamage: [], specialAbility: [], acquisitionCategory: [] })
  }, [setStoreAttrFilters])

  /** Card display name: generated catalog entry, or the raw name for custom/preview weapons. */
  const localizedWeaponName = useCallback((weapon: Weapon) => {
    const key = `weapons.${weapon.id}`
    return t.has(key) ? t(key) : weapon.name
  }, [t])

  /** Settings snapshot used to derive each weapon's default folded state. */
  const visibilitySettings = useMemo(() => ({
    hideFourStar,
    hideThreeStar,
    hideUnowned,
    hideEssenceOwned,
    onlyBothOwned,
    hiddenAcquisitionCategories,
    weaponOwnership,
    essenceStatus,
  }), [hideFourStar, hideThreeStar, hideUnowned, hideEssenceOwned, onlyBothOwned, hiddenAcquisitionCategories, weaponOwnership, essenceStatus])

  /** Settings-derived fold state, before per-weapon overrides. */
  const isDefaultCollapsed = useCallback(
    (weapon: Weapon) => isWeaponCollapsedBySettings(weapon, visibilitySettings),
    [visibilitySettings],
  )

  /** Final fold state: explicit account override wins over every hide setting. */
  const isEffectivelyCollapsed = useCallback(
    (weapon: Weapon) => resolveWeaponCollapsed(collapseOverrides[weapon.id], isDefaultCollapsed(weapon)),
    [collapseOverrides, isDefaultCollapsed],
  )

  /** Search predicate: query only. */
  const matchesQuery = useCallback((w: Weapon) => {
    if (!query) return true
    return matchesWeaponQuery(weaponSearchHaystack(w, localizedWeaponName(w), weaponTypeLabel(w.type, t)), query)
  }, [query, localizedWeaponName, t])

  // Base filter predicate: query + final fold state
  const matchesBaseFilters = useCallback((w: Weapon) => matchesQuery(w) && !isEffectivelyCollapsed(w), [matchesQuery, isEffectivelyCollapsed])

  const validOptions = useMemo(() => {
    const eligibleWeapons = allWeapons.filter(matchesBaseFilters)
    return getValidWeaponFilterOptions(eligibleWeapons, filters)
  }, [allWeapons, filters, matchesBaseFilters])

  const filteredWeapons = useMemo(
    () => allWeapons.filter((weapon) => matchesBaseFilters(weapon) && matchesWeaponFilters(weapon, filters)),
    [allWeapons, filters, matchesBaseFilters]
  )

  // Weapons folded by settings or by a per-weapon override but still matching
  // search/attr filters — rendered in a collapsed section at the bottom.
  const hiddenFilteredWeapons = useMemo(
    () => allWeapons.filter((weapon) => matchesQuery(weapon) && isEffectivelyCollapsed(weapon) && matchesWeaponFilters(weapon, filters)),
    [allWeapons, filters, matchesQuery, isEffectivelyCollapsed]
  )

  // Write visible weapon IDs to shared store so select-all button can read them
  const visibleIds = useMemo(
    () => filteredWeapons.map((w) => w.id),
    [filteredWeapons],
  )
  useEffect(() => {
    setVisibleWeaponIds(visibleIds)
  }, [visibleIds, setVisibleWeaponIds])

  // Build O(1) lookup map for selected weapon strip
  const selectedWeaponsMap = useMemo(() => {
    const map = new Map<string, Weapon>()
    for (const w of allWeapons) map.set(w.id, w)
    return map
  }, [allWeapons])

  /** Shared cell renderer for both the visible grid and the hidden-weapons section. */
  const renderWeaponCells = (list: Weapon[]) =>
    list.map((weapon) => {
      const defaultCollapsed = isDefaultCollapsed(weapon)
      const collapseOverride = collapseOverrides[weapon.id]
      return (
        <div key={weapon.id} className="flex flex-col gap-0.5">
          <WeaponCard
            weapon={weapon}
            isSelected={selectedSet.has(weapon.id)}
            isOnBanner={isWeaponUp(weapon)}
            collapseDefault={defaultCollapsed}
            collapseOverride={collapseOverride}
          />
          {enableOwnershipEdit && (
            <div className="flex items-center justify-center gap-1">
              <OwnershipBadge
                active={weaponOwnership[weapon.id] === true}
                onToggle={() =>
                  setWeaponOwnership(weapon.id, !weaponOwnership[weapon.id])
                }
                label={t('essence.weaponOwnershipLabel')}
                activeColor="emerald"
              />
              <OwnershipBadge
                active={essenceStatus[weapon.id] === true}
                onToggle={() =>
                  setEssenceStatus(weapon.id, !essenceStatus[weapon.id])
                }
                label={t('essence.essenceOwnershipLabel')}
                activeColor="sky"
              />
            </div>
          )}
          {enableNotes && (
            <EditableNote
              note={weaponNotes[weapon.id] || ''}
              onSave={(value) => setWeaponNote(weapon.id, value)}
            />
          )}
        </div>
      )
    })

  return (
    <div className="flex flex-col gap-3">
      {/* 搜索（全选/清空已移入「已选清单」面板，见 selected-weapons-strip） */}
      <div className="flex items-center gap-1.5">
        <Input placeholder={t('essence.searchWeapon')} value={query} onChange={(e) => setQuery(e.target.value)} className="text-sm flex-1 min-w-0" />
      </div>

      {/* Selected weapons strip */}
      <SelectedWeaponsStrip
        selectedIds={selectedWeaponIds}
        weaponsMap={selectedWeaponsMap}
        onToggleWeapon={toggleWeapon}
        onViewAll={onViewAll}
      />

      {/* Attribute filter — collapsible (shared FilterPanel/FilterGroup) */}
      <FilterPanel
        title={t('essence.attrFilterTitle')}
        collapsed={filterCollapsed}
        onToggle={toggleFilterCollapsed}
        activeCount={activeFilterCount}
        onClear={clearAttrFilters}
        clearLabel={t('common.clearFilters')}
      >
        {ATTR_KEYS.map((key) => (
          <FilterGroup
            key={key}
            label={t(ATTR_LABEL_KEYS[key])}
            chipColumnClass={key === 'specialAbility' ? 'grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))]' : undefined}
            chips={attrValues[key].map((value) => ({
              key: value,
              label: attrValueLabel(key, value),
              valid: validOptions[key].has(value),
              selected: filters[key].has(value),
              onToggle: () => toggleFilter(key, value),
            }))}
          />
        ))}
      </FilterPanel>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
        {renderWeaponCells(filteredWeapons)}
      </div>

      {/* Hidden weapons — collapsed by default, expandable */}
      {hiddenFilteredWeapons.length > 0 && (
        <FilterPanel
          title={t('essence.hiddenWeaponsTitle')}
          collapsed={hiddenCollapsed}
          onToggle={toggleHiddenCollapsed}
          activeCount={hiddenFilteredWeapons.length}
        >
          <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
            {renderWeaponCells(hiddenFilteredWeapons)}
          </div>
        </FilterPanel>
      )}

      {/* 仅当可见区与折叠区都为空时才算"没有匹配"——搜索词只命中被折叠的隐藏武器时，
          折叠区仍然可用，不能误报无结果。 */}
      {filteredWeapons.length === 0 && hiddenFilteredWeapons.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-8">{t('essence.noWeaponMatch')}</p>
      )}
    </div>
  )
})
