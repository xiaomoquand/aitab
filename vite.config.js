import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'
import nodePath from 'node:path'
import {
  makeAiRelayHandler,
  makeAutoPagerHandler,
  makePetWakeHandler,
  makeFsBridgeHandler,
  makeRandomNoiseHandler,
  makeWebSearchHandler,
  makeFontHandler,
  macroScriptPath,
} from './server/bridges.mjs'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))

/**
 * 把共享桥接 handler（server/bridges.mjs）包装成 Vite 插件。
 * dev 与 preview 都挂载，行为与打包版 Electron 一致。
 */
function bridgePlugin(name, handler) {
  const plugin = {
    name,
    configureServer(server) {
      server.middlewares.use(handler)
      if (handler.stop) server.httpServer?.once('close', () => handler.stop())
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
      if (handler.stop) server.httpServer?.once('close', () => handler.stop())
    },
  }
  return plugin
}

/**
 * 开发期默认凭据：把 .env.local 里的和风天气 API Host / Key 通过同源端点提供给前端。
 * 仅在 `vite dev` 下生效（apply: 'serve'），生产构建与预览都不会挂载，密钥不会进入产物。
 */
function devCredentialsPlugin() {
  return {
    name: 'aitab-dev-credentials',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev_credentials', (req, res) => {
        const env = loadEnv(server.config.mode, server.config.root, '')
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(
          JSON.stringify({
            weather: {
              apiHost: env.QWEATHER_API_HOST || '',
              apiKey: env.QWEATHER_API_KEY || '',
            },
          }),
        )
      })
    },
  }
}

export default defineConfig({
  plugins: [
    vue(),
    bridgePlugin('aitab-ai-relay', makeAiRelayHandler()),
    bridgePlugin('aitab-random-noise', makeRandomNoiseHandler()),
    bridgePlugin('aitab-web-search', makeWebSearchHandler()),
    devCredentialsPlugin(),
    bridgePlugin('aitab-autopager-macro', makeAutoPagerHandler({ macroScript: macroScriptPath() })),
    bridgePlugin('aitab-pet-wake', makePetWakeHandler({ macroScript: macroScriptPath() })),
    bridgePlugin('aitab-fs-bridge', makeFsBridgeHandler()),
    // 桌宠菜单字体（开发期直接读 src/assets/fonts）
    bridgePlugin('aitab-fonts', makeFontHandler({ roots: [nodePath.join(projectRoot, 'src', 'assets', 'fonts'), nodePath.join(projectRoot, 'dist', 'assets')] })),
  ],
  server: {
    host: true,
    // 打包产物 / 测试目录不进 watch：否则 npm run dist 会触发几十次整页刷新
    watch: {
      ignored: ['**/release/**', '**/dist/**', '**/.testdisk/**', '**/.screenshots/**', '**/.cowork-temp/**'],
    },
  },
})
