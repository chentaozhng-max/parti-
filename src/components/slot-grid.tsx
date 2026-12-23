"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { formatDayKey, formatHM, toShanghai } from "@/lib/time";
import type { SlotView } from "@/lib/types";

const WEEKDAY = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

type Props = {
  slots: SlotView[];
  value: string[];
  onChange?: (ids: string[]) => void;
  multi?: boolean;
  disabledIds?: string[];
  emptyHint?: string;
  /** 只读展示：不可点，也不显示勾选态（详情页用） */
  readOnly?: boolean;
  /**
   * 团体实验传 "GROUP"：格子里的数字语义从「还剩几个名额」变成「已凑几人成团」。
   * 同一个 "剩 2/3"，一对一读作"还剩 2 个名额"，团体该读作"还差 1 人成团"。
   */
  experimentType?: "INDIVIDUAL" | "GROUP";
};

/**
 * 时段格子 —— 这个产品的主视图。
 * 先按天切，再把一天里的时段排成 2 列格子；格子里同时给出时间和剩余名额，
 * 满的时段划掉而不是藏起来（被试需要知道"我看晚了"）。
 */
export function SlotGrid({
  slots,
  value,
  onChange,
  multi = false,
  disabledIds = [],
  emptyHint = "暂时没有可预约的时段",
  readOnly = false,
  experimentType = "INDIVIDUAL",
}: Props) {
  const days = useMemo(() => {
    const map = new Map<string, SlotView[]>();
    for (const slot of slots) {
      const key = formatDayKey(new Date(slot.startAt));
      const list = map.get(key) ?? [];
      list.push(slot);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [slots]);

  const [activeDay, setActiveDay] = useState<string | null>(null);
  const currentDay = activeDay && days.some(([k]) => k === activeDay) ? activeDay : days[0]?.[0];
  const currentSlots = days.find(([k]) => k === currentDay)?.[1] ?? [];

  if (slots.length === 0) {
    return (
      <div className="rounded-inner bg-mist px-4 py-8 text-center text-[13px] text-ink-3">
        {emptyHint}
      </div>
    );
  }

  const toggle = (slot: SlotView) => {
    if (readOnly) return;
    if (slot.remaining <= 0 || disabledIds.includes(slot.id)) return;
    const next = multi
      ? value.includes(slot.id)
        ? value.filter((v) => v !== slot.id)
        : [...value, slot.id]
      : value.includes(slot.id)
        ? []
        : [slot.id];
    onChange?.(next);
  };

  return (
    <div>
      <div className="scroll-x -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {days.map(([key, list]) => {
          const date = new Date(list[0].startAt);
          const wd = WEEKDAY[toShanghai(date).weekday];
          const openCount = list.filter((s) => s.remaining > 0).length;
          const active = key === currentDay;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveDay(key)}
              style={{ padding: "9px 0 8px" }}
              className={cn(
                "press flex min-w-[62px] flex-col items-center rounded-inner px-2",
                // 选中态用墨色反转，不用绿色 —— 绿色只留给「剩余名额」和主按钮
                active ? "bg-ink text-white" : "bg-surface text-ink-soft shadow-outline",
              )}
            >
              <span className={cn("num text-[14px] font-semibold leading-tight", active ? "text-white" : "text-ink")}>
                {key}
              </span>
              <span className={cn("text-[10px] leading-4", active ? "text-white/70" : "text-ink-3")}>{wd}</span>
              <span
                className={cn(
                  "num mt-0.5 text-[10px] leading-4",
                  active ? "text-white/80" : openCount > 0 ? "text-moss" : "text-ink-4",
                )}
              >
                {openCount > 0 ? `${openCount} 段` : "满"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {currentSlots.map((slot) => {
          const full = slot.remaining <= 0;
          const disabled = disabledIds.includes(slot.id);
          const selected = value.includes(slot.id);
          return (
            <button
              key={slot.id}
              type="button"
              disabled={full || disabled}
              onClick={() => toggle(slot)}
              aria-pressed={selected}
              className={cn(
                // 固定 56 高、1.5px 可点控件描边、圆角 12。
                // 选中只改这三样（描边 + 8% 绿底 + 文字转深绿），不加阴影、不改尺寸、不加勾选图标
                "press flex h-14 flex-col items-start justify-center rounded-inner border-[1.5px] px-3 text-left",
                selected && "border-moss bg-[rgba(43,90,74,.08)]",
                !selected && !full && !disabled && "border-line bg-surface",
                (full || disabled) && "border-transparent bg-mist",
                readOnly && "press-none cursor-default",
              )}
            >
              <span
                className={cn(
                  "num text-[15px] font-semibold leading-5",
                  full || disabled
                    ? "text-ink-4 line-through"
                    : selected
                      ? "text-moss-deep"
                      : "text-ink",
                )}
              >
                {formatHM(new Date(slot.startAt))}
              </span>
              <span
                className={cn(
                  "num text-[11px] leading-4",
                  full || disabled
                    ? "text-ink-4"
                    : selected
                      ? "text-moss-deep"
                      : "text-ink-3",
                )}
              >
                {experimentType === "GROUP"
                  ? `已成团 ${slot.bookedCount}/${slot.capacity} 人`
                  : full
                    ? "已约满"
                    : `剩 ${slot.remaining}/${slot.capacity}`}
              </span>
            </button>
          );
        })}
      </div>
      {multi ? (
        <p className="mt-2 text-[11px] text-ink-soft">可勾选多个时段，系统会帮你定下一个。</p>
      ) : null}
    </div>
  );
}
