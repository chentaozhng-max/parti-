/**
 * 主试手动排期（外部被试）—— 领域层纯规则。
 *
 * 场景：主试在微信群里收了一批被试，这些人不在平台上。主试要把「姓名 + 时间」
 * 录进日程，让这批人也出现在排班表里。
 *
 * 三个约束决定了这里的形状：
 *  1. **外部被试没有账号** —— 落库时建成 `User(source=MANUAL)`，没有手机号/邮箱，
 *     永远无法登录；本文件只负责「这条录入是否合法」，不碰任何存储。
 *  2. **名额规则和线上报名一致** —— 满了就是满了，不允许超塞（超卖是线上链路
 *     花了一个事务专门防的事，不能从后门破掉）。
 *  3. **Agent 要有降级** —— 模型挂了也得能解析「张三 周三下午3点」这种一行一人
 *     的粘贴文本，所以规则版解析器写在这里，和模型输出共用同一套匹配逻辑。
 *
 * 时区：库里存 UTC，这里一律按 Asia/Shanghai（UTC+8）算「哪一天、几点」。
 * 领域层不许 import lib/，所以这几十行时区换算是自带的。
 */

import { ExperimentStatus } from "./constants";

export const MANUAL_NAME_MAX = 20;
export const MANUAL_NOTE_MAX = 60;

/** 匹配时段时允许的分钟容差：「3 点」对上 15:00 的时段，不必分秒不差 */
export const SLOT_MATCH_TOLERANCE_MIN = 20;

const TZ_OFFSET_MS = 8 * 60 * 60 * 1000;

/** UTC → 上海墙钟字段（0=周日） */
export function shanghaiParts(date: Date) {
  const shifted = new Date(date.getTime() + TZ_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

/** 上海墙钟 (年,月,日,时,分) → UTC Date */
export function shanghaiWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - TZ_OFFSET_MS);
}

/**
 * 姓名归一化：折叠空白、去首尾；太长截断（不拒绝 —— 截断比报错好用）。
 * 空字符串返回 null，由调用方报「姓名不能为空」。
 */
export function normalizeManualName(raw: string): string | null {
  const s = String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return null;
  return s.length > MANUAL_NAME_MAX ? s.slice(0, MANUAL_NAME_MAX) : s;
}

/** 备注归一化：空 → null；超长截断 */
export function normalizeManualNote(raw?: string | null): string | null {
  const s = String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return null;
  return s.length > MANUAL_NOTE_MAX ? s.slice(0, MANUAL_NOTE_MAX) : s;
}

/**
 * 手机号归一化。
 *
 * - 空 → `{ ok: true, phone: null }`（手机号本来就选填）
 * - 格式不对 → `{ ok: false }`。宁可让主试改，也不要存一条打不通的号码 ——
 *   这个号码以后可能是「跟平台账号对上」的唯一线索。
 */
export function normalizeManualPhone(raw?: string | null): { ok: boolean; phone: string | null } {
  const s = String(raw ?? "").replace(/[\s-]/g, "");
  if (!s) return { ok: true, phone: null };
  if (!/^1[3-9]\d{9}$/.test(s)) return { ok: false, phone: null };
  return { ok: true, phone: s };
}

/** 这个时段还能不能手动塞一个人；返回 null = 可以，否则是给人看的原因 */
export function assertSlotAcceptsManual(input: {
  experimentStatus: string;
  capacity: number;
  bookedCount: number;
}): string | null {
  if (input.experimentStatus === ExperimentStatus.DRAFT) {
    return "实验还是草稿，发布后才能排人";
  }
  if (input.bookedCount >= input.capacity) {
    return `这个时段已满（${input.bookedCount}/${input.capacity}）`;
  }
  return null;
}

