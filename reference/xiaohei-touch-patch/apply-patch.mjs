// 把小黑桌宠联动补丁（xh_touch + koffi 加载器）应用到一份 xiaohei-pet 便携版目录。
// 用法：node reference/xiaohei-touch-patch/apply-patch.mjs "E:\Xiao hei\xiaohei-pet"
// 只写 app.asar.unpacked 下的文件，不动 app.asar，不破坏桌宠自身的完整性校验。
import fs from 'node:fs'
import nodePath from 'node:path'
import { fileURLToPath } from 'node:url'

const here = nodePath.dirname(fileURLToPath(import.meta.url))
const target = process.argv[2]
if (!target) {
  console.error('用法：node apply-patch.mjs <xiaohei-pet 目录>')
  process.exit(1)
}
const root = nodePath.resolve(target)
if (!fs.existsSync(nodePath.join(root, 'xiaohei-pet.exe'))) {
  console.error('目标目录里没有 xiaohei-pet.exe：' + root)
  process.exit(1)
}
const unpacked = nodePath.join(root, 'resources', 'app.asar.unpacked')
const xhDir = nodePath.join(unpacked, 'node_modules', 'xh_touch')
const koffiDir = nodePath.join(unpacked, 'node_modules', '@koromix', 'koffi-win32-x64')
if (!fs.existsSync(nodePath.join(koffiDir, 'win32_x64'))) {
  console.error('目标目录缺少 @koromix/koffi-win32-x64/win32_x64：' + koffiDir)
  process.exit(1)
}
fs.mkdirSync(xhDir, { recursive: true })
for (const name of fs.readdirSync(nodePath.join(here, 'xh_touch'))) {
  fs.copyFileSync(nodePath.join(here, 'xh_touch', name), nodePath.join(xhDir, name))
}
fs.copyFileSync(nodePath.join(here, 'koffi-loader', 'index.js'), nodePath.join(koffiDir, 'index.js'))
console.log('已应用补丁：' + root)
console.log('  xh_touch  -> ' + xhDir)
console.log('  koffi loader -> ' + nodePath.join(koffiDir, 'index.js'))
console.log('重新启动 xiaohei-pet.exe 生效。')
