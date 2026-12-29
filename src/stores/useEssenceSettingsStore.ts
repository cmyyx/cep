import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type {
  AccountMarksPatch,
  EssenceAccount,
  EssenceRestorePreferences,
  EssenceSettingsState,
  SettingKey,
  WeaponCollapseOverride,
} from '@/types/essence-settings'
import type { Weapon } from '@/types/matrix'
import { isValidWeaponId, isSelectableWeaponId, sanitizeCustomWeapons } from '@/lib/persist-sanitizer'
import { resolveWeaponId, resolveWeaponIdKeys } from '@/lib/resolve-weapon-id'
import { createAccountId, MAX_ACCOUNTS, sanitizeCloudAccounts } from '@/lib/essence-accounts'
import { MAX_WEAPON_COLLAPSE_OVERRIDES, sanitizeWeaponCollapseOverrides } from '@/lib/weapon-collapse'

// ─── Defaults ──────────────────────────────────────────────────────────────

const FLAG_DEFAULTS: Record<SettingKey, boolean> = {
  hideEssenceOwnedWeaponsList: false,
  hideUnownedWeaponsList: false,
  hideFourStarWeaponsList: true,
  hideThreeStarWeaponsList: true,
  onlyHideWhenBothOwnedList: false,
  enableOwnershipEditList: false,
  enableNotesList: false,

  hideEssenceOwnedWeaponsPlans: false,
  hideUnownedWeaponsPlans: false,
  hideFourStarWeaponsPlans: true,
  hideThreeStarWeaponsPlans: true,
  onlyHideWhenBothOwnedPlans: false,
  enableOwnershipEditPlans: false,
  enableNotesPlans: false,

  // 多账号：按账号分隔已选武器（默认开）。
  separateSelectionPerAccount: true,
}

export function normalizeEssenceSettingsFlags(
  flags: unknown,
): Record<SettingKey, boolean> {
  const source = isDefined(flags) ? flags : {}
  const normalized = { ...FLAG_DEFAULTS }
  for (const key of Object.keys(FLAG_DEFAULTS) as SettingKey[]) {
    if (typeof source[key] === 'boolean') normalized[key] = source[key]
  }
  return normalized
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function isDefined(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object'
}


export function normalizeCategoryList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))]
}
/**
 * Decode persisted JSON with schema validation.
 * Corrupted keys fall back to defaults.
 * Returns only data properties (no actions).
 */