/** 时段标签：11月11日 周三 15:00–15:40（预览候选与确认回执共用） */
export function formatSlotLabelCN(start: Date, end: Date): string {
  const s = shanghaiParts(start);
  const e = shanghaiParts(end);
  const wd = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][s.weekday];
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${s.month}月${s.day}日 ${wd} ${pad(s.hour)}:${pad(s.minute)}–${pad(e.hour)}:${pad(e.minute)}`;
}

// ─────────────────────────────────────────────────────────────
// 规则版批量解析（Agent 的降级路径 + 预览确认前的本地解析）
// ─────────────────────────────────────────────────────────────

export type ParsedManualLine = {
  /** 原始行，预览里原样回显，用户才知道自己在确认什么 */
  raw: string;
  name: string | null;
  phone: string | null;
  /** 时间短语原文（「周三下午3点」「11-12 15:00」），空串 = 没写时间 */
  timeText: string;
  /** 解析失败的原因；有值就不该进确认队列 */
  error: string | null;
};

const PHONE_RE = /1[3-9]\d{9}/;

// 时间片段：日期（11-12 / 11月12日 / 周三 / 今天…）+ 时刻（15:00 / 下午3点 / 3点半 / 上午）
const DATE_TOKEN =
  /(?:\d{1,2}\s*[-/月]\s*\d{1,2}\s*日?|(?:\d{4}\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*[日号]|周[一二三四五六日天]|星期[一二三四五六日天]|今天|明天|后天)/;
const TIME_TOKEN = /(?:\d{1,2}\s*[:：]\s*\d{2}|\d{1,2}\s*点(?:\s*半)?|\d{1,2}\s*点\s*\d{1,2}\s*分)/;

/**
 * 把「一行一人」的粘贴文本解析成条目。
 *
 * 支持的写法（都能混着来）：
 *   张三 周三下午3点
 *   李四 13900001111 11-12 15:00
 *   王五、11月12日 上午10点半
 *   赵六（没写时间 → name 解析出来，timeText 为空，交给预览让用户补）
 *
 * 不做的事：不猜姓名里带时间关键词的情况（「周三」当名字这种），
 * 宁可解析失败让用户手动改，也不静默排错人。
 */
export function parseManualBatchText(text: string): ParsedManualLine[] {
  const lines = String(text ?? "").split(/\r?\n/);
  const out: ParsedManualLine[] = [];

  for (const rawLine of lines) {
    const raw = rawLine.trim();
    if (!raw) continue;
    // 允许「1. 张三 …」「- 张三 …」这类列表前缀
    const line = raw.replace(/^(?:[-*•·]|\d{1,2}[.、)）])\s*/, "");

    const phoneMatch = line.match(PHONE_RE);
    const phone = phoneMatch ? phoneMatch[0] : null;
    let rest = phoneMatch ? line.replace(phoneMatch[0], " ") : line;

    // 去掉分隔符，避免「张三，周三」把逗号也算进名字
    rest = rest.replace(/[，,、;；|]+/g, " ").replace(/\s+/g, " ").trim();

    const dateIdx = rest.search(DATE_TOKEN);
    const timeIdx = rest.search(TIME_TOKEN);
    const cutIdx = [dateIdx, timeIdx].filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? -1;

    let namePart: string;
    let timeText: string;
    if (cutIdx >= 0) {
      namePart = rest.slice(0, cutIdx).trim();
      timeText = rest.slice(cutIdx).trim();
    } else {
      namePart = rest.trim();
      timeText = "";
    }

    const name = normalizeManualName(namePart);
    const error = !name ? "没认出姓名" : null;
    out.push({ raw, name, phone, timeText, error });
  }

  return out;
}

export type SlotLike = {
  id: string;
  startAt: Date;
  endAt: Date;
  capacity: number;
  bookedCount: number;
};

export type SlotMatchResult = {
  /** 时间短语能不能解析出「哪一天」 */
  dayUnderstood: boolean;
  /** 能不能解析出具体时刻 */
  timeUnderstood: boolean;
  /** 候选时段：日期对上、且时刻在容差内的优先；只有日期对上的放在 loose 里备选 */
  matches: SlotLike[];
};

/**
 * 时间短语 → 候选时段。
 *
 * 分三档：
 *   · 日期 + 时刻都有 → matches 里是时刻对上的（容差 ±20 分钟）
 *   · 只有日期 → matches 为空，loose 是那天的全部时段（预览里让用户挑）
 *   · 只有时刻没有日期 → matches 为空，loose 是全天里时刻对上的
 * 这样「周三下午」这种模糊说法不会被硬塞到早上 9 点。
 */
export function matchSlotsByTimeText(
  timeText: string,
  slots: SlotLike[],
  now: Date,
): { matches: SlotLike[]; loose: SlotLike[]; dayUnderstood: boolean; timeUnderstood: boolean } {
  const text = String(timeText ?? "").trim();
  const today = shanghaiParts(now);

  // 日期 → 目标日（用上海墙钟的 0 点表示）
  let targetDay: { y: number; m: number; d: number } | null = null;
  if (/今天/.test(text)) targetDay = { y: today.year, m: today.month, d: today.day };
  else if (/明天/.test(text)) {
    const t = shanghaiParts(new Date(now.getTime() + 24 * 3600 * 1000));
    targetDay = { y: t.year, m: t.month, d: t.day };
  } else if (/后天/.test(text)) {
    const t = shanghaiParts(new Date(now.getTime() + 48 * 3600 * 1000));
    targetDay = { y: t.year, m: t.month, d: t.day };
  } else {
    const md = text.match(/(\d{1,2})\s*[-/月]\s*(\d{1,2})\s*日?/);
    if (md) {
      targetDay = { y: today.year, m: Number(md[1]), d: Number(md[2]) };
    } else {
      const wd = text.match(/(?:周|星期)([一二三四五六日天])/);
      if (wd) {
        const map: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
        const target = map[wd[1]];
        const diff = (target - today.weekday + 7) % 7;
        const t = shanghaiParts(new Date(now.getTime() + diff * 24 * 3600 * 1000));
        targetDay = { y: t.year, m: t.month, d: t.day };
      }
    }
  }

  // 时刻 → 分钟数（0–1439）
  let targetMinute: number | null = null;
  const hm = text.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
  if (hm) {
    targetMinute = Number(hm[1]) * 60 + Number(hm[2]);
  } else {
    const dian = text.match(/(\d{1,2})\s*点\s*(半)?/);
    if (dian) {
      targetMinute = Number(dian[1]) * 60 + (dian[2] ? 30 : 0);
    }
  }
  if (targetMinute !== null) {
    const afternoon = /下午|晚上|傍晚/.test(text);
    const noon = /中午/.test(text);
    if (afternoon && targetMinute < 12 * 60) targetMinute += 12 * 60;
    if (noon && targetMinute < 11 * 60) targetMinute += 12 * 60;
  }

  const dayOf = (d: Date) => {
    const p = shanghaiParts(d);
    return { y: p.year, m: p.month, d: p.day, minute: p.hour * 60 + p.minute };
  };

  const sameDay = (d: Date) => {
    if (!targetDay) return false;
    const p = dayOf(d);
    return p.y === targetDay.y && p.m === targetDay.m && p.d === targetDay.d;
  };

  const withinTolerance = (d: Date) => {
    if (targetMinute === null) return false;
    const p = dayOf(d);
    return Math.abs(p.minute - targetMinute) <= SLOT_MATCH_TOLERANCE_MIN;
  };

  let matches: SlotLike[] = [];
  let loose: SlotLike[] = [];

  if (targetDay && targetMinute !== null) {
    matches = slots.filter((s) => sameDay(s.startAt) && withinTolerance(s.startAt));
    loose = slots.filter((s) => sameDay(s.startAt));
  } else if (targetDay) {
    loose = slots.filter((s) => sameDay(s.startAt));
  } else if (targetMinute !== null) {
    loose = slots.filter((s) => withinTolerance(s.startAt));
  }

  return { matches, loose, dayUnderstood: Boolean(targetDay), timeUnderstood: targetMinute !== null };
}
