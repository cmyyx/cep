import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ensureGameI18n } from "./ensure-game-i18n.mjs"

const roots: string[] = []

function createRoot() {
  const root = mkdtempSync(join(tmpdir(), "cep-ensure-game-i18n-"))
  roots.push(root)
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe("ensureGameI18n", () => {
  it("keeps an existing checkout untouched", () => {
    const root = createRoot()
    const target = join(root, "public", "game-i18n")
    mkdirSync(target, { recursive: true })
    writeFileSync(join(target, "manifest.json"), "{}")
    const git = vi.fn()

    expect(ensureGameI18n({ root, git })).toBe(false)
    expect(git).not.toHaveBeenCalled()
  })

  it("clones the latest main when the directory is missing", () => {
    const root = createRoot()
    const git = vi.fn()

    expect(ensureGameI18n({ root, repoUrl: "https://example.test/cep-assets.git", git })).toBe(true)
    expect(git).toHaveBeenCalledWith([
      "clone",
      "--depth",
      "1",
      "https://example.test/cep-assets.git",
      join(root, "public", "game-i18n"),
    ])
  })

  it("replaces an incomplete checkout", () => {
    const root = createRoot()
    const target = join(root, "public", "game-i18n")
    mkdirSync(target, { recursive: true })
    writeFileSync(join(target, "partial.txt"), "old")
    const git = vi.fn()

    expect(ensureGameI18n({ root, git })).toBe(true)
    expect(existsSync(join(target, "partial.txt"))).toBe(false)
    expect(git).toHaveBeenCalledOnce()
  })

  it("recognizes a checkout containing manifest.json", () => {
    const root = createRoot()
    const target = join(root, "public", "game-i18n")
    mkdirSync(target, { recursive: true })
    writeFileSync(join(target, "manifest.json"), JSON.stringify({ generated: true }))

    expect(ensureGameI18n({ root })).toBe(false)
    expect(JSON.parse(readFileSync(join(target, "manifest.json"), "utf8"))).toEqual({ generated: true })
  })
})
