'use client'

import { memo, useCallback, type KeyboardEvent } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import Image from 'next/image'
import { useMatrixStore } from '@/stores/useMatrixStore'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Check, RotateCcw } from 'lucide-react'
import { useEssenceSettingsStore } from '@/stores/useEssenceSettingsStore'
import { nextWeaponCollapseOverride, resolveWeaponCollapsed } from '@/lib/weapon-collapse'
import { showAppToast } from '@/lib/app-toast'
import { useMobileLongPressTooltip } from '@/hooks/use-mobile-long-press-tooltip'
import { withImageCacheVersion } from '@/lib/image-url'
import { getWeaponWikiPreview } from '@/lib/weapon-wiki-preview'
import { CharacterAvatar } from '@/components/shared/character-avatar'
import { PlannerWikiPreview } from '@/components/shared/planner-wiki-preview'
import { ItemFrameBackground } from '@/components/shared/item-frame-background'
import { acquisitionCategoryIds, acquisitionCategoryLabelText } from '@/lib/weapon-acquisition'
import { useWikiTranslations } from '@/hooks/use-wiki-translations'
import { weaponHasUnsupportedStat, weaponStatLabel } from '@/lib/weapon-stats'
import { PLANNER_SELECTED_BADGE_CLASS, PLANNER_SELECTED_RING_CLASS } from '@/lib/planner-selection-styles'

import type { Weapon } from '@/types/matrix'
import type { WeaponCollapseOverride } from '@/types/essence-settings'
import type { WikiLocale } from '@/types/wiki'

interface WeaponCardProps {
  weapon: Weapon
  isSelected: boolean
  isOnBanner?: boolean
  disabled?: boolean
  /** Settings-derived folded state, supplied by the left-hand weapon grid. */
  collapseDefault?: boolean
  /** Explicit per-account override, supplied by the left-hand weapon grid. */
  collapseOverride?: WeaponCollapseOverride
}

/**
 * Weapon selection card. Handles toggle internally via the store so the
 * parent does not need to pass an unstable callback — allowing React.memo
 * to skip re-renders for cards whose isSelected hasn't changed.
 */
