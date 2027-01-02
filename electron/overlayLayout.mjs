/**
 * 桌面浮层定位计算（纯函数，无 Electron 依赖，便于单测）。
 *
 * 所有坐标 / 尺寸都是 Electron 屏幕 DIP 像素（与 BrowserWindow / screen.workArea 一致）：
 *   - rollcall：屏幕正中（抽号结果）
 *   - timer：贴在小黑桌宠头顶（依据桌宠渲染端上报的窗口矩形 petRect）
 *   - screen：屏幕右侧垂直居中（快速识别屏幕面板）
 */

function clamp(v, min, max) {
  if (max < min) return min
  return Math.min(Math.max(v, min), max)
}

/** 把浮层矩形夹进工作区，保证整块可见 */
export function clampToArea(rect, area) {
  if (!area) return rect
  const x = clamp(Math.round(rect.x), Math.round(area.x), Math.round(area.x + area.width - rect.width))
  const y = clamp(Math.round(rect.y), Math.round(area.y), Math.round(area.y + area.height - rect.height))
  return { ...rect, x, y }
}

/** 在指定工作区正中放置 width × height 的浮层 */
export function centerInArea(area, width, height) {
  return clampToArea({
    x: area.x + (area.width - width) / 2,
    y: area.y + (area.height - height) / 2,
    width,
    height,
  }, area)
}

/** 贴工作区右侧垂直居中（快速识别屏幕面板） */
export function rightCenterInArea(area, width, height, margin = 48) {
  return clampToArea({
    x: area.x + area.width - width - margin,
    y: area.y + (area.height - height) / 2,
    width,
    height,
  }, area)
}

/**
 * 贴在小黑头顶：petRect 是小黑贴图框（y 即头顶，Pet.headTop 换算），水平以贴图中线居中，
 * 浮层底边压进头顶 overlapPx 像素（视觉上「坐在头上」）。
 * petRect 缺失或无效时退回工作区右下角（任务栏上方一点）。
 */
export function abovePet(area, petRect, width, height, overlapPx = 12) {
  const valid = petRect && Number.isFinite(petRect.x) && Number.isFinite(petRect.y) && petRect.w > 0 && petRect.h > 0
  if (!valid) {
    return clampToArea({
      x: area.x + area.width - width - 24,
      y: area.y + area.height - height - 24,
      width,
      height,
    }, area)
  }
  const ov = Math.max(0, Math.min(height / 2, Number(overlapPx) || 0))
  return clampToArea({
    x: petRect.x + petRect.w / 2 - width / 2,
    y: petRect.y + ov - height,
    width,
    height,
  }, area)
}

/** 从工作区列表里挑出包含 point 的那个（没有则第一个） */
export function pickArea(areas, point) {
  const list = Array.isArray(areas) ? areas.filter(Boolean) : []
  if (!list.length) return { x: 0, y: 0, width: 1920, height: 1080 }
  if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
    const hit = list.find((a) => point.x >= a.x && point.x < a.x + a.width && point.y >= a.y && point.y < a.y + a.height)
    if (hit) return hit
  }
  return list[0]
}
