/**
 * Generic sanitizer for persisted Zustand store data.
 *
 * Every store's persisted payload is validated on load against the current dataset.
 * Unknown keys and values are silently dropped, so weapon-ID changes and schema
 * evolutions don't require manual migration scripts.
 */

import { weapons } from '@/data/weapons'
import { equips } from '@/data/equips'
import { weaponHasUnsupportedStat } from '@/lib/weapon-stats'
import { resolveWeaponId } from '@/lib/resolve-weapon-id'
import type { Weapon } from '@/types/matrix'

// ── Known ID sets ────────────────────────────────────────

const knownWeaponIds: Set<string> = new Set(weapons.map(w => w.id))
const knownWeaponById: Map<string, Weapon> = new Map(weapons.map(w => [w.id, w]))
const knownEquipIds: Set<string> = new Set(equips.map(e => e.id))

/** Read active custom weapon IDs from the essence-settings persisted store.
 *  This is used to distinguish live custom weapons from deleted ones whose
 *  IDs still start with "custom-". */
export function getActiveCustomWeaponIds(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = localStorage.getItem('essence-settings')
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    const state = parsed?.state ?? parsed
    const cw: { id: string }[] = Array.isArray(state?.customWeapons) ? state.customWeapons : []
    return new Set(cw.map(w => w.id))
  } catch {
    return new Set()
  }
}

/** Returns true if the id belongs to a known weapon or a user custom weapon.
 *  NOTE: does NOT verify whether a custom weapon is still active — use
 *  sanitizeWeaponIdArray with activeCustomIds for that. */
export function isValidWeaponId(id: string): boolean {
  return knownWeaponIds.has(id) || id.startsWith('custom-')
}

/** Whether a known weapon can participate in farming-route selection. */
export function isSelectableWeaponId(id: string): boolean {
  if (!isValidWeaponId(id)) return false
  const weapon = knownWeaponById.get(id)
  return !weapon || !weaponHasUnsupportedStat(weapon)
}

/** Returns true if the id belongs to a known equip. */
export function isValidEquipId(id: string): boolean {
  return knownEquipIds.has(id)
}

// ── Object sanitizers ────────────────────────────────────

/** Strip entries whose key is not a valid weapon ID from a Record. */
export function sanitizeWeaponIdMap<T>(obj: Record<string, T>): Record<string, T> {
  const result: Record<string, T> = {}
  for (const key of Object.keys(obj)) {
    if (isValidWeaponId(key)) result[key] = obj[key]
  }
  return result
}

/** Filter an array to only include valid weapon IDs.
 *  When activeCustomIds is provided, custom-* IDs that are NOT in the active
 *  set (i.e. deleted custom weapons) are silently dropped. */
export function sanitizeWeaponIdArray(
  ids: string[],
  activeCustomIds?: ReadonlySet<string>,
): string[] {
  return ids.filter(id => {
    if (knownWeaponById.has(id)) {
      return !weaponHasUnsupportedStat(knownWeaponById.get(id)!)
    }
    if (id.startsWith('custom-')) {
      return activeCustomIds ? activeCustomIds.has(id) : true
    }
    return false
  })
}

/**
 * Sanitize a weapon selection list arriving from an untrusted store
 * (cloud payload, backup file, or localStorage). Resolves preview IDs,
 * deduplicates, and drops unsupported/unknown/inactive-custom IDs.
 */
export function sanitizeWeaponSelection(
  value: unknown,
  activeCustomIds?: ReadonlySet<string>,
): string[] {
  if (!Array.isArray(value)) return []
  const resolved: string[] = []
  const seen = new Set<string>()
  for (const raw of value) {
    if (typeof raw !== 'string') continue
    const id = resolveWeaponId(raw)
    if (id.length === 0 || seen.has(id)) continue
    seen.add(id)
    resolved.push(id)
  }
  return sanitizeWeaponIdArray(resolved, activeCustomIds)
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isCustomWeapon(value: unknown): value is Weapon {
  if (value === null || typeof value !== 'object') return false
  const weapon = value as Record<string, unknown>
  return (
    typeof weapon.id === 'string' && weapon.id.startsWith('custom-') &&
    typeof weapon.name === 'string' && weapon.name.trim().length > 0 &&
    typeof weapon.type === 'string' && weapon.type.length > 0 &&
    (weapon.rarity === 3 || weapon.rarity === 4 || weapon.rarity === 5 || weapon.rarity === 6) &&
    nullableString(weapon.primaryStat) &&
    nullableString(weapon.elementalDamage) &&
    nullableString(weapon.specialAbility) &&
    Array.isArray(weapon.chars) && weapon.chars.every((character) => typeof character === 'string')
  )
}

/** Validate custom weapons while preserving null wildcard slots. */
export function sanitizeCustomWeapons(value: unknown): Weapon[] {
  return Array.isArray(value) ? value.filter(isCustomWeapon) : []
}

/** Validate an equip ID; return null if unknown. */
export function sanitizeEquipId(id: string | null): string | null {
  if (id === null) return null
  return isValidEquipId(id) ? id : null
}