function mergeWithDefaults(
  persisted: Record<string, unknown>,
): Omit<EssenceSettingsState, 'toggleFlag' | 'setWeaponOwnership' | 'setEssenceStatus' | 'setWeaponNote' | 'setWeaponCollapseOverride' | 'addCustomWeapon' | 'removeCustomWeapon' | 'updateCustomWeapon' | 'addAccount' | 'renameAccount' | 'removeAccount' | 'setActiveAccount' | 'applyAccounts' | 'restoreAccounts' | 'restoreBackup' | 'replaceAccountMarks' | 'setAccountSelection' | 'setHiddenAcquisitionCategories' | 'setRegionFirst' | 'setRegionSecond' | 'toggleWeaponFilterCollapsed' | 'toggleHiddenWeaponsCollapsed' | 'setAutoSyncEnabled' | 'setNotifyOnSync' | 'setNotifyOnPull' | 'resetAllSettings'> {
  const flags = normalizeEssenceSettingsFlags(persisted)

  // Compute customWeapons first — we need the active set to filter
  // ownership / essenceStatus / weaponNotes keys (deleted custom weapons
  // still have "custom-" prefixed IDs that isValidWeaponId alone won't catch).
  const customWeapons = sanitizeCustomWeapons(persisted.customWeapons)
  const activeCustomIds = new Set(customWeapons.map(w => w.id))

  // Filter a marks record: resolve preview ids, keep valid weapon ids that
  // are either built-in or still-active custom weapons.
  const filterMarks = <T extends boolean | string>(
    raw: unknown,
    isValueValid: (v: unknown) => v is T,
  ): Record<string, T> => {
    const resolved = resolveWeaponIdKeys(isDefined(raw) ? raw : {})
    const out: Record<string, T> = {}
    for (const [k, v] of Object.entries(resolved)) {
      if (!isValueValid(v)) continue
      if (!isValidWeaponId(k)) continue
      if (activeCustomIds.has(k) || !k.startsWith('custom-')) out[k] = v
    }
    return out
  }

  // Same rules for the per-account weapon selection (an array, not a record).
  const filterIdList = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return []
    const out: string[] = []
    const seen = new Set<string>()
    for (const value of raw) {
      if (typeof value !== 'string') continue
      const id = resolveWeaponId(value)
      if (id.length === 0 || seen.has(id)) continue
      if (!isSelectableWeaponId(id)) continue
      if (id.startsWith('custom-') && !activeCustomIds.has(id)) continue
      seen.add(id)
      out.push(id)
    }
    return out.sort()
  }

  // ── Game-account profiles ────────────────────────────────
  // accounts is the source of truth; the flat marks below are the ACTIVE
  // account's mirror. Legacy persisted data (flat marks, no accounts) is
  // folded into a single default account ("账号 1").
  const sanitizeAccountMarks = (raw: Record<string, unknown>) => ({
    weaponOwnership: filterMarks(raw.weaponOwnership, (v): v is boolean => v === true),
    essenceStatus: filterMarks(raw.essenceStatus, (v): v is boolean => v === true),
    weaponNotes: filterMarks(raw.weaponNotes, (v): v is string => typeof v === 'string'),
    selectedWeaponIds: filterIdList(raw.selectedWeaponIds),
    weaponCollapseOverrides: sanitizeWeaponCollapseOverrides(
      raw.weaponCollapseOverrides,
      activeCustomIds,
    ),
  })

  const persistedAccounts = sanitizeCloudAccounts(persisted.accounts, activeCustomIds)
  const accounts: EssenceAccount[] = persistedAccounts.length > 0
    ? persistedAccounts.map((account) => ({
        ...account,
        ...sanitizeAccountMarks({
          weaponOwnership: account.weaponOwnership,
          essenceStatus: account.essenceStatus,
          weaponNotes: account.weaponNotes,
          selectedWeaponIds: account.selectedWeaponIds,
          weaponCollapseOverrides: account.weaponCollapseOverrides,
        }),
      }))
    : [{
        id: createAccountId(),
        name: DEFAULT_ACCOUNT_NAME,
        ...sanitizeAccountMarks(persisted),
      }]

  const persistedActiveId = typeof persisted.activeAccountId === 'string' ? persisted.activeAccountId : ''
  const activeAccountId = accounts.some((a) => a.id === persistedActiveId) ? persistedActiveId : accounts[0].id
  const active = accounts.find((a) => a.id === activeAccountId) ?? accounts[0]

  const regionFirst: string | null =
    typeof persisted.regionFirst === 'string' ? persisted.regionFirst : null
  const regionSecond: string | null =
    typeof persisted.regionSecond === 'string' ? persisted.regionSecond : null
  const hiddenAcquisitionCategoriesList = normalizeCategoryList(persisted.hiddenAcquisitionCategoriesList)
  const hiddenAcquisitionCategoriesPlans = normalizeCategoryList(persisted.hiddenAcquisitionCategoriesPlans)
  const weaponFilterCollapsed: boolean =
    typeof persisted.weaponFilterCollapsed === 'boolean' ? persisted.weaponFilterCollapsed : false
  const hiddenWeaponsCollapsed: boolean =
    typeof persisted.hiddenWeaponsCollapsed === 'boolean' ? persisted.hiddenWeaponsCollapsed : true
  const autoSyncEnabled: boolean =
    typeof persisted.autoSyncEnabled === 'boolean' ? persisted.autoSyncEnabled : true
  const notifyOnSync: boolean =
    typeof persisted.notifyOnSync === 'boolean' ? persisted.notifyOnSync : false
  const notifyOnPull: boolean =
    typeof persisted.notifyOnPull === 'boolean' ? persisted.notifyOnPull : false

  return {
    ...flags,
    accounts,
    activeAccountId,
    weaponOwnership: active.weaponOwnership,
    essenceStatus: active.essenceStatus,
    weaponNotes: active.weaponNotes,
    customWeapons,
    regionFirst,
    regionSecond,
    hiddenAcquisitionCategoriesList,
    hiddenAcquisitionCategoriesPlans,
    weaponFilterCollapsed,
    hiddenWeaponsCollapsed,
    autoSyncEnabled,
    notifyOnSync,
    notifyOnPull,
  }
}

