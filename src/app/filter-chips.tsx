"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";

type Chip = { key: string; label: string; value: string | null };

const DURATIONS: Chip[] = [
  { key: "duration", label: "30 分钟内", value: "short" },
  { key: "duration", label: "30–60 分钟", value: "medium" },
  { key: "duration", label: "1 小时以上", value: "long" },
];

const DATES: Chip[] = [
  { key: "date", label: "今天有空位", value: "today" },
  { key: "date", label: "明天有空位", value: "tomorrow" },
];

const ELIGIBLE: Chip[] = [{ key: "onlyEligible", label: "只看我能报的", value: "true" }];

export function FilterChips() {
  const router = useRouter();
  const params = useSearchParams();

  function toggle(key: string, value: string | null) {
    const query = new URLSearchParams(params.toString());
    if (query.get(key) === value) query.delete(key);
    else query.set(key, value ?? "");
    router.replace(`/?${query.toString()}`, { scroll: false });
  }

  // 规范 chip.small：34 高 / pill / 1px 描边 / 12px。
  // 关键规则是**不用填充色表示选中** —— 原来是实心 moss 底白字，
  // 六个同款胶囊一绿一白，看起来像一排开关而不是筛选条件。
  // 现在选中只加深描边和字重，颜色仍然只有墨色一种。
  function renderChips(chips: Chip[], label: string) {
    return chips.map((chip) => {
      const active = params.get(chip.key) === chip.value;
      return (
        <button
          key={`${chip.key}-${chip.value}`}
          type="button"
          aria-pressed={active}
          onClick={() => toggle(chip.key, chip.value)}
          className={cn(
            "press flex h-[34px] shrink-0 items-center rounded-pill border bg-surface px-3.5 text-[12px] leading-none transition-colors",
            active
              ? "border-ink font-semibold text-ink"
              : "border-line font-normal text-ink-3",
          )}
        >
          {label ? `${label} · ${chip.label}` : chip.label}
        </button>
      );
    });
  }

  // 规范：chip 上回显已选数量。这里不做弹层（属于交互重构，需另行确认），
  // 所以用一个不可点的状态文字，避免它看起来像个能点的入口。
  const activeCount = [...ELIGIBLE, ...DATES, ...DURATIONS].filter(
    (chip) => params.get(chip.key) === chip.value,
  ).length;

  return (
    // data-tour：新手引导第 2 步锚点（高亮筛选区）
    <div className="scroll-x flex items-center gap-1.5 overflow-x-auto pb-0.5" data-tour="filters">
      {activeCount > 0 ? (
        <span className="num shrink-0 pr-0.5 text-[11px] text-ink-3">
          已选 {activeCount} 项
        </span>
      ) : null}
      {renderChips(ELIGIBLE, "")}
      {renderChips(DATES, "")}
      {renderChips(DURATIONS, "")}
    </div>
  );
}
