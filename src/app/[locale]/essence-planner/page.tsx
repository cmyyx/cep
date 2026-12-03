'use client'

import { useMemo, useState, useCallback, useEffect } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { usePathname } from 'next/navigation'
import { useIsMobile } from '@/hooks/use-mobile'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import { WeaponGrid } from '@/components/essence/weapon-grid'
import { WeaponCard } from '@/components/essence/weapon-card'
import { DungeonCard } from '@/components/essence/dungeon-card'
import { EssenceSettingsDialog } from '@/components/essence/essence-settings-dialog'
import { AccountSwitcher } from '@/components/essence/account-switcher'
import { MaaendImportHint } from '@/components/essence/maamend-import-hint'
import { CustomWeaponDialog } from '@/components/essence/custom-weapon-dialog'
import { useMatrixStore } from '@/stores/useMatrixStore'
import { useEssenceSettingsStore } from '@/stores/useEssenceSettingsStore'
import { useBannerStore } from '@/stores/useBannerStore'
import { setSkipNextPush } from '@/hooks/useAutoSync'
import { getRegion, getSubRegion, getRegions, getSubRegions } from '@/data/dungeons'
import { regionI18nKey } from '@/data/region-i18n'
import { dungeons } from '@/data/dungeons'
import { weapons as staticWeapons } from '@/data/weapons'
import { isHiddenByAcquisitionCategory } from '@/lib/weapon-acquisition'
import {
  EMPTY_WEAPON_COLLAPSE_OVERRIDES,
  isWeaponCollapsedBySettings,
} from '@/lib/weapon-collapse'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { formatNameList, isDungeonInRegionFilter } from '@/lib/essence-plan-filter'
import { Plus } from 'lucide-react'
import { StructuredData } from '@/components/shared/structured-data'
import { useSiteUrl } from '@/hooks/use-site-url'
type MobileView = 'weapons' | 'plans'