// ─── Store ─────────────────────────────────────────────────────────────────

/** Suppress the post-rehydrate localStorage write when rehydrating from a
 *  cross-tab storage event, otherwise two tabs would ping-pong forever. */
let storageRehydrateDepth = 0

/** True while an external storage event is rehydrating the settings store. */
export function isExternalSettingsHydration(): boolean {
  return storageRehydrateDepth > 0
}

/** Stable default account id used before hydration / after resets. */
const DEFAULT_ACCOUNT_ID = createAccountId()
/** Default remark for the first account (the UI passes a translated name for new accounts). */
export const DEFAULT_ACCOUNT_NAME = '账号 1'

/**
 * Apply a marks patch to the active account and mirror it to the top-level
 * fields so existing components keep reading the flat shape.
 * 当 activeAccountId 不匹配任何账户(如云端同步后)时回退到第一个账户,
 * 并同步 activeAccountId,避免补丁落到空处。
 */
function patchActiveAccountMarks(
  state: EssenceSettingsState,
  patch: Partial<Pick<EssenceAccount, 'weaponOwnership' | 'essenceStatus' | 'weaponNotes'>>,
): Partial<EssenceSettingsState> {
  const target = state.accounts.find((account) => account.id === state.activeAccountId) ?? state.accounts[0]
  if (!target) return { ...patch }
  const accounts = state.accounts.map((account) =>
    account.id === target.id ? { ...account, ...patch } : account,
  )
  return {
    accounts,
    ...(target.id !== state.activeAccountId ? { activeAccountId: target.id } : {}),
    ...patch,
  }
}


