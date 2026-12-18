import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"
import { ensureGameI18n } from "./scripts/ensure-game-i18n.mjs"

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

// Vercel/Netlify 等外部构建可能不执行 package.json 的 prebuild 钩子。
// 在 Next 配置加载阶段再兜底一次，保证 next build/dev 也有最新数据。
ensureGameI18n()

const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
}

export default withNextIntl(nextConfig)