export const WeaponCard = memo(function WeaponCard({
  weapon,
  isSelected,
  isOnBanner,
  disabled,
  collapseDefault,
  collapseOverride,
}: WeaponCardProps) {
  const t = useTranslations()
  const { text: wikiText, ready: wikiTextReady } = useWikiTranslations()
  const acquisitionCategoryLabel = (categoryId: string): string =>
    acquisitionCategoryLabelText(categoryId, wikiText, t)
  const locale = useLocale()
  const toggleWeapon = useMatrixStore((s) => s.toggleWeapon)
  const setWeaponCollapseOverride = useEssenceSettingsStore((s) => s.setWeaponCollapseOverride)
  const {
    open,
    triggerRef,
    handleOpenChange,
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
    handleContextMenu,
    swallowLongPressClick,
    isMobile,
  } = useMobileLongPressTooltip(true)

  const handleToggle = useCallback(() => {
    if (swallowLongPressClick()) return
    if (weaponHasUnsupportedStat(weapon) && !isSelected) {
      showAppToast({ tone: 'error', text: t('essence.unsupportedWeaponHint') })
      return
    }
    toggleWeapon(weapon.id)
  }, [toggleWeapon, weapon, swallowLongPressClick, isSelected, t])

  const showCollapseControl = typeof collapseDefault === 'boolean'
  const defaultCollapsed = collapseDefault === true
  const collapsed = resolveWeaponCollapsed(collapseOverride, defaultCollapsed)
  const handleCollapseChange = useCallback((nextCollapsed: boolean) => {
    const applied = setWeaponCollapseOverride(
      weapon.id,
      nextWeaponCollapseOverride(nextCollapsed, defaultCollapsed),
    )
    if (!applied) {
      showAppToast({ tone: 'error', text: t('essence.weaponFoldLimitReached') })
    }
  }, [defaultCollapsed, setWeaponCollapseOverride, t, weapon.id])
  const resetCollapse = useCallback(() => {
    setWeaponCollapseOverride(weapon.id, null)
  }, [setWeaponCollapseOverride, weapon.id])

  // Keyboard path for the tooltip controls: focus stays on the card (the
  // tooltip popup is not in the tab order), so F toggles and R resets.
  const handleCardKeyDown = useCallback((event: KeyboardEvent<HTMLButtonElement>) => {
    if (!showCollapseControl || event.metaKey || event.ctrlKey || event.altKey) return
    const key = event.key.toLowerCase()
    if (key === 'f') {
      event.preventDefault()
      handleCollapseChange(!collapsed)
    } else if (key === 'r' && collapseOverride) {
      event.preventDefault()
      resetCollapse()
    }
  }, [collapsed, collapseOverride, handleCollapseChange, resetCollapse, showCollapseControl])

  const wid = weapon.id || 'wpn_sword_0001'
  const isCustom = wid.startsWith('custom-')
  const isPreview = wid.startsWith('preview:')
  // 前瞻 (未上线) 状态由同步维护: 前瞻表里有 -> source: 'preview', 实装后自动去掉 (见 scripts/lib/migrate-foresight-weapons.ts)
  const isForesight = weapon.source === 'preview'
  const showsPlaceholderArt = isCustom || isPreview
  // 优先使用 iconId（游戏原始资源映射，如 wpn_funnel_0008/0010 交叉指向）
  const imageId = weapon.iconId ?? wid
  const imageSrc = showsPlaceholderArt ? undefined : wid.startsWith('data:')
    ? wid
    : withImageCacheVersion(`/images/weapon/${imageId}.avif`)
  const displayName = (isCustom || isPreview) ? weapon.name : (t(`weapons.${wid}`) ?? weapon.name)
  const preview = getWeaponWikiPreview(wid, locale as WikiLocale, wikiTextReady ? (_weaponId, skillId, level) => wikiText('weapon', wid, 'skill', skillId, 'level', level) : undefined)
  const acquisitionCategories = acquisitionCategoryIds(weapon.acquisitionSources)
  const acquisitionLabel = acquisitionCategories.length > 0
    ? acquisitionCategories.map((categoryId) => acquisitionCategoryLabel(categoryId)).join('、')
    : t('essenceSettings.acquisitionCategory.unknown')
  const hasUnsupportedStat = weaponHasUnsupportedStat(weapon)

  const trigger = (
    <Button
      ref={triggerRef}
      variant="ghost"
      size="card"
      type="button"
      onClick={handleToggle}
      onKeyDown={handleCardKeyDown}
      aria-keyshortcuts={showCollapseControl ? 'F R' : undefined}
      aria-description={hasUnsupportedStat ? t('essence.unsupportedWeaponHint') : undefined}
      aria-disabled={hasUnsupportedStat && !isSelected ? true : undefined}
      disabled={disabled}
      onPointerDown={isMobile ? handlePointerDown : undefined}
      onPointerMove={isMobile ? handlePointerMove : undefined}
      onPointerUp={isMobile ? handlePointerEnd : undefined}
      onPointerCancel={isMobile ? handlePointerEnd : undefined}
      onContextMenu={isMobile ? handleContextMenu : undefined}
      className={cn(
        // @container: the operator avatars scale with the card (cqw below) instead of
        // sitting at a fixed size on a fluid tile.
        'group @container relative flex items-center justify-center aspect-square w-full rounded-lg border cursor-pointer overflow-hidden transition-all',
        isMobile && 'touch-manipulation select-none [-webkit-touch-callout:none] [-webkit-user-select:none] [&_img]:pointer-events-none [&_img]:select-none',
        disabled && 'opacity-30 cursor-not-allowed pointer-events-none',
        !disabled && [
          isSelected
            ? cn('border-amber-400 shadow-2xl', PLANNER_SELECTED_RING_CLASS)
            : 'border-border hover:ring-2 hover:ring-white/40',
        ]
      )}
    >
      <ItemFrameBackground />
      {/* Weapon art */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        {showsPlaceholderArt ? (
          <span className="text-2xl font-bold text-white/50 select-none absolute inset-0 flex items-center justify-center">{weapon.name?.charAt(0) ?? '?'}</span>
        ) : (
          <Image
            src={imageSrc!}
            alt={displayName}
            fill
            className="object-cover"
            unoptimized
            loading="lazy"
          />
        )}
      </div>

      {/* Character avatars */}
      {weapon.chars.length > 0 && (
        <div className="absolute top-2 left-2 flex gap-1 z-20">
          {weapon.chars.map((char) => (
            // Scales with the card via the @container on the trigger instead of a
            // fixed size on a fluid tile. Two portraits share the tile, so they
            // stay smaller (114px cards: 41px single, 30px paired).
            <CharacterAvatar
              key={char}
              name={char}
              className={cn(
                'border border-white/35 shadow-md',
                weapon.chars.length > 1
                  ? 'size-[clamp(1.5rem,26cqw,2rem)]'
                  : 'size-[clamp(2rem,36cqw,2.75rem)]',
              )}
            />
          ))}
        </div>
      )}

      {/* Rarity band image */}
      <Image
        src={withImageCacheVersion(`/images/item-band-${weapon.rarity}.png`)}
        alt=""
        width={200}
        height={40}
        className="absolute -inset-x-px bottom-0 z-20 w-[calc(100%+2px)] max-w-none object-cover object-bottom pointer-events-none"
        unoptimized
      />

      {/* Weapon name */}
      <div className="absolute bottom-2 left-0 right-0 z-30 px-2 text-center">
        <p className="text-sm leading-tight font-semibold text-stone-100 truncate drop-shadow-md">
          {displayName}
        </p>
      </div>

      {/* Banner UP badge — aligned with preview badge */}
      {isOnBanner && (
        <div className="absolute top-2 right-0 z-30">
          <Image
            src="/up.png"
            alt="UP"
            width={132}
            height={60}
            className="h-auto w-9 drop-shadow-md"
            unoptimized
          />
        </div>
      )}

      {/* Preview badge — only when not UP */}
      {!isOnBanner && isForesight && (
        <div className="absolute top-2 right-0 z-30">
          <Image
            src="/preview.png"
            alt=""
            width={132}
            height={60}
            className="w-8 h-auto drop-shadow-md"
            unoptimized
          />
        </div>
      )}

      {/* Selected checkmark */}
      {isSelected && (
        <div className={cn('absolute top-2 right-2 size-6 rounded-full flex items-center justify-center z-30 shadow-md', PLANNER_SELECTED_BADGE_CLASS)}>
          <Check className="size-3" strokeWidth={3} />
        </div>
      )}
    </Button>
  )

  return (
    <Tooltip open={open} onOpenChange={handleOpenChange}>
      <TooltipTrigger render={trigger} />
      <TooltipContent
        side={isMobile ? 'bottom' : 'top'}
        sideOffset={8}
        collisionPadding={16}
        className={cn(
          'max-h-[min(var(--available-height),calc(100svh-2rem))] max-w-[calc(100vw-2rem)] items-start overflow-y-auto overscroll-contain bg-popover p-3 text-popover-foreground shadow-[var(--shadow-card)]',
          isMobile && 'data-closed:animate-none',
        )}
      >
        <PlannerWikiPreview
          title={displayName}
          compact={isMobile}
          rarity={weapon.rarity}
          levelOneLabel={preview.levelOneLabel}
          maxLevelLabel={preview.maxLevelLabel}
          rows={[
            { label: weaponStatLabel(weapon.primaryStat, t), ...preview.values[0] },
            { label: weaponStatLabel(weapon.elementalDamage, t), ...preview.values[1] },
            { label: weaponStatLabel(weapon.specialAbility, t), ...preview.values[2], truncate: true },
          ].filter((_, index) => [weapon.primaryStat, weapon.elementalDamage, weapon.specialAbility][index] !== null)}
          characters={weapon.chars}
          toolbar={showCollapseControl ? (
            <div className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2 py-1">
              <div className="flex min-w-0 items-center gap-1">
                <span className="truncate text-xs font-medium text-foreground">{t('essence.weaponFoldToggle')}</span>
                {collapseOverride && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={resetCollapse}
                    aria-label={t('essence.weaponFoldReset')}
                    title={t('essence.weaponFoldReset')}
                  >
                    <RotateCcw className="size-3" />
                  </Button>
                )}
              </div>
              <Switch
                size="sm"
                checked={collapsed}
                onCheckedChange={handleCollapseChange}
                aria-label={t('essence.weaponFoldToggle')}
                aria-description={`${t(collapseOverride ? 'essence.weaponFoldCustomized' : 'essence.weaponFoldFollowingSettings')} · ${t(defaultCollapsed ? 'essence.weaponFoldDefaultCollapsed' : 'essence.weaponFoldDefaultVisible')}`}
              />
            </div>
          ) : undefined}
          footer={(
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">{t('essence.acquisitionSourceLabel')}: {acquisitionLabel}</p>
              {hasUnsupportedStat && (
                <p className="text-xs text-muted-foreground">{t('essence.unsupportedWeaponHint')}</p>
              )}
            </div>
          )}
          wikiHref={!isCustom && !isPreview && !isForesight ? preview.wikiHref : undefined}
        />
      </TooltipContent>
    </Tooltip>
  )
})
