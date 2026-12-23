import { describe, expect, it } from "vitest";
import { ExperimentStatus } from "@/domain/constants";
import {
  assertSlotAcceptsManual,
  formatSlotLabelCN,
  matchSlotsByTimeText,
  normalizeManualName,
  normalizeManualPhone,
  normalizeManualNote,
  parseManualBatchText,
  shanghaiWallClockToUtc,
} from "@/domain/manual-schedule";

/**
 * 手动排期的领域规则 —— 纯函数测试，零 IO。
 *
 * 这些断言覆盖的都是「错了会静默排错人 / 排超额」的地方：
 * 姓名归一化、手机号校验、满档拒绝、粘贴文本解析、时间短语与时段匹配。
 */

describe("normalizeManualName", () => {
  it("折叠空白、去首尾", () => {
    expect(normalizeManualName("  张  三  ")).toBe("张 三");
  });

  it("空字符串返回 null（由调用方报错）", () => {
    expect(normalizeManualName("   ")).toBeNull();
    expect(normalizeManualName("")).toBeNull();
  });

  it("超长截断到 20 字，不拒绝", () => {
    const long = "张".repeat(30);
    expect(normalizeManualName(long)).toHaveLength(20);
  });
});

describe("normalizeManualPhone", () => {
  it("空 → 合法且为 null（手机号选填）", () => {
    expect(normalizeManualPhone("")).toEqual({ ok: true, phone: null });
    expect(normalizeManualPhone(null)).toEqual({ ok: true, phone: null });
  });

  it("有效手机号：去空格与连字符", () => {
    expect(normalizeManualPhone("139 0000 1111")).toEqual({ ok: true, phone: "13900001111" });
    expect(normalizeManualPhone("139-0000-1111")).toEqual({ ok: true, phone: "13900001111" });
  });

  it("格式不对 → ok:false（宁可让主试改，也不存打不通的号）", () => {
    expect(normalizeManualPhone("12345").ok).toBe(false);
    expect(normalizeManualPhone("23900001111").ok).toBe(false);
    expect(normalizeManualPhone("1390000111a").ok).toBe(false);
  });
});

describe("normalizeManualNote", () => {
  it("空 → null；超长截断 60", () => {
    expect(normalizeManualNote("  ")).toBeNull();
    expect(normalizeManualNote("备".repeat(80))).toHaveLength(60);
  });
});

describe("assertSlotAcceptsManual", () => {
  it("草稿实验不能排人", () => {
    expect(
      assertSlotAcceptsManual({
        experimentStatus: ExperimentStatus.DRAFT,
        capacity: 1,
        bookedCount: 0,
      }),
    ).toContain("草稿");
  });

  it("满档拒绝，文案带人数", () => {
    expect(
      assertSlotAcceptsManual({
        experimentStatus: ExperimentStatus.PUBLISHED,
        capacity: 1,
        bookedCount: 1,
      }),
    ).toBe("这个时段已满（1/1）");
  });

  it("有空位放行（含已关闭实验的补录）", () => {
    expect(
      assertSlotAcceptsManual({
        experimentStatus: ExperimentStatus.PUBLISHED,
        capacity: 2,
        bookedCount: 1,
      }),
    ).toBeNull();
    expect(
      assertSlotAcceptsManual({
        experimentStatus: ExperimentStatus.FINISHED,
        capacity: 2,
        bookedCount: 1,
      }),
    ).toBeNull();
  });
});

