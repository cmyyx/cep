import { getApiBaseUrl } from '@/lib/dev-api'
import type { ApiErrorCode } from '@/types/error-codes'
import { useSystemStatusStore } from '@/stores/useSystemStatusStore'

const getApiBase = () => getApiBaseUrl()

// ─── Silent logging (debug panel only, no browser console) ──

function silentLog(level: 'warn' | 'debug' | 'error', ...args: unknown[]) {
  if (typeof window !== 'undefined') {
    window.__cep_debug__?.silentLog?.(level, args)
  }
}

// ─── Token storage helpers ──────────────────────────────────

function getTokens(): { accessToken: string | null; refreshToken: string | null } {
  if (typeof window === 'undefined') return { accessToken: null, refreshToken: null }
  try {
    const raw = localStorage.getItem('cep-tokens')
    if (!raw) return { accessToken: null, refreshToken: null }
    const parsed = JSON.parse(raw)
    return {
      accessToken: parsed.accessToken ?? null,
      refreshToken: parsed.refreshToken ?? null,
    }
  } catch {
    return { accessToken: null, refreshToken: null }
  }
}

function saveTokens(accessToken: string, refreshToken: string) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem('cep-tokens', JSON.stringify({ accessToken, refreshToken }))
  } catch {
    // localStorage may be full or disabled
  }
}

function clearTokens() {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem('cep-tokens')
  } catch {
    /* ignore */
  }
}

// ─── Refresh lock (prevents concurrent refresh calls) ─────

let refreshPromise: Promise<boolean> | null = null

async function doRefresh(): Promise<boolean> {
  const { refreshToken } = getTokens()
  if (!refreshToken) return false

  try {
    const res = await fetchWithLogging(
      `${getApiBase()}/api/auth/refresh`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      },
      'POST',
      '/api/auth/refresh',
    )
    if (!res.ok) {
      silentLog('warn', `[HTTP] POST /api/auth/refresh → ${res.status}`)
      if (res.status === 401 || res.status === 403) {
        clearTokens()
        if (typeof window !== 'undefined') { try { localStorage.removeItem('cep-last-sync-sig') } catch {} }
        // Notify store so UI immediately shows "session expired"
        try {
          const { useAuthStore } = await import('@/stores/useAuthStore')
          useAuthStore.setState({ accessToken: null, refreshToken: null, sessionExpired: true })
        } catch { /* store not available */ }
      }
      return false
    }
    const data = await res.json()
    if (data.accessToken && data.refreshToken) {
      saveTokens(data.accessToken, data.refreshToken)
      // Also update Zustand store — the store reads tokens from localStorage only on rehydration,
      // so without this, the store's accessToken stays stale and the UI shows "session expired" incorrectly.
      try {
        const { useAuthStore } = await import('@/stores/useAuthStore')
        useAuthStore.setState({ accessToken: data.accessToken, refreshToken: data.refreshToken, sessionExpired: false })
      } catch { /* store not available */ }
      return true
    }
    silentLog('warn', '[HTTP] POST /api/auth/refresh → invalid response (missing tokens)')
    return false
  } catch (err) {
    // Re-throw network errors so callers can distinguish from auth failures (401/403).
    // fetchWithLogging already logged and wrapped the error as ApiError('network_error').
    if (err instanceof ApiError && err.code === 'network_error') throw err
    silentLog('warn', '[HTTP] POST /api/auth/refresh → unexpected error', err instanceof Error ? err.message : String(err))
    return false
  }
}

async function refreshTokens(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = doRefresh().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

// ─── Safe JSON parse ─────────────────────────────────────

async function safeJson<T>(res: Response): Promise<T> {
  const text = await res.text()
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ApiError('invalid_response', res.status, { raw: text.slice(0, 500) })
  }
}

// ─── Fetch with network error logging ─────────────────────

async function fetchWithLogging(
  url: string,
  init: RequestInit,
  method: string,
  path: string,
  retryLabel?: string,
): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch (err) {
    const suffix = retryLabel ? ` [${retryLabel}]` : ''
    silentLog('warn', `[HTTP] ${method} ${path} → network error${suffix}`, err instanceof Error ? err.message : String(err))
    throw new ApiError('network_error', 0, { message: err instanceof Error ? err.message : String(err) })
  }
}

// ─── API client ────────────────────────────────────────────

// ─── System status (maintenance banner) ────────────────────

