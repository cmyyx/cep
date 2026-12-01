import { describe, expect, it } from 'vitest'
import { buildPendingSchedule, versionOfPool } from './banner-pending'
import type { GachaPool } from './gacha-pools'

function pool(overrides: Partial<GachaPool> & { poolId: string }): GachaPool {
  return {
    kind: 'special',
    title: '测试池',
    upCharacterIds: ['chr_0001_a'],
    start: '2026-12-01T07:00:00+08:00',
    end: '2026-12-20T06:00:00+08:00',
    timeKey: 'time_' + overrides.poolId,
    ...overrides,
  }
}

const BANNER = [
  'export const bannerEntries: BannerEntry[] = [',
  '  {',
  "    id: '1.0-a',",
  "    poolId: 'special_1_0_1',",
  "    title: '「A」特许寻访',",
  "    periodStart: '2026-01-01T12:00:00+08:00',",
  "    periodEnd: '2026-01-15T12:00:00+08:00',",
  "    featured: [{ name: '甲', period: 1 }],",
  '  },',
  ']',
].join('\n')

const NAMES = { chr_0001_a: '甲', chr_0002_b: '乙', chr_0003_c: '丙' }

describe('versionOfPool', () => {
  it('reads the version from the pool id', () => {
    expect(versionOfPool(pool({ poolId: 'special_1_7_1' }))).toBe('1.7')
  })

  it('reads rerun versions from the time key', () => {
    expect(versionOfPool(pool({ poolId: 'rerun_chr_x', kind: 'rerun', timeKey: 'time_rerun_1_5_2' }))).toBe('1.5')
  })
})

describe('buildPendingSchedule', () => {
  it('adds a window for a pool that has no banner entry', () => {
    const result = buildPendingSchedule({
      bannerContent: BANNER,
      pools: [pool({
        poolId: 'special_1_7_1',
        upCharacterIds: ['chr_0002_b'],
        start: '2026-11-25T07:00:00+08:00',
        end: '2026-12-16T06:00:00+08:00',
      })],
      nameByCharacterId: NAMES,
      hasAvatar: () => true,
    })

    expect(result.pending['乙'].windows).toEqual([{
      start: '2026-11-25T07:00:00+08:00',
      end: '2026-12-16T06:00:00+08:00',
      version: '1.7',
      period: 2,
    }])
    expect(result.skipped).toEqual([])
  })

  it('leaves pools that already have an entry to update-banner-file', () => {
    const result = buildPendingSchedule({
      bannerContent: BANNER,
      pools: [pool({ poolId: 'special_1_0_1', start: '2026-01-01T12:00:00+08:00' })],
      nameByCharacterId: NAMES,
      hasAvatar: () => true,
    })
    expect(result.pending).toEqual({})
  })

  it('marks rerun and joint pools as non-main windows', () => {
    const result = buildPendingSchedule({
      bannerContent: BANNER,
      pools: [
        pool({ poolId: 'rerun_chr_a', kind: 'rerun', timeKey: 'time_rerun_1_6_1', upCharacterIds: ['chr_0002_b'] }),
        pool({ poolId: 'joint_1_6_2', kind: 'joint', upCharacterIds: ['chr_0003_c'] }),
      ],
      nameByCharacterId: NAMES,
      hasAvatar: () => true,
    })
    expect(result.pending['乙'].windows[0]).toMatchObject({ isRerun: true, version: '1.6' })
    expect(result.pending['乙'].windows[0].period).toBeUndefined()
    expect(result.pending['丙'].windows[0]).toMatchObject({ isRerun: true })
  })

  it('skips characters without an avatar mapping', () => {
    const result = buildPendingSchedule({
      bannerContent: BANNER,
      pools: [pool({ poolId: 'special_1_7_2', upCharacterIds: ['chr_0003_c'] })],
      nameByCharacterId: NAMES,
      hasAvatar: (name) => name !== '丙',
    })
    expect(result.pending).toEqual({})
    expect(result.skipped.join('\n')).toMatch(/丙 缺头像映射/)
  })

  it('skips pools without a client end time', () => {
    const result = buildPendingSchedule({
      bannerContent: BANNER,
      pools: [pool({ poolId: 'special_1_7_3', end: null })],
      nameByCharacterId: NAMES,
      hasAvatar: () => true,
    })
    expect(result.pending).toEqual({})
    expect(result.skipped.join('\n')).toMatch(/没有结束时间/)
  })

  it('does not duplicate a window the entry already covers', () => {
    const result = buildPendingSchedule({
      bannerContent: BANNER,
      pools: [
        pool({
          poolId: 'special_1_0_9',
          upCharacterIds: ['chr_0001_a'],
          start: '2026-01-01T07:00:00+08:00',
        }),
      ],
      nameByCharacterId: NAMES,
      hasAvatar: () => true,
    })
    expect(result.pending).toEqual({})
  })
})
