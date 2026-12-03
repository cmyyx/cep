/**
 * 基质标记导入落库层。
 *
 * 唯一入口：所有导入写入都必须经过这里，再由 store action 同步 accounts 与
 * 平铺镜像字段 —— 直接写 localStorage 会被 store 的下一次 persist 覆盖。
 */

import { useEssenceSettingsStore, normalizeEssenceSettingsFlags, normalizeCategoryList } from '@/stores/useEssenceSettingsStore'
import { sanitizeCustomWeapons } from '@/lib/persist-sanitizer'
import type { AccountMarksPatch, EssenceRestorePreferences, SettingKey } from '@/types/essence-settings'

/** How a CEP backup applies to the local account list. */
export type EssenceRestoreMode =
  /** Replace every local profile with the file's profiles (backup restore). */
  | 'restore'
  /** Overwrite the marks of one local profile; other profiles stay as they are. */
  | 'active'

export interface CepEssenceImportOptions {
  /** Defaults to 'restore' when the file carries accounts, otherwise 'active'. */
  mode?: EssenceRestoreMode
  /** Target profile for 'active' mode (defaults to the current active account). */
  accountId?: string
  /** Source profile inside the file for 'active' mode (defaults to the file's active account). */
  sourceAccountId?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// ─── File-side account list ─────────────────────────────────

/** Prefix of the index key used for file accounts that carry no usable id. */
export const FILE_ACCOUNT_KEY_PREFIX = '#'

export interface FileAccountSummary {
  /** Account id from the file, or `#<index>` when the entry has none. */
  id: string
  name: string
  /** Data rows carried by this account entry (marks + planner selection). */
  markCount: number
}

function accountKey(account: Record<string, unknown>, index: number): string {
  const id = account.id
  return typeof id === 'string' && id.length > 0 ? id : `${FILE_ACCOUNT_KEY_PREFIX}${index}`
}

/**
 * Records of an import file's `accounts` array, paired with a stable picker key.
 *
 * Indexes come from the raw array so the picker key keeps pointing at the same
 * entry even when some array slots are not objects (see findFileAccount).
 */
function fileAccountEntries(data: unknown): { account: Record<string, unknown>; key: string }[] {
  if (!isRecord(data) || !Array.isArray(data.accounts)) return []
  const entries: { account: Record<string, unknown>; key: string }[] = []
  data.accounts.forEach((raw, index) => {
    if (!isRecord(raw)) return
    entries.push({ account: raw, key: accountKey(raw, index) })
  })
  return entries
}

function findFileAccount(data: unknown, key: string | undefined): Record<string, unknown> | undefined {
  if (!key) return undefined
  return fileAccountEntries(data).find((entry) => entry.key === key)?.account
}

/** Pickable account list of a CEP backup (empty for a flat v1 file without accounts). */
export function listFileAccounts(data: unknown): FileAccountSummary[] {
  return fileAccountEntries(data).map(({ account, key }) => {
    let markCount = 0
    for (const field of ['weaponOwnership', 'essenceStatus', 'weaponNotes'] as const) {
      if (isRecord(account[field])) markCount += Object.keys(account[field] as object).length
    }
    if (Array.isArray(account.selectedWeaponIds)) markCount += account.selectedWeaponIds.length
    if (isRecord(account.weaponCollapseOverrides)) markCount += Object.keys(account.weaponCollapseOverrides).length
    return {
      id: key,
      name: typeof account.name === 'string' ? account.name : '',
      markCount,
    }
  })
}

/**
 * Read the marks a CEP backup should apply: the selected file account, else the
 * file's active account, else the first one, else the legacy flat fields of a
 * v1 file without accounts.
 */
function readFileMarks(data: Record<string, unknown>, sourceAccountId?: string): AccountMarksPatch {
  const entries = fileAccountEntries(data)
  const raw =
    findFileAccount(data, sourceAccountId) ??
    entries.find((entry) => entry.account.id === data.activeAccountId)?.account ??
    entries[0]?.account
  if (raw) {
    // Normalize to {} so an omitted field means "empty", not "keep local": a
    // backup restore must reproduce the file, not merge into the local profile.
    // 已选武器例外：旧备份文件根本没有这个字段，省略 = 保留本机选择，
    // 否则导入一个旧备份会默默清空用户正在规划的武器。
    return {
      weaponOwnership: raw.weaponOwnership ?? {},
      essenceStatus: raw.essenceStatus ?? {},
      weaponNotes: raw.weaponNotes ?? {},
      ...(Array.isArray(raw.selectedWeaponIds) ? { selectedWeaponIds: raw.selectedWeaponIds } : {}),
      ...(isRecord(raw.weaponCollapseOverrides) ? { weaponCollapseOverrides: raw.weaponCollapseOverrides } : {}),
    }
  }
  return {
    weaponOwnership: data.weaponOwnership ?? {},
    essenceStatus: data.essenceStatus ?? {},
    weaponNotes: data.weaponNotes ?? {},
    ...(Array.isArray(data.selectedWeaponIds) ? { selectedWeaponIds: data.selectedWeaponIds } : {}),
    ...(isRecord(data.weaponCollapseOverrides) ? { weaponCollapseOverrides: data.weaponCollapseOverrides } : {}),
  }
}

// ─── Global (account-independent) preferences ───────────────

/** Everything the `essence-settings` module carries that is NOT per-account. */
type GlobalPreferences = EssenceRestorePreferences & Record<SettingKey, boolean>

/**
 * Read the file's global preferences. A missing field falls back to the app
 * default (not to the local value): a full restore reproduces the file.
 */
function readGlobalPreferences(data: Record<string, unknown>): GlobalPreferences {
  const bool = (key: string, fallback: boolean) =>
    typeof data[key] === 'boolean' ? (data[key] as boolean) : fallback
  return {
    customWeapons: sanitizeCustomWeapons(data.customWeapons),
    ...normalizeEssenceSettingsFlags(isRecord(data.flags) ? data.flags : data),
    regionFirst: typeof data.regionFirst === 'string' ? data.regionFirst : null,
    regionSecond: typeof data.regionSecond === 'string' ? data.regionSecond : null,
    hiddenAcquisitionCategoriesList: normalizeCategoryList(data.hiddenAcquisitionCategoriesList),
    hiddenAcquisitionCategoriesPlans: normalizeCategoryList(data.hiddenAcquisitionCategoriesPlans),
    weaponFilterCollapsed: bool('weaponFilterCollapsed', false),
    hiddenWeaponsCollapsed: bool('hiddenWeaponsCollapsed', true),
    // Per-device toggles: a full restore reproduces the file like every other field.
    autoSyncEnabled: bool('autoSyncEnabled', true),
    notifyOnSync: bool('notifyOnSync', false),
    notifyOnPull: bool('notifyOnPull', false),
  }
}

/**
 * Apply the `essence-settings` module of a CEP backup file.
 *
 * 'restore' reproduces the whole file (accounts + global preferences).
 * 'active' writes only the selected account's marks and leaves every global
 * preference alone, so importing one account cannot rewrite the local theme of
 * display settings / custom weapons.
 */
export function applyCepEssenceSettings(data: unknown, options: CepEssenceImportOptions = {}): void {
  if (!isRecord(data)) return

  const store = useEssenceSettingsStore.getState()
  const accounts = Array.isArray(data.accounts) ? data.accounts : []
  const mode = options.mode ?? (accounts.length > 0 ? 'restore' : 'active')

  if (mode === 'restore' && accounts.length > 0) {
    // Global custom weapons define which custom-* overrides are valid. Read the
    // file's set first and hand it to restoreAccounts instead of relying on the
    // old store value, otherwise a newly-added custom weapon's override is lost.
    const preferences = readGlobalPreferences(data)
    const activeCustomIds = new Set(preferences.customWeapons.map((weapon) => weapon.id))
    // One store write: rehydration must never observe the new custom-weapon
    // list with the old accounts (or vice versa), or it would prune marks.
    const restored = store.restoreBackup(accounts, data.activeAccountId, activeCustomIds, preferences)
    if (!restored) {
      // Malformed backup (all account entries dropped): apply the file's global
      // preferences and prune retained custom-* overrides against its custom
      // weapon set in one write.
      const current = useEssenceSettingsStore.getState()
      const pruned = store.restoreBackup(
        current.accounts,
        current.activeAccountId,
        activeCustomIds,
        preferences,
      )
      if (!pruned) useEssenceSettingsStore.setState(preferences)
    }
    return
  }

  store.replaceAccountMarks(options.accountId, readFileMarks(data, options.sourceAccountId))
}

/**
 * Apply a MaaEND 基质库存 scan to one profile.
 *
 * Weapon ownership and notes are never touched — MaaEND only reports essences,
 * not owned weapons.
 *
 * Two modes, chosen from the file's `coverage`:
 * - 'replace' (default): the file lists every 无瑕 essence, so a weapon absent
 *   from it means "no essence for it" and its mark is cleared.
 * - 'merge': the file is only part of the warehouse, so absence proves nothing —
 *   marks are only added.
 */
export type MaaEndEssenceApplyMode = 'replace' | 'merge'

export interface MaaEndEssenceApplyOptions {
  /** Target profile; defaults to the current active account. */
  accountId?: string
  /** Defaults to 'replace' (a complete inventory scan). */
  mode?: MaaEndEssenceApplyMode
}

/**
 * Write the marks.
 *
 * Returns false when the caller named a profile that no longer exists (a cloud
 * refresh can delete the account while the import dialog is open). Writing to
 * the active or first profile instead would silently modify a different account
 * and still report success, so this is a hard stop.
 */
export function applyMaaEndEssence(
  weaponIds: readonly string[],
  options: MaaEndEssenceApplyOptions = {},
): boolean {
  const { accountId, mode = 'replace' } = options
  const state = useEssenceSettingsStore.getState()
  if (accountId && !state.accounts.some((account) => account.id === accountId)) return false

  const incoming: Record<string, boolean> = {}
  for (const weaponId of weaponIds) incoming[weaponId] = true

  if (mode === 'merge') {
    // Read the target's current marks through the store (never localStorage: the
    // mounted store re-persists its own copy and would drop a direct write).
    const target =
      state.accounts.find((account) => account.id === accountId) ??
      state.accounts.find((account) => account.id === state.activeAccountId) ??
      state.accounts[0]
    const essenceStatus = { ...(target?.essenceStatus ?? {}), ...incoming }
    state.replaceAccountMarks(accountId, { essenceStatus })
    return true
  }

  state.replaceAccountMarks(accountId, { essenceStatus: incoming })
  return true
}
