/**
 * Shared monotonic sequence for cloud GET requests.
 *
 * Auto-sync and the account page's manual pull buttons can overlap. A single
 * sequence ensures an older response from EITHER entry point is discarded
 * before it can overwrite accounts / fold overrides from a newer response.
 */
let currentSyncRequestId = 0

export function nextSyncRequestId(): number {
  currentSyncRequestId += 1
  return currentSyncRequestId
}

export function isCurrentSyncRequestId(id: number): boolean {
  return id === currentSyncRequestId
}