/**
 * Feeds the global maintenance flag.
 *
 * `maintenance_mode` always raises the banner. Only two things may clear it: a
 * successful response, or a definitive answer to a request explicitly marked as
 * a probe (`systemProbe: true`) — the probe endpoint sits behind the maintenance
 * gate, so any non-maintenance answer means the gate is off.
 *
 * Ordinary errors never clear the flag: maintenance mode does not gate every
 * route, so a stray 4xx from an ungated endpoint must not hide a backend that is
 * still in maintenance.
 */
function reportSystemStatus(code: string | null, isProbe: boolean): void {
  const status = useSystemStatusStore.getState()
  if (code === 'maintenance_mode') {
    status.reportMaintenance()
    return
  }
  if (code === null || isProbe) status.reportHealthy()
}

interface ApiOptions {
  method?: string
  body?: unknown
  token?: string | null
  noAuth?: boolean
  headers?: Record<string, string>
  /**
   * Marks the request as a system probe. A probe hitting a
   * maintenance-gated endpoint may clear the maintenance banner even when it
   * answers with an error (e.g. 401 for an anonymous call).
   */
  systemProbe?: boolean
}

export async function api<T = unknown>(
  path: string,
  options: ApiOptions = {},
): Promise<T> {
  const apiBase = getApiBase()
  if (!apiBase) {
    throw new ApiError('auth_unavailable', 0, { message: 'API base URL is not configured' })
  }

  const { method = 'GET', body, token, noAuth, headers: customHeaders, systemProbe = false } = options

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...customHeaders,
  }

  const authToken = token ?? (noAuth ? null : getTokens().accessToken)
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`
  }

  const fetchInit: RequestInit = {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  }

  const res = await fetchWithLogging(`${apiBase}${path}`, fetchInit, method, path)

  // If 401 and not already retried, attempt refresh then retry once
  if (res.status === 401 && !noAuth && !token) {
    const refreshed = await refreshTokens()
    if (refreshed) {
      const newToken = getTokens().accessToken
      if (newToken) {
        headers['Authorization'] = `Bearer ${newToken}`
      }
      const retryRes = await fetchWithLogging(`${apiBase}${path}`, fetchInit, method, path, 'retry')
      const retryData = await safeJson<Record<string, unknown>>(retryRes)
      if (!retryRes.ok) {
        const retryCode = (retryData as Record<string, unknown>).error as string ?? 'unknown_error'
        silentLog('warn', `[HTTP] ${method} ${path} → ${retryRes.status} (${retryCode}) [retry]`)
        reportSystemStatus(retryCode, systemProbe)
        throw new ApiError(retryCode, retryRes.status, retryData)
      }
      reportSystemStatus(null, systemProbe)
      return retryData as T
    }
  }

  const data = await safeJson<Record<string, unknown>>(res)
  if (!res.ok) {
    const code = (data as Record<string, unknown>).error as string ?? 'unknown_error'
    silentLog('warn', `[HTTP] ${method} ${path} → ${res.status} (${code})`)
    reportSystemStatus(code, systemProbe)
    throw new ApiError(code, res.status, data)
  }
  silentLog('debug', `[API] ${method} ${path} → ${res.status}`)
  reportSystemStatus(null, systemProbe)
  return data as T
}

// ─── ApiError ──────────────────────────────────────────────

export class ApiError extends Error {
  code: string
  status: number
  data: unknown

  constructor(code: string, status: number, data?: unknown) {
    super(code)
    this.code = code
    this.status = status
    this.data = data
  }
}

// ─── Auth API ──────────────────────────────────────────────

export interface LoginResponse {
  accessToken: string
  refreshToken: string
  username: string
}

export interface RegisterResponse {
  accessToken: string
  refreshToken: string
  username: string
  email: string
}

export interface MeResponse {
  id: number
  username: string
  email: string | null
  email_verified: boolean
  plan_tier: 'free' | 'premium'
  plan_expires_at: string | null
  plan_expiring_soon: boolean
  premium_until: string | null
  premium_pre_granted_until: string | null
  premium_trial_until: string | null
  sponsorship_orders: SponsorshipOrder[]
  sessions: SessionInfo[]
  redeem_history: RedeemHistoryItem[]
}
export interface SponsorshipOrder {
  out_trade_no: string
  plan_id: string | null
  total_amount: string | null
  show_amount: string | null
  status: number
  remark: string | null
  verification_status: string
  fulfillment_status: string
  first_received_at: string
  processed_at: string | null
}


export interface RedeemHistoryItem {
  days_granted: number
  redeemed_at: string
}

export async function loginApi(
  login: string,
  password: string,
  turnstileToken?: string | null,
  deviceName?: string | null,
) {
  return api<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: { login, password, turnstileToken, deviceName },
    noAuth: true,
  })
}

export async function registerApi(
  username: string,
  email: string,
  password: string,
  turnstileToken?: string | null,
  deviceName?: string | null,
) {
  return api<RegisterResponse>('/api/auth/register', {
    method: 'POST',
    body: { username, email, password, turnstileToken, deviceName },
    noAuth: true,
  })
}

export async function getMeApi() {
  return api<MeResponse>('/api/auth/me')
}

export interface SessionInfo {
  id: number
  ip: string | null
  deviceName: string | null
  createdAt: string
  expiresAt: string
  lastUsedAt: string | null
  isCurrent: boolean
}

export interface SessionsResponse {
  sessions: SessionInfo[]
}

export async function getSessionsApi() {
  return api<SessionsResponse>('/api/auth/sessions')
}

export async function revokeSessionApi(sessionId: number) {
  return api<{ success: boolean }>(`/api/auth/sessions/${sessionId}`, {
    method: 'DELETE',
  })
}

export async function logoutApi() {
  const { refreshToken } = getTokens()
  if (refreshToken) {
    await api('/api/auth/logout', {
      method: 'POST',
      body: { refreshToken },
    }).catch(() => {
      /* ignore */
    })
  }
  clearTokens()
}

// ─── Sync API ──────────────────────────────────────────────

export interface SyncDataResponse {
  data: unknown
  version: number
  updatedAt: string | null
}

export async function getSyncDataApi() {
  return api<SyncDataResponse>('/api/sync')
}

export interface PostSyncDataResponse {
  success: boolean
  version: number
  data: unknown
  updatedAt: string | null
  /** True when the cloud data was already identical — no write was needed. */
  unchanged?: boolean
}

export async function postSyncDataApi(payload: unknown, syncType: 'auto' | 'manual' = 'manual') {
  return api<PostSyncDataResponse>('/api/sync', {
    method: 'POST',
    body: payload,
    headers: { 'X-Sync-Type': syncType },
  })
}

// ─── Redeem API ────────────────────────────────────────────

export interface RedeemResponse {
  success: boolean
  days_granted: number
  new_trial_until: string
}

export async function redeemCodeApi(code: string) {
  return api<RedeemResponse>('/api/redeem', {
    method: 'POST',
    body: { code },
  })
}

// ─── Error code → i18n key mapping ────────────────────────

/**
 * Maps backend error codes to i18n keys.
 * Falls back to the raw code string for unknown codes.
 *
 * Usage: `t(getErrorI18nKey(err.code))` in catch blocks.
 */
export function getErrorI18nKey(code: string): string {
  /**
   * Every key in this Record must be a member of the ApiErrorCode union type.
   * TypeScript enforces this: forgetting to add a new error code here will
   * cause a compile error (`tsc --noEmit`).
   */
  const map: Record<ApiErrorCode, string> = {
    // Auth
    unauthorized: 'auth.unauthorized',
    missing_credentials: 'auth.missing_credentials',
    invalid_credentials: 'auth.invalid_credentials',
    account_disabled: 'auth.account_disabled',
    invalid_username: 'auth.invalid_username',
    invalid_email: 'auth.invalid_email',
    weak_password: 'auth.weak_password',
    username_taken: 'auth.username_taken',
    email_taken: 'auth.email_taken',
    turnstile_verification_failed: 'auth.turnstile_verification_failed',
    turnstile_required: 'auth.turnstileRequired',
    email_domain_unsupported: 'auth.emailDomainUnsupported',
    unknown_error: 'auth.unknown_error',
    invalid_or_expired_token: 'auth.invalidOrExpiredToken',
    invalid_session: 'auth.invalidSession',

    // Account / Email
    email_already_verified: 'account.emailAlreadyVerified',
    missing_email: 'account.missingEmail',
    rate_limit_exceeded: 'account.rateLimitExceeded',
    send_failed: 'account.sendFailed',
    missing_code: 'account.missingCode',
    invalid_code: 'account.invalidCode',
    code_sent_recently: 'account.codeSentRecently',
    no_email: 'account.noEmail',
    missing_refresh_token: 'account.missingRefreshToken',
    token_rotation_failed: 'account.tokenRotationFailed',
    user_not_found: 'account.userNotFound',

    // Password
    missing_fields: 'account.missingFields',
    invalid_current_password: 'account.invalidCurrentPassword',
    invalid_or_expired_code: 'account.invalidOrExpiredCode',
    reset_failed: 'account.resetFailed',

    // Sessions
    invalid_session_id: 'account.invalidSessionId',
    cannot_revoke_current_session: 'account.cannotRevokeCurrent',
    session_not_found: 'account.sessionNotFound',

    // Payment
    invalid_channel: 'account.invalidChannel',
    invalid_plan_type: 'account.invalidPlanType',
    invalid_quantity: 'account.invalidQuantity',
    too_many_pending_claims: 'account.tooManyPendingClaims',
    merchant_order_no_required_for_alipay: 'account.merchantOrderNoRequired',
    reference_too_long: 'account.referenceTooLong',
    merchant_order_no_too_long: 'account.merchantOrderNoTooLong',
    invalid_paid_time_format: 'account.invalidPaidTimeFormat',

    // Sync
    payload_too_large: 'account.payloadTooLarge',
    invalid_json: 'account.invalidJson',
    version_conflict: 'account.versionConflict',
    invalid_base_version: 'account.invalidBaseVersion',
    invalid_payload_structure: 'account.invalidPayloadStructure',
    unsupported_schema_version: 'account.unsupportedSchemaVersion',
    invalid_captured_at: 'account.invalidCapturedAt',
    invalid_selected_weapon_ids: 'account.invalidSelectedWeaponIds',
    selected_weapon_ids_limit_exceeded: 'account.selectedWeaponsLimit',
    invalid_dungeon_s1_selections: 'account.invalidDungeonS1Selections',
    dungeon_s1_selections_limit_exceeded: 'account.dungeonS1Limit',
    weapon_ownership_limit_exceeded: 'account.weaponOwnershipLimit',
    essence_status_limit_exceeded: 'account.essenceStatusLimit',
    weapon_notes_limit_exceeded: 'account.weaponNotesLimit',
    invalid_weapon_collapse_overrides: 'account.invalidWeaponCollapseOverrides',
    weapon_collapse_overrides_limit_exceeded: 'account.weaponCollapseOverridesLimit',
    invalid_custom_weapons: 'account.invalidCustomWeapons',
    custom_weapons_not_allowed: 'account.customWeaponsNotAllowed',
    custom_weapons_limit_exceeded: 'account.customWeaponsLimit',
    invalid_custom_weapon_name: 'account.invalidCustomWeaponName',
    invalid_custom_weapon_rarity: 'account.invalidCustomWeaponRarity',
    invalid_accounts_structure: 'account.invalidAccountsStructure',
    accounts_limit_exceeded: 'account.accountsLimitExceeded',
    account_name_too_long: 'account.accountNameTooLong',

    // Global
    maintenance_mode: 'account.maintenanceMode',
    internal_server_error: 'account.serverError',
    not_found: 'account.notFound',

    // OAuth
    invalid_client: 'oauth.invalidClient',
    invalid_state: 'oauth.invalidState',
    invalid_grant: 'oauth.invalidGrant',
    invalid_token: 'oauth.invalidToken',
    invalid_request: 'oauth.invalidRequest',
    unsupported_grant_type: 'oauth.unsupportedGrantType',
    missing_oauth_params: 'oauth.missingParams',

    // Email service
    email_send_failed: 'account.emailSendFailed',
    smtp_config_invalid: 'account.serverError',

    // Redeem
    code_expired: 'account.redeemExpired',
    code_already_used: 'account.redeemAlreadyUsed',
    code_revoked: 'account.redeemRevoked',
    code_belongs_to_other: 'account.redeemBelongsToOther',
    invalid_days: 'account.redeemInvalidDays',
    invalid_count: 'account.redeemInvalidCount',
    invalid_expiry: 'account.redeemInvalidExpiry',
    insufficient_permission: 'account.redeemInsufficientPermission',

    // Client-side (thrown by api.ts itself)
    invalid_response: 'account.invalidResponse',
    auth_unavailable: 'auth.unavailable',
    network_error: 'auth.networkError',
  };
  return map[code as ApiErrorCode] ?? code;
}

// ─── Token management (exported for store) ─────────────────

export { getTokens, saveTokens, clearTokens }
