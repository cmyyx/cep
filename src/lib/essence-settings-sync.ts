import { sanitizeCloudAccounts } from '@/lib/essence-accounts'
import { sanitizeCustomWeapons } from '@/lib/persist-sanitizer'
import { normalizeEssenceSettingsFlags } from '@/stores/useEssenceSettingsStore'

/**
 * Apply a cloud essence-settings block to the persisted store envelope.
 *
 * Shared by the auto-sync hook and the account page's manual sync paths so a
 * new syncable field or sanitization rule cannot drift between them.
 *
 * Custom weapons are global definitions and are written before accounts: an
 * account may carry a fold override for a custom weapon that is new in this
 * same payload.
 */
export function applyCloudEssenceSettingsToLocalStorage(es: Record<string, unknown>): void {
  const current = JSON.parse(localStorage.getItem('essence-settings') || '{}')
  const state = current?.state ?? current
  const incomingCustomWeapons = Array.isArray(es.customWeapons)
    ? sanitizeCustomWeapons(es.customWeapons)
    : sanitizeCustomWeapons(state.customWeapons)
  const activeCustomIds = new Set(incomingCustomWeapons.map((weapon) => weapon.id))
  if (Array.isArray(es.customWeapons)) state.customWeapons = incomingCustomWeapons
  if (Array.isArray(es.accounts)) state.accounts = sanitizeCloudAccounts(es.accounts, activeCustomIds)
  Object.assign(state, normalizeEssenceSettingsFlags(es.flags))
  if (es.regionFirst !== undefined) state.regionFirst = es.regionFirst
  if (es.regionSecond !== undefined) state.regionSecond = es.regionSecond
  if (Array.isArray(es.hiddenAcquisitionCategoriesList)) {
    state.hiddenAcquisitionCategoriesList = es.hiddenAcquisitionCategoriesList.filter(
      (id): id is string => typeof id === 'string',
    )
  }
  if (Array.isArray(es.hiddenAcquisitionCategoriesPlans)) {
    state.hiddenAcquisitionCategoriesPlans = es.hiddenAcquisitionCategoriesPlans.filter(
      (id): id is string => typeof id === 'string',
    )
  }
  localStorage.setItem('essence-settings', JSON.stringify({ ...current, state }))
}
