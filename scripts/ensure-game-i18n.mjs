import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, rmSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const defaultRepoUrl = "https://github.com/cmyyx/cep-assets.git"

function runGit(args) {
  execFileSync("git", args, { stdio: "inherit" })
}

/**
 * 确保 public/game-i18n 有可用的 cep-assets 工作区。
 * 已存在 manifest.json 时不更新；缺失或残缺时删除后重新浅克隆最新 main。
 *
 * @param {{root?: string, repoUrl?: string, git?: (args: string[]) => void}} [options]
 */
export function ensureGameI18n({
  root = projectRoot,
  repoUrl = defaultRepoUrl,
  git = runGit,
} = {}) {
  const target = resolve(root, "public", "game-i18n")
  if (existsSync(resolve(target, "manifest.json"))) {
    return false
  }

  if (existsSync(target)) {
    rmSync(target, { recursive: true, force: true })
  }
  mkdirSync(dirname(target), { recursive: true })
  git(["clone", "--depth", "1", repoUrl, target])
  return true
}

const isCli = process.argv[1]
  ? import.meta.url === pathToFileURL(resolve(process.argv[1])).href
  : false

if (isCli && ensureGameI18n()) {
  console.log("public/game-i18n missing; cloned latest cep-assets main")
}
