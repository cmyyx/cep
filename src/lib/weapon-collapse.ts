import type { Weapon } from '@/types/matrix'
import type { WeaponCollapseOverride, WeaponCollapseOverrides } from '@/types/essence-settings'
import { isValidWeaponId } from '@/lib/persist-sanitizer'
import { resolveWeaponIdKeys } from '@/lib/resolve-weapon-id'
import { isHiddenByAcquisitionCategory } from '@/lib/weapon-acquisition'

/** Upper bound for one account's override map. The backend also enforces a
 *  cross-account quota; this only keeps a corrupted local payload bounded. */
export const MAX_WEAPON_COLLAPSE_OVERRIDES = 500

/** Shared stable empty map so selectors do not trigger needless re-renders. */
export const EMPTY_WEAPON_COLLAPSE_OVERRIDES: WeaponCollapseOverrides = {}

/** The subset of weapon-list settings that decides the default folded state. */
export interface WeaponCollapseSettingsSnapshot {
  hideFourStar: boolean
  hideThreeStar: boolean
  hideUnowned: boolean
  hideEssenceOwned: boolean
  onlyBothOwned: boolean
  hiddenAcquisitionCategories: readonly string[]
  weaponOwnership: Readonly<Record<string, boolean>>
  essenceStatus: Readonly<Record<string, boolean>>
}

function isCollapseOverride(value: unknown): value is WeaponCollapseOverride {
  return value === 'collapse' || value === 'expand'
}

/**
 * Validate an untrusted override map (localStorage, cloud payload, backup).
 *
 * Rules mirror the other weapon-id maps: preview ids resolve to current game
 * ids, unknown ids are dropped, and custom ids must still exist when the caller
 * passes the active custom-weapon set. Values other than the two literals are
 * discarded. The result is deterministic (sorted keys, hard cap).
 */
export function sanitizeWeaponCollapseOverrides(
  value: unknown,
  activeCustomIds?: ReadonlySet<string>,
): WeaponCollapseOverrides {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {}

  const resolved = resolveWeaponIdKeys(value as Record<string, unknown>)
  const out: WeaponCollapseOverrides = {}
  const entries = Object.entries(resolved).sort(([a], [b]) => a.localeCompare(b))

  for (const [weaponId, rawValue] of entries) {
    if (!isCollapseOverride(rawValue)) continue
    if (!isValidWeaponId(weaponId)) continue
    if (weaponId.startsWith('custom-') && activeCustomIds && !activeCustomIds.has(weaponId)) continue
    out[weaponId] = rawValue
    if (Object.keys(out).length >= MAX_WEAPON_COLLAPSE_OVERRIDES) break
  }

  return out
}

/**
 * Default folded state from the weapon-list settings, before per-weapon
 * overrides. Extracted from WeaponGrid so the card's toggle can explain and
 * compare against the same default the grid uses.
 */
export function isWeaponCollapsedBySettings(
  weapon: Weapon,
  settings: WeaponCollapseSettingsSnapshot,
): boolean {
  if (isHiddenByAcquisitionCategory(weapon.acquisitionSources, settings.hiddenAcquisitionCategories)) {
    return true
  }
  if ((settings.hideFourStar && weapon.rarity === 4) || (settings.hideThreeStar && weapon.rarity === 3)) {
    return true
  }
  if (settings.hideUnowned && settings.weaponOwnership[weapon.id] !== true) {
    return true
  }
  if (settings.hideEssenceOwned) {
    const essenceOwned = settings.essenceStatus[weapon.id] === true
    const weaponOwned = settings.weaponOwnership[weapon.id] === true
    return settings.onlyBothOwned ? essenceOwned && weaponOwned : essenceOwned
  }
  return false
}

/** Apply the explicit override, falling back to the settings-derived default. */
export function resolveWeaponCollapsed(
  override: WeaponCollapseOverride | undefined,
  defaultCollapsed: boolean,
): boolean {
  if (override === 'collapse') return true
  if (override === 'expand') return false
  return defaultCollapsed
}

/**
 * Map a switch's next folded value to an override, or null when it matches the
 * default. Clearing instead of writing an identical override keeps the map (and
 * the account sync payload) small.
 */
export function nextWeaponCollapseOverride(
  nextCollapsed: boolean,
  defaultCollapsed: boolean,
): WeaponCollapseOverride | null {
  if (nextCollapsed === defaultCollapsed) return null
  return nextCollapsed ? 'collapse' : 'expand'
}
