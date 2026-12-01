import { describe, it, expect } from 'vitest'
import { bannerSchedule, mergePendingSchedule, standardCharacters } from './banner'

describe('banner-data', () => {
  it('bannerSchedule has entries', () => {
    expect(Object.keys(bannerSchedule).length).toBeGreaterThan(0)
  })

  it('every character has non-empty windows', () => {
    for (const data of Object.values(bannerSchedule)) {
      expect(data.windows.length).toBeGreaterThan(0)
    }
  })

  it('every window has start and end strings', () => {
    for (const data of Object.values(bannerSchedule)) {
      for (const w of data.windows) {
        expect(w.start).toBeTruthy()
        expect(w.end).toBeTruthy()
        expect(typeof w.start).toBe('string')
        expect(typeof w.end).toBe('string')
      }
    }
  })

  it('main UP windows have period set', () => {
    for (const data of Object.values(bannerSchedule)) {
      for (const w of data.windows) {
        if (!w.isRerun) {
          expect(w.period).toBeDefined()
          expect(w.period).toBeGreaterThan(0)
        }
      }
    }
  })

  it('standardCharacters is non-empty', () => {
    expect(standardCharacters.length).toBeGreaterThan(0)
  })
})
describe('mergePendingSchedule', () => {
  const entry = (name: string, start: string) => ({
    id: 'x',
    title: 't',
    description: '',
    imageUrl: '/images/banners/x.webp',
    version: '1.0',
    periodStart: start,
    periodEnd: start,
    featured: [{ name }],
  })

  it('adds pending windows for characters without an entry', () => {
    const merged = mergePendingSchedule(
      [entry('甲', '2026-01-01T12:00:00+08:00')],
      { 乙: { windows: [{ start: '2026-02-01T07:00:00+08:00', end: '2026-02-20T06:00:00+08:00' }] } },
    )
    expect(merged['乙'].windows).toHaveLength(1)
    // 条目本身由 buildBannerSchedule 合并，这里只返回 pending 窗口
    expect(merged['甲']).toBeUndefined()
  })

  it('drops a pending window the entry already covers', () => {
    const merged = mergePendingSchedule(
      [entry('甲', '2026-01-01T12:00:00+08:00')],
      { 甲: { windows: [{ start: '2026-01-01T07:00:00+08:00', end: '2026-01-20T06:00:00+08:00' }] } },
    )
    expect(merged['甲']).toBeUndefined()
  })
})