describe("parseManualBatchText", () => {
  it("姓名 + 中文时间", () => {
    const [line] = parseManualBatchText("张三 周三下午3点");
    expect(line.name).toBe("张三");
    expect(line.timeText).toContain("周三");
    expect(line.error).toBeNull();
  });

  it("姓名 + 手机号 + 日期时间", () => {
    const [line] = parseManualBatchText("李四 13900001111 11-12 15:00");
    expect(line.name).toBe("李四");
    expect(line.phone).toBe("13900001111");
    expect(line.timeText).toContain("15:00");
  });

  it("去掉「1.」「-」列表前缀与中文顿号", () => {
    const lines = parseManualBatchText("1. 王五、明天上午10点半\n- 赵六 后天 14:00");
    expect(lines).toHaveLength(2);
    expect(lines[0].name).toBe("王五");
    expect(lines[0].timeText).toContain("明天");
    expect(lines[1].name).toBe("赵六");
  });

  it("没写时间也能解析出姓名，timeText 为空（再由预览提示补时间）", () => {
    const [line] = parseManualBatchText("孙七");
    expect(line.name).toBe("孙七");
    expect(line.timeText).toBe("");
  });

  it("只有时间没有姓名 → error", () => {
    const [line] = parseManualBatchText("周三下午3点");
    expect(line.name).toBeNull();
    expect(line.error).toBe("没认出姓名");
  });

  it("空文本返回空数组", () => {
    expect(parseManualBatchText("   \n \n")).toEqual([]);
  });
});

describe("matchSlotsByTimeText", () => {
  // NOW = 上海时间 2026-11-10（周二）08:00
  const NOW = new Date("2026-11-10T00:00:00Z");

  const slot = (id: string, m: number, d: number, h: number, min = 0) => ({
    id,
    startAt: shanghaiWallClockToUtc(2026, m, d, h, min),
    endAt: shanghaiWallClockToUtc(2026, m, d, h, min + 40),
    capacity: 2,
    bookedCount: 0,
  });

  const SLOTS = [
    slot("wed-15", 11, 11, 15),
    slot("wed-16", 11, 11, 16),
    slot("thu-14", 11, 12, 14),
  ];

  it("周几 + 时刻 → 精确命中（周三是 11-11）", () => {
    const r = matchSlotsByTimeText("周三下午3点", SLOTS, NOW);
    expect(r.matches.map((s) => s.id)).toEqual(["wed-15"]);
    expect(r.dayUnderstood).toBe(true);
    expect(r.timeUnderstood).toBe(true);
  });

  it("「11-12 14:00」命中 11 月 12 日 14 点", () => {
    const r = matchSlotsByTimeText("11-12 14:00", SLOTS, NOW);
    expect(r.matches.map((s) => s.id)).toEqual(["thu-14"]);
  });

  it("只给日期 → 不硬塞时刻，loose 给出当天全部时段", () => {
    const r = matchSlotsByTimeText("周三下午", SLOTS, NOW);
    expect(r.matches).toEqual([]);
    expect(r.loose.map((s) => s.id)).toEqual(["wed-15", "wed-16"]);
    expect(r.timeUnderstood).toBe(false);
  });

  it("±20 分钟容差：15:10 也算 15:00 的时段", () => {
    const r = matchSlotsByTimeText("周三 15:10", SLOTS, NOW);
    expect(r.matches.map((s) => s.id)).toEqual(["wed-15"]);
  });

  it("时间对不上任何时段 → 空", () => {
    const r = matchSlotsByTimeText("周三 20:00", SLOTS, NOW);
    expect(r.matches).toEqual([]);
    expect(r.loose.map((s) => s.id)).toEqual(["wed-15", "wed-16"]); // 当天的仍作候选
  });

  it("完全没写时间 → 什么都不匹配", () => {
    const r = matchSlotsByTimeText("", SLOTS, NOW);
    expect(r.matches).toEqual([]);
    expect(r.loose).toEqual([]);
    expect(r.dayUnderstood).toBe(false);
  });
});

describe("formatSlotLabelCN", () => {
  it("上海时间格式化，含周几与起止", () => {
    const label = formatSlotLabelCN(
      shanghaiWallClockToUtc(2026, 11, 11, 15, 0),
      shanghaiWallClockToUtc(2026, 11, 11, 15, 40),
    );
    expect(label).toBe("11月11日 周三 15:00–15:40");
  });
});