export default function EssencePlannerPage() {
  const t = useTranslations()
  const locale = useLocale()
  const pathname = usePathname()
  const siteUrl = useSiteUrl()
  const [customWeaponOpen, setCustomWeaponOpen] = useState(false)
  const [mobileView, setMobileView] = useState<MobileView>('weapons')
  const [viewAllOpen, setViewAllOpen] = useState(false)
  const isMobile = useIsMobile()

  // Dynamic region data from dungeon list
  const regions = useMemo(() => getRegions(dungeons), [])
  const subRegionsByRegion = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const r of regions) {
      map.set(r, getSubRegions(dungeons, r))
    }
    return map
  }, [regions])

  // Matrix store
  const selectedWeaponIds = useMatrixStore((s) => s.selectedWeaponIds)
  const plansMap = useMatrixStore((s) => s.plansMap)
  const planOrder = useMatrixStore((s) => s.planOrder)
  const plansStale = useMatrixStore((s) => s.plansStale)
  const expandedPlanKeys = useMatrixStore((s) => s.expandedPlanKeys)
  const selectAllWeapons = useMatrixStore((s) => s.selectAllWeapons)
  const clearWeapons = useMatrixStore((s) => s.clearWeapons)
  const storeSelectedRegions = useMatrixStore((s) => s.selectedRegions)
  const storeSelectedSubRegions = useMatrixStore((s) => s.selectedSubRegions)
  const setSelectedRegions = useMatrixStore((s) => s.setSelectedRegions)
  const setSelectedSubRegions = useMatrixStore((s) => s.setSelectedSubRegions)

  // Convert store arrays to Sets for filter logic
  const selectedRegions = useMemo(() => new Set(storeSelectedRegions), [storeSelectedRegions])
  const selectedSubRegions = useMemo(() => new Set(storeSelectedSubRegions), [storeSelectedSubRegions])

  // Settings store
  const regionFirst = useEssenceSettingsStore((s) => s.regionFirst)
  const regionSecond = useEssenceSettingsStore((s) => s.regionSecond)
  const customWeapons = useEssenceSettingsStore((s) => s.customWeapons)
  // Hide settings (for sorting by visible selected count)
  const hideFourStarPlans = useEssenceSettingsStore((s) => s.hideFourStarWeaponsPlans)
  const hideThreeStarPlans = useEssenceSettingsStore((s) => s.hideThreeStarWeaponsPlans)
  const hiddenAcquisitionCategories = useEssenceSettingsStore((s) => s.hiddenAcquisitionCategoriesPlans)
  const hideUnownedPlans = useEssenceSettingsStore((s) => s.hideUnownedWeaponsPlans)
  const hideEssenceOwnedPlans = useEssenceSettingsStore((s) => s.hideEssenceOwnedWeaponsPlans)
  const onlyBothOwned = useEssenceSettingsStore((s) => s.onlyHideWhenBothOwnedPlans)
  const weaponOwnership = useEssenceSettingsStore((s) => s.weaponOwnership)
  const essenceStatus = useEssenceSettingsStore((s) => s.essenceStatus)

  // Weapon-list fold settings + active-account overrides (for the selected sheet)
  const hideFourStarList = useEssenceSettingsStore((s) => s.hideFourStarWeaponsList)
  const hideThreeStarList = useEssenceSettingsStore((s) => s.hideThreeStarWeaponsList)
  const hiddenAcquisitionCategoriesList = useEssenceSettingsStore((s) => s.hiddenAcquisitionCategoriesList)
  const hideUnownedList = useEssenceSettingsStore((s) => s.hideUnownedWeaponsList)
  const hideEssenceOwnedList = useEssenceSettingsStore((s) => s.hideEssenceOwnedWeaponsList)
  const onlyBothOwnedList = useEssenceSettingsStore((s) => s.onlyHideWhenBothOwnedList)
  const collapseOverrides = useEssenceSettingsStore((s) => {
    const active = s.accounts.find((account) => account.id === s.activeAccountId) ?? s.accounts[0]
    return active?.weaponCollapseOverrides ?? EMPTY_WEAPON_COLLAPSE_OVERRIDES
  })
  const collapseVisibilitySettings = useMemo(() => ({
    hideFourStar: hideFourStarList,
    hideThreeStar: hideThreeStarList,
    hideUnowned: hideUnownedList,
    hideEssenceOwned: hideEssenceOwnedList,
    onlyBothOwned: onlyBothOwnedList,
    hiddenAcquisitionCategories: hiddenAcquisitionCategoriesList,
    weaponOwnership,
    essenceStatus,
  }), [
    hideFourStarList,
    hideThreeStarList,
    hideUnownedList,
    hideEssenceOwnedList,
    onlyBothOwnedList,
    hiddenAcquisitionCategoriesList,
    weaponOwnership,
    essenceStatus,
  ])


  const selectedCount = selectedWeaponIds.length
  const noWeaponsSelected = selectedCount === 0

  const selectedSet = useMemo(
    () => new Set(selectedWeaponIds),
    [selectedWeaponIds],
  )

  // Combined weapon map for "View All" sheet (static + custom)
  const allWeaponsMap = useMemo(() => {
    const map = new Map<string, import('@/types/matrix').Weapon>()
    for (const w of staticWeapons) map.set(w.id, w)
    for (const w of customWeapons) map.set(w.id, w)
    return map
  }, [customWeapons])

  const expandedSet = useMemo(
    () => new Set(expandedPlanKeys),
    [expandedPlanKeys],
  )

  // Helper: check whether a weapon should be visible in plan cards (respects hide settings)
  const isWeaponVisibleInPlans = useCallback(
    (weapon: import('@/types/matrix').Weapon): boolean => {
      if (isHiddenByAcquisitionCategory(weapon.acquisitionSources, hiddenAcquisitionCategories)) return false
      if ((hideFourStarPlans && weapon.rarity === 4) || (hideThreeStarPlans && weapon.rarity === 3)) return false
      if (hideUnownedPlans && weaponOwnership[weapon.id] !== true) return false
      if (hideEssenceOwnedPlans) {
        const eOwned = essenceStatus[weapon.id] === true
        const wOwned = weaponOwnership[weapon.id] === true
        if (onlyBothOwned) {
          if (eOwned && wOwned) return false
        } else {
          if (eOwned) return false
        }
      }
      return true
    },
    [hiddenAcquisitionCategories, hideFourStarPlans, hideThreeStarPlans, hideUnownedPlans, hideEssenceOwnedPlans, onlyBothOwned, weaponOwnership, essenceStatus],
  )

  // Count visible weapons in a plan (selected-only or all)
  const countPlanWeapons = useCallback(
    (plan: import('@/lib/planner/essence-solver').DungeonPlan, selectedOnly: boolean): number => {
      let count = 0
      for (const { weapon, isSelected } of plan.matchedWeapons) {
        if (selectedOnly && !isSelected) continue
        if (isWeaponVisibleInPlans(weapon)) count++
      }
      return count
    },
    [isWeaponVisibleInPlans],
  )

  // Apply region priority sorting (sorted by visible selected count)
  const sortedPlanOrder = useMemo(() => {
    const order = planOrder.filter((key) => Boolean(plansMap[key]))

    // Build region lookup: dungeon -> region
    const planRegions = new Map<string, string>()
    for (const key of order) {
      const plan = plansMap[key]
      if (plan) {
        planRegions.set(key, getRegion(plan.dungeon))
      }
    }

    order.sort((a, b) => {
      const planA = plansMap[a]
      const planB = plansMap[b]
      if (!planA || !planB) return 0

      // 1. Region priority (two-level)
      if (regionFirst) {
        const regionA = planRegions.get(a) ?? ''
        const regionB = planRegions.get(b) ?? ''
        const rankA = regionA === regionFirst ? 0 : regionA === regionSecond ? 1 : 2
        const rankB = regionB === regionFirst ? 0 : regionB === regionSecond ? 1 : 2
        if (rankA !== rankB) return rankA - rankB
      }

      // 2. Visible selected count desc → 3. Visible total count desc
      const selDiff = countPlanWeapons(planB, true) - countPlanWeapons(planA, true)
      if (selDiff !== 0) return selDiff
      return countPlanWeapons(planB, false) - countPlanWeapons(planA, false)
    })

    return order
  }, [planOrder, plansMap, regionFirst, regionSecond, countPlanWeapons])

  // Apply region filter on top of sorted order
  const filteredPlanOrder = useMemo(() => {
    if (selectedRegions.size === 0 && selectedSubRegions.size === 0) return sortedPlanOrder
    return sortedPlanOrder.filter((key) => {
      const plan = plansMap[key]
      if (!plan) return false
      return isDungeonInRegionFilter(getRegion(plan.dungeon), getSubRegion(plan.dungeon), {
        selectedRegions,
        selectedSubRegions,
        subRegionsByRegion,
      })
    })
  }, [sortedPlanOrder, plansMap, selectedRegions, selectedSubRegions, subRegionsByRegion])

  // Weapons in current selection that have NO coverage under active region filter
  const weaponsNotCovered = useMemo(() => {
    if (selectedWeaponIds.length === 0) return []
    if (selectedRegions.size === 0 && selectedSubRegions.size === 0) return []
    const covered = new Set<string>()
    for (const key of filteredPlanOrder) {
      const plan = plansMap[key]
      if (!plan) continue
      for (const { weapon, isSelected } of plan.matchedWeapons) {
        if (isSelected) covered.add(weapon.id)
      }
    }
    return selectedWeaponIds.filter((id) => !covered.has(id))
  }, [filteredPlanOrder, selectedWeaponIds, plansMap, selectedRegions, selectedSubRegions])

  // Localized names for the "not covered" warning. Custom / preview weapons have no
  // i18n entry, so they fall back to the name stored with the weapon.
  const notCoveredNames = useMemo(
    () =>
      weaponsNotCovered.map((id) => {
        const weapon = allWeaponsMap.get(id)
        if (id.startsWith('custom-') || id.startsWith('preview:')) return weapon?.name ?? id
        return t(`weapons.${id}`) || weapon?.name || id
      }),
    [weaponsNotCovered, allWeaponsMap, t],
  )

  // ── Region chip handlers ──

  const toggleRegion = useCallback((region: string) => {
    const arr = storeSelectedRegions
    const idx = arr.indexOf(region)
    let nextRegions: string[]
    if (idx >= 0) {
      nextRegions = arr.filter((r) => r !== region)
      // Clean up sub-region selections for deselected region
      const subs = subRegionsByRegion.get(region) ?? []
      const subSet = new Set(subs)
      const nextSubs = storeSelectedSubRegions.filter((s) => !subSet.has(s))
      if (nextSubs.length !== storeSelectedSubRegions.length) {
        setSelectedSubRegions(nextSubs)
      }
    } else {
      nextRegions = [...arr, region]
    }
    setSelectedRegions(nextRegions)
  }, [storeSelectedRegions, storeSelectedSubRegions, setSelectedRegions, setSelectedSubRegions, subRegionsByRegion])

  const toggleSubRegion = useCallback((region: string, sub: string) => {
    const arr = storeSelectedSubRegions
    const idx = arr.indexOf(sub)
    let next: string[]
    if (idx >= 0) {
      next = arr.filter((s) => s !== sub)
    } else {
      next = [...arr, sub]
      // If all subs of this region are now selected, revert to allActive
      const subs = subRegionsByRegion.get(region) ?? []
      if (subs.every((s) => next.includes(s))) {
        const subSet = new Set(subs)
        next = next.filter((s) => !subSet.has(s))
      }
    }
    setSelectedSubRegions(next)
  }, [storeSelectedSubRegions, setSelectedSubRegions, subRegionsByRegion])

  const toggleRegionSubsAll = useCallback((region: string) => {
    const subs = subRegionsByRegion.get(region) ?? []
    const anySelected = subs.some((s) => storeSelectedSubRegions.includes(s))
    if (!anySelected) return // already all-active, no-op
    const subSet = new Set(subs)
    setSelectedSubRegions(storeSelectedSubRegions.filter((s) => !subSet.has(s)))
  }, [storeSelectedSubRegions, setSelectedSubRegions, subRegionsByRegion])

  const clearRegionFilters = useCallback(() => {
    setSelectedRegions([])
    setSelectedSubRegions([])
  }, [setSelectedRegions, setSelectedSubRegions])

  // Fallback: compute plans on mount if weapons are selected but plans are missing
  // (covers the gap between React's first render and zustand persist async hydration)
  const computePlans = useMatrixStore((s) => s.computePlans)
  useEffect(() => {
    if (selectedWeaponIds.length > 0 && planOrder.length === 0 && !plansStale) {
      // Prevent non-user-triggered plan computation from scheduling an auto-push.
      // This happens e.g. after cloud data sync overwrites selectedWeaponIds
      // but leaves planOrder / plansStale untouched.
      setSkipNextPush(true)
      computePlans()
      Promise.resolve().then(() => setSkipNextPush(false))
    }
  }, [selectedWeaponIds.length, planOrder.length, plansStale, computePlans])

  // Periodically refresh banner UP status so WeaponGrid badges stay accurate
  // across banner transition boundaries without manual page reload.
  const refreshBannerStatus = useBannerStore((s) => s.refreshBannerStatus)
  useEffect(() => {
    refreshBannerStatus()
    const id = setInterval(refreshBannerStatus, 60_000)
    return () => clearInterval(id)
  }, [refreshBannerStatus])

  const renderPlanList = () => {
    const hasRegionFilter = selectedRegions.size > 0 || selectedSubRegions.size > 0

    return (
      <div className="flex flex-col gap-3">
        {/* Region filter bar — always visible regardless of weapon selection */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className="text-[10px] text-muted-foreground shrink-0">
            {t('essence.regionFilter')}
          </span>
          {/* All */}
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={clearRegionFilters}
            className={cn(
              'h-auto px-2 py-0.5 rounded text-[11px] border transition-colors',
              !hasRegionFilter
                ? 'bg-primary text-primary-foreground border-primary'
                : 'border-border hover:border-foreground/40',
            )}
          >
            {t('essence.regionFilterAll')}
          </Button>
          {/* Region chips */}
          {regions.map((region) => {
            const isSelected = selectedRegions.has(region)
            return (
              <Button
                key={region}
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => toggleRegion(region)}
                className={cn(
                  'h-auto px-2 py-0.5 rounded text-[11px] border transition-colors',
                  isSelected
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border hover:border-foreground/40',
                )}
              >
                {t(regionI18nKey(region))}
              </Button>
            )
          })}
        </div>

        {/* Sub-region rows — grouped by selected region */}
        {selectedRegions.size > 0 &&
          Array.from(selectedRegions).map((region) => {
            const subs = subRegionsByRegion.get(region) ?? []
            if (subs.length === 0) return null
            const allActive = subs.every((s) => !selectedSubRegions.has(s))
            return (
              <div
                key={region}
                className="flex flex-wrap items-center gap-x-2 gap-y-1.5"
              >
                <span className="text-[10px] text-muted-foreground shrink-0 w-14 text-right">
                  {t(regionI18nKey(region))}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => toggleRegionSubsAll(region)}
                  className={cn(
                    'h-auto px-2 py-0.5 rounded text-[11px] border transition-colors',
                    allActive
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border hover:border-foreground/40',
                  )}
                >
                  {t('essence.regionFilterAll')}
                </Button>
                {subs.map((sub) => {
                  const isSelected = selectedSubRegions.has(sub)
                  return (
                    <Button
                      key={sub}
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => toggleSubRegion(region, sub)}
                      className={cn(
                        'h-auto px-2 py-0.5 rounded text-[11px] border transition-colors',
                        isSelected
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'border-border hover:border-foreground/40',
                      )}
                    >
                      {t(regionI18nKey(sub))}
                    </Button>
                  )
                })}
              </div>
            )
          })}

        {/* Plan list or empty state */}
        {noWeaponsSelected ? (
          <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
            {t('essence.emptyHint')}
          </div>
        ) : sortedPlanOrder.length === 0 ? (
          <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
            {plansStale ? t('essence.computing') : t('essence.noPlanMatch')}
          </div>
        ) : (
          <>
            {/* Warning: weapons not covered by current region filter */}
            {weaponsNotCovered.length > 0 && (
          <div className="rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-600">
            {t('essence.weaponNotCoveredByRegion', {
              weapons: formatNameList(notCoveredNames, locale),
            })}
          </div>
        )}

            {/* Plan list */}
            {filteredPlanOrder.length === 0 ? (
              <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
                {t('essence.noPlanMatch')}
              </div>
            ) : (
              filteredPlanOrder.map((planKey) => {
                const plan = plansMap[planKey]
                if (!plan) return null
                return (
                  <DungeonCard
                    key={planKey}
                    plan={plan}
                    isExpanded={expandedSet.has(planKey)}
                  />
                )
              })
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <>
      <StructuredData
        type="WebApplication"
        name={`${t('app.name')} - ${t('nav.essencePlanner')}`}
        description={t('meta.essencePlannerDescription')}
        url={`${siteUrl}${pathname}`}
      />
      <div className="flex flex-col md:flex-1 md:min-h-0 md:overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center gap-3 px-4 py-2 border-b border-border">
          <SidebarTrigger />
          <h1 className="text-base font-semibold tracking-tight">
            {t('nav.essencePlanner')}
          </h1>
          <span className="text-xs text-muted-foreground">
            {t('essence.selectedCount', { count: selectedCount })}
          </span>
          <AccountSwitcher />
          <div className="flex-1" />
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setCustomWeaponOpen(true)}
            aria-label={t('essence.customWeapons')}
            className="md:w-auto md:gap-1.5 md:px-2.5"
          >
            <Plus className="size-4" />
            {/* 移动端顶栏只剩 32px 余量，文字仅在 md+ 显示 */}
            <span className="hidden md:inline">{t('essence.customWeapons')}</span>
          </Button>
          <EssenceSettingsDialog />
        <CustomWeaponDialog
          open={customWeaponOpen}
          onOpenChange={setCustomWeaponOpen}
        />
      </div>

      {/* 一次性 MaaEND 导入指引（关闭后持久隐藏，文件导入本身走全屏拖拽） */}
      <MaaendImportHint />

      {/* Desktop layout: left weapon grid + right plans */}
      <div className="hidden md:flex flex-1 overflow-hidden">
        <div className="grow min-w-96 max-w-[33.333%] border-r border-border scroll-stable overflow-y-scroll p-3 pb-16">
          <WeaponGrid onViewAll={() => setViewAllOpen(true)} />
        </div>
        <div className="flex-1 scroll-stable overflow-y-auto p-4 pb-16">
          {renderPlanList()}
        </div>
      </div>

      {/* Mobile layout: segmented control + single panel + bottom bar.
          内容由布局滚动壳滚动；分段控件 sticky 钉在滚动壳顶部（原先靠
          内部 overflow 区外的结构钉住，改外层滚动后必须用 sticky）。 */}
      <div className="flex md:hidden flex-col">
        {/* Segmented control — sticky 钉在滚动壳顶；z-40 盖过武器卡角标的 z-30 */}
        <div className="sticky top-0 z-40 mx-4 mt-3 flex shrink-0 rounded-lg bg-muted p-0.5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setMobileView('weapons')}
            className={cn(
              'flex-1 px-4 py-1.5 h-auto rounded-md text-sm font-medium transition-colors',
              mobileView === 'weapons'
                ? 'bg-background text-foreground shadow-[var(--shadow-raised)]'
                : 'text-muted-foreground',
            )}
          >
            {t('essence.weaponsTab')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setMobileView('plans')}
            className={cn(
              'flex-1 px-4 py-1.5 h-auto rounded-md text-sm font-medium transition-colors',
              mobileView === 'plans'
                ? 'bg-background text-foreground shadow-[var(--shadow-raised)]'
                : 'text-muted-foreground',
            )}
          >
            {t('essence.plansTab')}
          </Button>
        </div>

        {/* Content area — mobile 由布局滚动壳滚动，桌面双栏各自滚动 */}
        <div className="pb-24">
          {mobileView === 'weapons' ? (
            <div className="p-3">
              <WeaponGrid onViewAll={() => setViewAllOpen(true)} />
            </div>
          ) : (
            <div className="p-4">
              {renderPlanList()}
            </div>
          )}
        </div>

        {/* Bottom bar — fixed so it stays reachable while the layout shell scrolls
            the page content (sticky on a trailing flex child would only appear
            after scrolling to the end). Parent is md:hidden, desktop unaffected. */}
        <div className="fixed inset-x-0 bottom-0 safe-area-bottom-bar z-40 flex items-center justify-between bg-background px-4 py-2.5 shadow-[var(--shadow-border-inset-t)]">
          <span className="text-sm text-muted-foreground">
            {t('essence.selectedCount', { count: selectedCount })}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setViewAllOpen(true)}
            >
              {t('essence.selectedList')}
            </Button>
            {mobileView === 'weapons' ? (
              <Button
                variant="default"
                size="sm"
                onClick={() => setMobileView('plans')}
                disabled={noWeaponsSelected}
              >
                {t('essence.viewPlans')}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMobileView('weapons')}
              >
                {t('essence.manageWeapons')}
              </Button>
            )}
          </div>
        </div>
      </div>

    </div>

    {/* Selected weapons sheet (desktop: right panel, mobile: bottom sheet) */}
    <Sheet open={viewAllOpen} onOpenChange={setViewAllOpen}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={cn(
          'overflow-y-auto',
          isMobile ? 'max-h-[70vh]' : '',
        )}
      >
        <SheetHeader>
          <SheetTitle>{t('essence.selectedCount', { count: selectedCount })}</SheetTitle>
        </SheetHeader>
        {/* 全选/清空 常驻：搜索栏已移除这两个按钮，本面板是唯一入口。 */}
        <div className="flex items-center gap-2 px-4 pb-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => selectAllWeapons(useMatrixStore.getState().visibleWeaponIds)}
          >
            {t('essence.selectAll')}
          </Button>
          <Button variant="ghost" size="sm" onClick={clearWeapons} disabled={noWeaponsSelected}>
            {t('essence.clearAll')}
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-2 px-4 pb-4">
          {selectedWeaponIds.map((id) => {
            const weapon = allWeaponsMap.get(id)
            if (!weapon) return null
            return (
              <WeaponCard
                key={id}
                weapon={weapon}
                isSelected={selectedSet.has(id)}
                collapseDefault={isWeaponCollapsedBySettings(weapon, collapseVisibilitySettings)}
                collapseOverride={collapseOverrides[id]}
              />
            )
          })}
        </div>
        {noWeaponsSelected && (
          <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
            {t('essence.emptyHint')}
          </div>
        )}
      </SheetContent>
    </Sheet>
    </>
  )
}
