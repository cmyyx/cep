// 上游卡池 -> 卡池日历的「只有档期」补充。
// ================================================================================
// `banner.ts` 里的条目带卡面/文案，只能人工维护；但新卡池（新角色池、复刻池）
// 一出现就该在日历里占一条档期。这里按客户端数据算出 banner.ts 还没覆盖的池，
// 写成 `src/generated/data/banner-pending.json`，由 banner.ts 合并进 bannerSchedule。
//
// 边界：
//   - 只写档期，不造卡片；卡面/文案仍由人工补进 banner.ts
//   - 角色必须能解析到头像文件，否则 useBannerStore 会在 import 时抛错
//   - 客户端没有结束时间的池跳过（日历画不出条形）
// ================================================================================

import type { BannerWindow } from '../../src/types/banner'
import type { GachaPool } from './gacha-pools'
import { findEntry, parseEntries } from './update-banner-file'

export interface PendingSchedule {
  [characterName: string]: { windows: BannerWindow[] }
}

export interface PendingScheduleInput {
  /** src/data/banner.ts 更新后的内容（手写条目 + 已有关联） */
  bannerContent: string
  pools: GachaPool[]
  /** 客户端角色 id -> 简中名 */
  nameByCharacterId: Record<string, string>
  /** 该角色能否解析到头像文件 */
  hasAvatar: (name: string) => boolean
}

export interface PendingScheduleResult {
  pending: PendingSchedule
  /** 没写进去的原因，逐条打印，便于发现上游缺数据 */
  skipped: string[]
}

const VERSION_IN_TIME_KEY = /^time_(?:special|joint|rerun)_(\d+)_(\d+)/
const VERSION_IN_POOL_ID = /^(?:special|joint|rerun)_(\d+)_(\d+)/

/**
 * 卡池 -> 版本号 (1.7 / 1.5)。
 * 复刻池的版本号只出现在实际时间档键里（`time_rerun_1_5_2`），普通池用 poolId。
 */
export function versionOfPool(pool: GachaPool): string | null {
  const fromKey = VERSION_IN_TIME_KEY.exec(pool.timeKey)
  if (fromKey) return Number(fromKey[1]) + '.' + Number(fromKey[2])
  const fromId = VERSION_IN_POOL_ID.exec(pool.poolId)
  if (fromId) return Number(fromId[1]) + '.' + Number(fromId[2])
  return null
}

function sameDay(left: string, right: string): boolean {
  return left.slice(0, 10) === right.slice(0, 10)
}

function dayKey(iso: string): string {
  return iso.slice(0, 10)
}

export function buildPendingSchedule(input: PendingScheduleInput): PendingScheduleResult {
  const eol = input.bannerContent.includes('\r\n') ? '\r\n' : '\n'
  const blocks = parseEntries(input.bannerContent.split(eol))
  const skipped: string[] = []
  const pending: PendingSchedule = {}

  /** 已有条目覆盖的窗口（角色 + 开池日），用于去重 */
  const existingWindows = blocks.flatMap((block) =>
    block.featuredNames.map((name) => ({ name, day: dayKey(block.periodStart) })),
  )
  /** 已有主 UP 档期（按开池日），新池按它推 period */
  const mainStarts = blocks
    .filter((block) => block.featuredPeriods.length > 0)
    .map((block) => dayKey(block.periodStart))
  const addedMainStarts: string[] = []

  const pools = [...input.pools].sort((left, right) => left.start.localeCompare(right.start))
  for (const pool of pools) {
    // 常驻/新手池没有 UP 名单，日历上也没有单独的干员条
    if (pool.kind === 'standard' || pool.kind === 'beginner') continue
    const upNames = pool.upCharacterIds
      .map((id) => input.nameByCharacterId[id])
      .filter((name): name is string => Boolean(name))
    // 已有条目：时间/UP/复刻标记由 update-banner-file.ts 写进 banner.ts
    if (findEntry(blocks, pool, upNames)) continue
    if (!pool.end) {
      skipped.push(pool.poolId + ': 客户端没有结束时间，日历画不出档期')
      continue
    }
    if (upNames.length === 0) {
      skipped.push(pool.poolId + ': UP 角色没有简中名映射，无法进日历')
      continue
    }
    const startDay = dayKey(pool.start)
    // 复刻/联合这类非主 UP 窗口不参与期数编号（与 banner.ts 里 isRerun 的口径一致）
    const isRerunWindow = pool.kind === 'rerun' || pool.kind === 'joint'
    const mainDays = [...mainStarts, ...addedMainStarts]
    const period = isRerunWindow ? undefined : new Set(mainDays.filter((day) => day < startDay)).size + 1
    if (!isRerunWindow && !addedMainStarts.includes(startDay)) addedMainStarts.push(startDay)

    const version = versionOfPool(pool) ?? undefined
    for (const name of upNames) {
      if (!input.hasAvatar(name)) {
        skipped.push(pool.poolId + ': ' + name + ' 缺头像映射，跳过（否则 bannerSchedule 会抛错）')
        continue
      }
      if (existingWindows.some((entry) => entry.name === name && entry.day === startDay)) continue
      const bucket = pending[name] ?? { windows: [] }
      if (bucket.windows.some((window) => sameDay(window.start, pool.start))) continue
      bucket.windows.push({
        start: pool.start,
        end: pool.end,
        ...(version ? { version } : {}),
        ...(period ? { period } : {}),
        ...(isRerunWindow ? { isRerun: true } : {}),
      })
      pending[name] = bucket
    }
  }

  for (const entry of Object.values(pending)) {
    entry.windows.sort((left, right) => left.start.localeCompare(right.start))
  }
  return { pending, skipped }
}
