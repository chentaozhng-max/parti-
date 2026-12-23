/**
 * 「我的预约」的分栏定义。
 *
 * 单独一个文件（而不是写在 `appointments-view.tsx` 里），是为了让**服务端页面**也能读：
 * `"use client"` 模块导出的普通函数不能在 RSC 里调用（跨边界拿到的是 client reference），
 * 所以「深链参数 → 分栏」的解析必须待在没有 `"use client"` 的模块里。
 *
 * 为什么从 6 栏收成 3 栏：规范要求分段控件用滑块位移（`.seg` + `.seg-thumb`），
 * 而滑块得每项等宽、整条在一屏内。375 宽塞 6 项时每项只有 57px，「待签到」都放不下，
 * 只能退化成横向滚动的胶囊列 —— 那就不是分段控件了。
 * 所以按规范合成「进行中 / 已完成 / 已取消」三段，
 * 原来的待确认 / 已确认 / 待签到改为**卡片上的状态文字**区分（同一份列表，只是标注不同）。
 */

export const APPOINTMENT_SEGMENTS = [
  { key: "active", label: "进行中" },
  { key: "done", label: "已完成" },
  { key: "cancelled", label: "已取消" },
] as const;

export type AppointmentSegment = (typeof APPOINTMENT_SEGMENTS)[number]["key"];

/**
 * 预约分组 → 分段。
 *
 * 服务端 `appointmentGroupOf` 给出 5 种分组（pending / confirmed / checkin / done / cancelled），
 * 前三种都落在「进行中」。
 */
export function segmentOfGroup(group: string): AppointmentSegment {
  if (group === "done") return "done";
  if (group === "cancelled") return "cancelled";
  return "active";
}

/**
 * 深链参数 → 分段。
 *
 * 「我的」页那几格数字各自带着自己的 tab 名跳过来（`?tab=pending` / `?tab=checkin`…），
 * 那些参数仍然要认 —— 收栏只是把它们合并到同一段，不能让旧链接落到空白页。
 * 未知值一律回「进行中」。
 */
export function parseAppointmentsTab(value: string | string[] | undefined): AppointmentSegment {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "done" || raw === "cancelled") return raw;
  return "active";
}