export const useEssenceSettingsStore = create<EssenceSettingsState>()(
  persist(
    (set, get) => ({
      ...FLAG_DEFAULTS,

      accounts: [{
        id: DEFAULT_ACCOUNT_ID,
        name: DEFAULT_ACCOUNT_NAME,
        weaponOwnership: {},
        essenceStatus: {},
        weaponNotes: {},
        selectedWeaponIds: [],
        weaponCollapseOverrides: {},
      }],
      activeAccountId: DEFAULT_ACCOUNT_ID,
      weaponOwnership: {},
      essenceStatus: {},
      weaponNotes: {},
      customWeapons: [],
      regionFirst: null,
      regionSecond: null,
      hiddenAcquisitionCategoriesList: [],
      hiddenAcquisitionCategoriesPlans: [],
      weaponFilterCollapsed: false,
      hiddenWeaponsCollapsed: true,
      autoSyncEnabled: true,
      notifyOnSync: false,
      notifyOnPull: false,
      toggleFlag: (key: SettingKey) =>
        set((s) => ({ [key]: !s[key] } as Partial<EssenceSettingsState>)),

      setWeaponOwnership: (weaponId: string, owned: boolean) =>
        set((s) => {
          const next = { ...s.weaponOwnership }
          if (owned) {
            next[weaponId] = true
          } else {
            delete next[weaponId]
          }
          return patchActiveAccountMarks(s, { weaponOwnership: next })
        }),

      setEssenceStatus: (weaponId: string, status: boolean) =>
        set((s) => {
          const next = { ...s.essenceStatus }
          if (status) {
            next[weaponId] = true
          } else {
            delete next[weaponId]
          }
          return patchActiveAccountMarks(s, { essenceStatus: next })
        }),

      setWeaponNote: (weaponId: string, note: string) =>
        set((s) => {
          const next = { ...s.weaponNotes }
          if (note.trim() === '') {
            delete next[weaponId]
          } else {
            next[weaponId] = note
          }
          return patchActiveAccountMarks(s, { weaponNotes: next })
        }),

      setWeaponCollapseOverride: (weaponId: string, value: WeaponCollapseOverride | null) => {
        const state = get()
        const target =
          state.accounts.find((account) => account.id === state.activeAccountId) ??
          state.accounts[0]
        if (!target) return false
        if (!isValidWeaponId(weaponId)) return false
        if (weaponId.startsWith('custom-') && !state.customWeapons.some((w) => w.id === weaponId)) {
          return false
        }
        const current = target.weaponCollapseOverrides
        if (value === null ? !(weaponId in current) : current[weaponId] === value) return true
        // Keep the write-side cap identical to the read-side sanitizer;
        // otherwise an over-cap map silently loses entries on the next load.
        if (
          value !== null
          && current[weaponId] === undefined
          && Object.keys(current).length >= MAX_WEAPON_COLLAPSE_OVERRIDES
        ) {
          return false
        }
        const next = { ...current }
        if (value === null) delete next[weaponId]
        else next[weaponId] = value
        set((s) => ({
          accounts: s.accounts.map((account) =>
            account.id === target.id ? { ...account, weaponCollapseOverrides: next } : account,
          ),
          ...(target.id !== s.activeAccountId ? { activeAccountId: target.id } : {}),
        }))
        return true
      },

      addAccount: (name?: string) => {
        // 容量满时返回 null(调用方不能拿到一个"看似成功"的 id)
        if (get().accounts.length >= MAX_ACCOUNTS) return null
        const id = createAccountId()
        set((s) => {
          const account: EssenceAccount = {
            id,
            name: name ?? `账号 ${s.accounts.length + 1}`,
            weaponOwnership: {},
            essenceStatus: {},
            weaponNotes: {},
            selectedWeaponIds: [],
            weaponCollapseOverrides: {},
          }
          return {
            accounts: [...s.accounts, account],
            activeAccountId: id,
            weaponOwnership: account.weaponOwnership,
            essenceStatus: account.essenceStatus,
            weaponNotes: account.weaponNotes,
          }
        })
        return id
      },

      renameAccount: (accountId: string, name: string) =>
        set((s) => ({
          accounts: s.accounts.map((account) =>
            account.id === accountId ? { ...account, name } : account,
          ),
        })),

      removeAccount: (accountId: string) =>
        set((s) => {
          if (s.accounts.length <= 1) return s
          const accounts = s.accounts.filter((account) => account.id !== accountId)
          if (accounts.length === s.accounts.length) return s
          if (s.activeAccountId !== accountId) return { accounts }
          const active = accounts[0]
          return {
            accounts,
            activeAccountId: active.id,
            weaponOwnership: active.weaponOwnership,
            essenceStatus: active.essenceStatus,
            weaponNotes: active.weaponNotes,
          }
        }),

      setActiveAccount: (accountId: string) =>
        set((s) => {
          const account = s.accounts.find((a) => a.id === accountId)
          if (!account) return s
          return {
            activeAccountId: account.id,
            weaponOwnership: account.weaponOwnership,
            essenceStatus: account.essenceStatus,
            weaponNotes: account.weaponNotes,
          }
        }),

      applyAccounts: (accounts: EssenceAccount[]) => {
        if (accounts.length === 0) return
        set((s) => {
          const activeCustomIds = new Set(s.customWeapons.map((weapon) => weapon.id))
          const next = sanitizeCloudAccounts(accounts, activeCustomIds)
          if (next.length === 0) return s
          const active = next.find((a) => a.id === s.activeAccountId) ?? next[0]
          return {
            accounts: next,
            activeAccountId: active.id,
            weaponOwnership: active.weaponOwnership,
            essenceStatus: active.essenceStatus,
            weaponNotes: active.weaponNotes,
          }
        })
      },

      /**
       * Restore a whole account list from an import file.
       *
       * Unlike applyAccounts (cloud pull), the file's own active account wins —
       * a backup round-trip must reproduce the exported active profile. Ids are
       * preserved by sanitizeCloudAccounts so re-importing stays idempotent.
       */
      restoreAccounts: (
        accounts: unknown,
        activeAccountId?: unknown,
        activeCustomIds?: ReadonlySet<string>,
      ) =>
        set((s) => {
          const next = sanitizeCloudAccounts(
            accounts,
            activeCustomIds ?? new Set(s.customWeapons.map((weapon) => weapon.id)),
          )
          if (next.length === 0) return s
          const preferred = typeof activeAccountId === 'string' ? activeAccountId : ''
          const active =
            next.find((account) => account.id === preferred) ??
            next.find((account) => account.id === s.activeAccountId) ??
            next[0]
          return {
            accounts: next,
            activeAccountId: active.id,
            weaponOwnership: active.weaponOwnership,
            essenceStatus: active.essenceStatus,
            weaponNotes: active.weaponNotes,
          }
        }),

      /**
       * Restore accounts + global preferences from a backup in one persist
       * write, so rehydration never sees a custom-weapon list that doesn't
       * match the account marks stored beside it.
       */
      restoreBackup: (
        accounts: unknown,
        activeAccountId: unknown,
        activeCustomIds: ReadonlySet<string>,
        preferences: EssenceRestorePreferences & Record<SettingKey, boolean>,
      ) => {
        let applied = false
        set((s) => {
          const next = sanitizeCloudAccounts(accounts, activeCustomIds)
          if (next.length === 0) return s
          const preferred = typeof activeAccountId === 'string' ? activeAccountId : ''
          const active =
            next.find((account) => account.id === preferred) ??
            next.find((account) => account.id === s.activeAccountId) ??
            next[0]
          applied = true
          return {
            ...preferences,
            accounts: next,
            activeAccountId: active.id,
            weaponOwnership: active.weaponOwnership,
            essenceStatus: active.essenceStatus,
            weaponNotes: active.weaponNotes,
          }
        })
        return applied
      },

      /**
       * Patch one profile's marks (single-account import / third-party data).
       *
       * Only the provided mark fields are replaced — omissions keep the target's
       * current values, so a MaaEND essence import cannot wipe weapon ownership.
       * Marks are sanitized by the same rule as hydration, and the flat mirrors
       * are refreshed when the target is the active account. Writing localStorage
       * directly instead would be reverted by this store's next persist write.
       */
      replaceAccountMarks: (accountId: string | undefined, marks: AccountMarksPatch) =>
        set((s) => {
          const target =
            s.accounts.find((account) => account.id === accountId) ??
            s.accounts.find((account) => account.id === s.activeAccountId) ??
            s.accounts[0]
          if (!target) return s
          const activeCustomIds = new Set(s.customWeapons.map((weapon) => weapon.id))
          const [sanitized] = sanitizeCloudAccounts([{
            id: target.id,
            name: target.name,
            weaponOwnership: marks.weaponOwnership ?? target.weaponOwnership,
            essenceStatus: marks.essenceStatus ?? target.essenceStatus,
            weaponNotes: marks.weaponNotes ?? target.weaponNotes,
            selectedWeaponIds: marks.selectedWeaponIds ?? target.selectedWeaponIds,
            weaponCollapseOverrides: marks.weaponCollapseOverrides ?? target.weaponCollapseOverrides,
          }], activeCustomIds)
          if (!sanitized) return s
          const next: EssenceAccount = {
            id: target.id,
            name: target.name,
            weaponOwnership: sanitized.weaponOwnership,
            essenceStatus: sanitized.essenceStatus,
            weaponNotes: sanitized.weaponNotes,
            // 省略 selectedWeaponIds = 保留目标账号已有选择（旧备份文件）。
            selectedWeaponIds: marks.selectedWeaponIds === undefined
              ? target.selectedWeaponIds
              : sanitized.selectedWeaponIds,
            // 省略 weaponCollapseOverrides = 保留目标账号已有折叠设置（旧备份文件）。
            weaponCollapseOverrides: marks.weaponCollapseOverrides === undefined
              ? target.weaponCollapseOverrides
              : sanitized.weaponCollapseOverrides,
          }
          const accounts = s.accounts.map((account) => (account.id === target.id ? next : account))
          if (target.id !== s.activeAccountId) return { accounts }
          return {
            accounts,
            weaponOwnership: next.weaponOwnership,
            essenceStatus: next.essenceStatus,
            weaponNotes: next.weaponNotes,
          }
        }),

      setAccountSelection: (accountId: string, weaponIds: readonly string[]) =>
        set((s) => {
          // 不回退到 activeAccountId：账号切换时旧账号可能已不存在，
          // 回退会把选择写到刚载入的新账号上。
          const target = s.accounts.find((account) => account.id === accountId)
          if (!target) return s
          const selectedWeaponIds = [...new Set(weaponIds)].filter((id) => isSelectableWeaponId(id)).sort()
          const current = target.selectedWeaponIds
          if (
            current.length === selectedWeaponIds.length &&
            selectedWeaponIds.every((id, i) => id === current[i])
          ) {
            return s
          }
          return {
            accounts: s.accounts.map((account) =>
              account.id === accountId ? { ...account, selectedWeaponIds } : account,
            ),
          }
        }),

      addCustomWeapon: (weapon: Weapon) =>
        set((s) => ({
          customWeapons: [...s.customWeapons, weapon],
        })),

      removeCustomWeapon: (weaponId: string) =>
        set((s) => {
          // Custom weapons are global definitions: removing one purges its
          // marks from EVERY game-account profile so stale data can't linger.
          const strip = <T extends Record<string, boolean | string>>(marks: T): T => {
            const next = { ...marks }
            delete (next as Record<string, unknown>)[weaponId]
            return next
          }
          const accounts = s.accounts.map((account) => ({
            ...account,
            weaponOwnership: strip(account.weaponOwnership),
            essenceStatus: strip(account.essenceStatus),
            weaponNotes: strip(account.weaponNotes),
            weaponCollapseOverrides: strip(account.weaponCollapseOverrides),
            // 已选武器里的自定义武器 id 同步清理，否则切换账号时会残留。
            selectedWeaponIds: account.selectedWeaponIds.filter((id) => id !== weaponId),
          }))
          return {
            customWeapons: s.customWeapons.filter((w) => w.id !== weaponId),
            accounts,
            weaponOwnership: strip(s.weaponOwnership),
            essenceStatus: strip(s.essenceStatus),
            weaponNotes: strip(s.weaponNotes),
          }
        }),

      updateCustomWeapon: (weaponId: string, weapon: Weapon) =>
        set((s) => ({
          customWeapons: s.customWeapons.map((w) =>
            w.id === weaponId ? weapon : w,
          ),
        })),

      resetAllSettings: () =>
        set(() => {
          const account: EssenceAccount = {
            id: DEFAULT_ACCOUNT_ID,
            name: DEFAULT_ACCOUNT_NAME,
            weaponOwnership: {},
            essenceStatus: {},
            weaponNotes: {},
            selectedWeaponIds: [],
            weaponCollapseOverrides: {},
          }
          return {
            ...FLAG_DEFAULTS,
            accounts: [account],
            activeAccountId: account.id,
            weaponOwnership: account.weaponOwnership,
            essenceStatus: account.essenceStatus,
            weaponNotes: account.weaponNotes,
            customWeapons: [],
            regionFirst: null,
            regionSecond: null,
            hiddenAcquisitionCategoriesList: [],
            hiddenAcquisitionCategoriesPlans: [],
            weaponFilterCollapsed: false,
            hiddenWeaponsCollapsed: true,
            autoSyncEnabled: true,
            notifyOnSync: false,
            notifyOnPull: false,
          }
        }),

      setHiddenAcquisitionCategories: (scope: 'list' | 'plans', categoryIds: string[]) =>
        set(scope === 'list'
          ? { hiddenAcquisitionCategoriesList: normalizeCategoryList(categoryIds) }
          : { hiddenAcquisitionCategoriesPlans: normalizeCategoryList(categoryIds) }),

      setRegionFirst: (region: string | null) =>
        set((s) => {
          // If clearing first, also clear second
          const second = region === null ? null : s.regionSecond === region ? null : s.regionSecond
          return { regionFirst: region, regionSecond: second }
        }),

      setRegionSecond: (region: string | null) =>
        set({ regionSecond: region }),

      toggleWeaponFilterCollapsed: () =>
        set((s) => ({ weaponFilterCollapsed: !s.weaponFilterCollapsed })),

      toggleHiddenWeaponsCollapsed: () =>
        set((s) => ({ hiddenWeaponsCollapsed: !s.hiddenWeaponsCollapsed })),

      setAutoSyncEnabled: (enabled: boolean) =>
        set({ autoSyncEnabled: enabled }),

      setNotifyOnSync: (notify: boolean) =>
        set({ notifyOnSync: notify }),

      setNotifyOnPull: (notify: boolean) =>
        set({ notifyOnPull: notify }),
    }),
    {
      name: 'essence-settings',
      merge: (persisted, current) => {
        const merged = mergeWithDefaults(
          isDefined(persisted) ? (persisted as Record<string, unknown>) : {},
        )
        return {
          ...current,
          ...merged,
          toggleFlag: current.toggleFlag,
          setWeaponOwnership: current.setWeaponOwnership,
          setEssenceStatus: current.setEssenceStatus,
          setWeaponNote: current.setWeaponNote,
          setWeaponCollapseOverride: current.setWeaponCollapseOverride,
          addAccount: current.addAccount,
          renameAccount: current.renameAccount,
          removeAccount: current.removeAccount,
          setActiveAccount: current.setActiveAccount,
          applyAccounts: current.applyAccounts,
          restoreAccounts: current.restoreAccounts,
          restoreBackup: current.restoreBackup,
          replaceAccountMarks: current.replaceAccountMarks,
          addCustomWeapon: current.addCustomWeapon,
          removeCustomWeapon: current.removeCustomWeapon,
          updateCustomWeapon: current.updateCustomWeapon,
          setHiddenAcquisitionCategories: current.setHiddenAcquisitionCategories,
          setRegionFirst: current.setRegionFirst,
          setRegionSecond: current.setRegionSecond,
          toggleWeaponFilterCollapsed: current.toggleWeaponFilterCollapsed,
          toggleHiddenWeaponsCollapsed: current.toggleHiddenWeaponsCollapsed,
          setAutoSyncEnabled: current.setAutoSyncEnabled,
          setNotifyOnSync: current.setNotifyOnSync,
          setNotifyOnPull: current.setNotifyOnPull,
          resetAllSettings: current.resetAllSettings,
        }
      },
      /**
       * After rehydration, force-write the resolved state back to localStorage
       * to clean up stale preview:* keys.
       *
       * The merge phase above resolves stale preview keys (e.g.
       * "preview:赤缨" → "wpn_claym_0017") in weaponOwnership / essenceStatus /
       * weaponNotes. However, zustand/persist's hydration path calls the
       * ORIGINAL setState (not the wrapped one that triggers setItem), so
       * localStorage is NOT updated during rehydration. The old preview:*
       * keys persist indefinitely until the user triggers a state change.
       *
       * We bypass zustand's setState→setItem chain entirely and write
       * directly to localStorage using the same { state, version } envelope
       * that zustand/persist expects. The current in-memory state (from get())
       * has already been resolved by merge — we just need to persist it.
       */
      onRehydrateStorage: () => {
        return () => {
          if (storageRehydrateDepth > 0) return
          try {
            const resolvedState = useEssenceSettingsStore.getState()
            // Serialize with the same envelope zustand/persist uses.
            // JSON.stringify skips functions (store actions), so only
            // data properties (with resolved weapon IDs) are written.
            localStorage.setItem('essence-settings', JSON.stringify({
              state: resolvedState,
              version: 0,
            }))
          } catch {
            // Silently ignore — the merge phase already has the correct
            // state in memory; localStorage will catch up on next user
            // interaction if this write fails (e.g. quota exceeded).
          }
        }
      },
    },
  ),
)

// Another tab may change fold overrides/marks through the same persisted key.
// Rehydrate on the browser storage event so independent tab edits converge
// instead of the later full-store write dropping the other tab's changes.
if (typeof window !== 'undefined') {
  const crossTabWindow = window as Window & { __cepEssenceSettingsListener?: boolean }
  if (!crossTabWindow.__cepEssenceSettingsListener) {
    crossTabWindow.__cepEssenceSettingsListener = true
    window.addEventListener('storage', (event) => {
      if (event.key !== 'essence-settings' || !event.newValue) return
      storageRehydrateDepth += 1
      try {
        void Promise.resolve(useEssenceSettingsStore.persist.rehydrate()).finally(() => {
          storageRehydrateDepth -= 1
        })
      } catch {
        storageRehydrateDepth -= 1
      }
    })
  }
}
