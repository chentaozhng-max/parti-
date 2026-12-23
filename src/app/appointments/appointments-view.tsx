"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronRight, Clock } from "lucide-react";
import { Modal } from "@/components/page-header";
import { TabBar } from "@/components/tab-bar";
import { ProfileLink } from "@/components/profile-link";
import { Countdown } from "@/components/countdown";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/toast";
import { api, postJson } from "@/lib/api-client";
import { appointmentStatusLabel, ACTIVE_APPOINTMENT_STATUSES, type AppointmentStatus } from "@/lib/domain";
import { pickActiveOverlaps } from "@/domain/assistant-brief";
import { formatDayKey, formatHM, formatShortDayCN } from "@/lib/time";
import { rewardLabel } from "@/lib/reward";
import { cn } from "@/lib/cn";
import type { AppointmentItem } from "@/lib/types";
import { APPOINTMENT_SEGMENTS, parseAppointmentsTab, segmentOfGroup, type AppointmentSegment } from "./tabs";

/**
 * 状态 → 卡片顶部那行小字。
 *
 * 规范里状态是**文字 + 颜色**，不是彩色胶囊（反模式 A2：彩色圆角 pill 是最典型的 AI 审美）。
 * 所以这里只返回文案和文字色，不再有底色块。
 *
 * `CONFIRMED` 在还没开始时说「即将开始」而不是「已确认」：
 * 这一栏叫「进行中」，用户关心的是"下一步要干什么"，不是"谁点过确认"。
 */
function statusTextOf(item: AppointmentItem): { label: string; tone: string } {
  switch (item.status) {
    case "PENDING_SUBJECT_CONFIRM":
      return { label: "待我确认", tone: "text-clay" };
    case "AWAITING_RESEARCHER":
      return { label: "待主试确认", tone: "text-clay" };
    case "CONFIRMED":
      return new Date(item.slot.startAt).getTime() > Date.now()
        ? { label: "即将开始", tone: "text-moss" }
        : { label: "已确认", tone: "text-moss" };
    case "CHECKED_IN":
      return { label: "已签到", tone: "text-moss" };
    case "COMPLETED":
      return { label: "已完成", tone: "text-ink-3" };
    case "NO_SHOW":
      return { label: "未到场", tone: "text-danger" };
    default:
      return {
        label: appointmentStatusLabel[item.status as AppointmentStatus] ?? item.status,
        tone: "text-ink-4",
      };
  }
}

/**
 * 是否用虚线卡。
 *
 * 规范只允许两种卡：实体卡（已经占住一个名额）和虚线卡（还没占住 / 不再占住）。
 * 待我确认、待主试确认都还只是"申请中"，名额没锁死；
 * 已取消的那几张更是明确不占位 —— 都用虚线，让"这不是一个确定的名额"一眼可见。
 */
function isQuiet(item: AppointmentItem): boolean {
  return (
    item.group === "cancelled" ||
    item.status === "PENDING_SUBJECT_CONFIRM" ||
    item.status === "AWAITING_RESEARCHER"
  );
}

export function AppointmentsView({ initialTab }: { initialTab?: string | string[] }) {
  // 深链：从「我的」页点数字过来时落在对应段。解析函数在 `./tabs.ts`（无 "use client"），
  // 服务端页面也用它校验参数，保证两边算出同一个段。
  const [tab, setTab] = useState<AppointmentSegment>(() => parseAppointmentsTab(initialTab));
  const [appealTarget, setAppealTarget] = useState<AppointmentItem | null>(null);
  const [appealNote, setAppealNote] = useState("");
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["appointments"],
    queryFn: () => api<AppointmentItem[]>("/api/me/appointments"),
  });

  const act = useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: string; body?: unknown }) =>
      postJson<{ status: string }>(`/api/appointments/${id}/${action}`, body),
    onSuccess: async (_data, variables) => {
      // 文案写结果，不写过程（规范 .toast）：用户要知道"名额有没有还回去"
      toast(
        variables.action === "confirm-subject"
          ? "已确认，等主试核对"
          : variables.action === "checkin"
            ? "签到成功，主试会收到"
            : variables.action === "cancel"
              ? "预约已取消 · 名额已释放"
              : variables.action === "appeal"
                ? "申诉已提交，48 小时内处理"
                : "已处理",
      );
      setAppealTarget(null);
      setAppealNote("");
      await queryClient.invalidateQueries({ queryKey: ["appointments"] });
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const items = data ?? [];

  /** 三个分段各自的条数（用于滑块里的数字） */
  const counts = useMemo(() => {
    const acc: Record<AppointmentSegment, number> = { active: 0, done: 0, cancelled: 0 };
    for (const item of items) acc[segmentOfGroup(item.group)] += 1;
    return acc;
  }, [items]);

  /**
   * 当前列表。
   * 进行中按时间**升序**（最近要去的在最上面，这是这一页的主任务）；
   * 已完成 / 已取消按**倒序**（刚发生的在上，翻旧账也是先看最近的）。
   */
  const list = useMemo(() => {
    const filtered = items.filter((i) => segmentOfGroup(i.group) === tab);
    const dir = tab === "active" ? 1 : -1;
    return [...filtered].sort(
      (a, b) => dir * (new Date(a.slot.startAt).getTime() - new Date(b.slot.startAt).getTime()),
    );
  }, [items, tab]);

  const nextUp = useMemo(() => {
    const upcoming = items
      .filter((i) => segmentOfGroup(i.group) === "active")
      .sort((a, b) => new Date(a.slot.startAt).getTime() - new Date(b.slot.startAt).getTime());
    return upcoming[0] ?? null;
  }, [items]);

  /**
   * 时间撞车。规则在 `domain/assistant-brief.ts::pickActiveOverlaps`（纯函数、有单测），
   * 这里只把接口数据翻成它要的形状。
   */
  const overlaps = useMemo(
    () =>
      pickActiveOverlaps(
        items.map((a) => ({
          id: a.id,
          title: a.experiment.title,
          startAt: new Date(a.slot.startAt),
          endAt: new Date(a.slot.endAt),
          status: a.status,
        })),
        ACTIVE_APPOINTMENT_STATUSES,
        new Date(),
      ),
    [items],
  );

  /**
   * 全屏最多一条提示（规范 .tips）。
   * 优先级：时间撞车 > 现在可以签到。前者会逼你立刻处理，后者只是"入口开了"。
   * 只看「进行中」这一栏 —— 在已完成/已取消里提醒签到，等于在旧账本上贴便条。
   */
  const canCheckInNow = items.some((i) => i.canCheckIn && segmentOfGroup(i.group) === "active");
  const banner: "overlap" | "checkin" | null =
    overlaps.length > 0 ? "overlap" : canCheckInNow && tab === "active" ? "checkin" : null;

  const [nextMM, nextDD] = nextUp ? formatDayKey(new Date(nextUp.slot.startAt)).split("-") : [];
  const nextWeekday = nextUp ? formatShortDayCN(new Date(nextUp.slot.startAt)).split(" ")[1] : "";

  return (
    <main className="shell tabbar-space">
      {/* 根级 tab 页不放返回箭头（反模式 A9） */}
      <div className="flex items-center justify-end gap-1 px-5 pb-1 pt-3">
        <ProfileLink role="SUBJECT" />
      </div>

      <header className="px-5 pb-1 pt-1.5">
        <p className="eyebrow">被试 · 我的</p>
        <h1 className="display-title-sm mt-[9px]">我的预约</h1>
        <p className="meta-text mt-2">
          {tab === "active" ? (
            counts.active > 0 ? (
              <>
                进行中 <span className="num text-ink-soft">{counts.active}</span> 个
                {nextUp ? (
                  <>
                    {" "}
                    · 最近 <span className="num">{Number(nextMM)}月{Number(nextDD)}日</span> {nextWeekday}{" "}
                    <span className="num">{formatHM(new Date(nextUp.slot.startAt))}</span>
                  </>
                ) : null}
              </>
            ) : (
              "还没有进行中的预约"
            )
          ) : (
            <>
              {tab === "done" ? "已完成" : "已取消"}{" "}
              <span className="num text-ink-soft">{counts[tab]}</span> 个
            </>
          )}
        </p>
      </header>

      {banner === "overlap" ? (
        <div className="mx-5 mt-3 rounded-inner bg-[rgba(138,106,31,0.09)] px-3 py-2.5">
          <div className="flex items-start gap-2">
            <AlertTriangle size={14} className="mt-[2px] shrink-0 text-warn" strokeWidth={2.2} />
            <div className="min-w-0 flex-1">
              <p className="text-[11.5px] leading-[1.6] text-ink">
                有 <span className="num font-semibold">{overlaps.length}</span> 组时间撞车，
                同一时段约了两个实验
              </p>
              <ul className="mt-0.5">
                {overlaps.slice(0, 2).map((o, i) => (
                  <li key={`${o.first.id}-${o.second.id}-${i}`} className="truncate text-[11px] leading-[1.6] text-ink-soft">
                    「{o.first.title}」和「{o.second.title}」
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : banner === "checkin" ? (
        <div className="mx-5 mt-3 rounded-inner bg-moss-tint px-3 py-2.5">
          <div className="flex items-start gap-2">
            <Clock size={14} className="mt-[2px] shrink-0 text-moss" strokeWidth={2.2} />
            <p className="text-[11.5px] leading-[1.6] text-moss-deep">
              现在可以签到了 —— 到现场后点卡片里的「到场签到」，
              <span className="font-semibold">主试确认后计入守约</span>。
            </p>
          </div>
        </div>
      ) : null}

      {/* 分段控件：滑块位移，不换颜色（换色会被误读成筛选条件）。
          宽度用 calc 而不是 JS 测量 —— 三项等宽，translateX 的百分比刚好等于自身宽度，
          首次进入也不会出现"滑块还在左边"的闪动。 */}
      <div className="relative mx-5 mt-4 flex rounded-[11px] bg-[rgba(23,27,25,0.055)] p-[3px]">
        <span
          aria-hidden
          className="absolute bottom-[3px] left-[3px] top-[3px] w-[calc((100%-6px)/3)] rounded-[9px] bg-surface shadow-[0_1px_3px_rgba(23,27,25,0.12),0_1px_1px_rgba(23,27,25,0.04)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{
            transform: `translateX(${APPOINTMENT_SEGMENTS.findIndex((s) => s.key === tab) * 100}%)`,
          }}
        />
        {APPOINTMENT_SEGMENTS.map((s) => {
          const on = tab === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setTab(s.key)}
              aria-pressed={on}
              className={cn(
                "relative z-10 flex h-[30px] flex-1 items-center justify-center gap-1 text-[12px] transition-colors",
                on ? "font-semibold text-ink" : "font-medium text-ink-3",
              )}
            >
              {s.label}
              {counts[s.key] > 0 ? (
                <span className={cn("num text-[10.5px]", on ? "text-ink-3" : "text-ink-4")}>
                  {counts[s.key]}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="px-5 pt-3.5">
        {isLoading ? (
          <div className="space-y-2">
            <div className="skeleton h-[104px]" />
            <div className="skeleton h-[104px]" />
          </div>
        ) : list.length === 0 ? (
          <EmptyMini segment={tab} />
        ) : (
          <div className="space-y-2">
            {list.map((item) => (
              <BookingCard
                key={item.id}
                item={item}
                busy={act.isPending}
                onConfirm={() => act.mutate({ id: item.id, action: "confirm-subject" })}
                onCheckin={() => act.mutate({ id: item.id, action: "checkin" })}
                onCancel={() => act.mutate({ id: item.id, action: "cancel" })}
                onAppeal={() => {
                  setAppealTarget(item);
                  setAppealNote("");
                }}
              />
            ))}
          </div>
        )}
      </div>

      <Modal open={Boolean(appealTarget)} onClose={() => setAppealTarget(null)} title="申诉主试未到场">
        <p className="mb-3 text-[12px] leading-5 text-ink-soft">
          你已签到但主试没有出现。提交后主试需在 48 小时内处理，逾期自动判为成立。
        </p>
        <textarea
          value={appealNote}
          onChange={(e) => setAppealNote(e.target.value)}
          placeholder="简单描述当时的情况，比如等了多久、实验室是否上锁"
          maxLength={200}
          className="h-20 w-full resize-none rounded-inner border border-line bg-surface px-3 py-2 text-[14px] outline-none focus:border-moss"
        />
        <Button
          size="lg"
          block
          className="mt-3"
          loading={act.isPending}
          onClick={() => {
            if (appealTarget)
              act.mutate({
                id: appealTarget.id,
                action: "appeal",
                body: { note: appealNote || "主试未到场" },
              });
          }}
        >
          提交申诉
        </Button>
      </Modal>

      <TabBar role="SUBJECT" />
    </main>
  );
}

/**
 * 一条预约。
 *
 * 结构照规范 `.bk`：左边日期块（宋体，视觉锚点）→ 竖分隔线 → 状态 / 实验名 / 时间地点 → 箭头。
 * 日期块是这一屏唯一的"展示级"文字，所以只有它用宋体；实验名保持黑体。
 */
function BookingCard({
  item,
  busy,
  onConfirm,
  onCheckin,
  onCancel,
  onAppeal,
}: {
  item: AppointmentItem;
  busy: boolean;
  onConfirm: () => void;
  onCheckin: () => void;
  onCancel: () => void;
  onAppeal: () => void;
}) {
  const start = new Date(item.slot.startAt);
  const end = new Date(item.slot.endAt);
  // 倒计时只对"还会发生"的预约有意义：已完成和已取消的再倒计时就是错的
  const countable = item.group === "pending" || item.group === "confirmed" || item.group === "checkin";
  const upcoming = countable && start.getTime() > Date.now();
  const quiet = isQuiet(item);
  // 已完成 / 已取消是"降级卡"：标题退到 ink-2 + 500，和进行中的记录拉开层次（规范 .bk done 变体）
  const dimmed = item.group === "done" || item.group === "cancelled";
  const status = statusTextOf(item);
  const [mm, dd] = formatDayKey(start).split("-");
  const weekday = formatShortDayCN(start).split(" ")[1];

  const hasActions = item.canCheckIn || item.canCancel || item.canAppeal || item.status === "PENDING_SUBJECT_CONFIRM";

  return (
    <article
      className={cn(
        "overflow-hidden rounded-card",
        quiet ? "border border-dashed border-line" : "bg-surface shadow-outline",
      )}
    >
      <Link href={`/experiments/${item.experiment.id}`} className="press flex items-center gap-3 px-3.5 py-3.5">
        {/* 日期锚点：月份小字 / 日大号宋体 / 星期 —— 三段竖排，宽度压在 44 以内 */}
        <div className="flex w-11 shrink-0 flex-col items-center">
          <span className="num text-[9px] leading-none text-ink-4">{Number(mm)}月</span>
          <span
            className={cn(
              "num mt-1 font-serif text-[21px] font-medium leading-none",
              dimmed ? "text-ink-soft" : "text-ink",
            )}
          >
            {dd}
          </span>
          <span className="mt-1 text-[10px] leading-none text-ink-4">{weekday}</span>
        </div>

        <span aria-hidden className="h-10 w-px shrink-0 bg-line" />

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className={cn("text-[10px] font-semibold tracking-[0.02em]", status.tone)}>
              {status.label}
            </span>
            <span className="num ml-auto shrink-0 text-[11px] text-clay">
              {rewardLabel(item.experiment.rewardText)}
            </span>
          </div>

          <h3
            className={cn(
              "mt-1 line-clamp-2",
              dimmed ? "text-[14px] font-medium leading-[1.45] text-ink-soft" : "row-title",
            )}
          >
            {item.experiment.title}
          </h3>

          <p className="meta-text mt-1 truncate">
            <span className="num">
              {formatHM(start)}–{formatHM(end)}
            </span>
            {item.experiment.location ? ` · ${item.experiment.location}` : ""}
          </p>

          {upcoming ? (
            <p className="mt-0.5 text-[10.5px] leading-[1.5] text-ink-4">
              还有 <Countdown target={item.slot.startAt} />
            </p>
          ) : null}
        </div>

        <ChevronRight size={15} className="shrink-0 text-ink-4" strokeWidth={2} />
      </Link>

      {/* 申诉进度、签到达标这类"这条预约自己的状态"，用文字，不用彩色条 */}
      {item.appealStatus === "PENDING" ? (
        <p className="px-3.5 pb-2.5 text-[11px] leading-[1.6] text-warn">
          申诉处理中 · 主试需在 48 小时内回应
        </p>
      ) : null}
      {item.appealStatus === "UPHELD" ? (
        <p className="px-3.5 pb-2.5 text-[11px] leading-[1.6] text-moss">申诉成立，主试已被记录</p>
      ) : null}
      {item.appealStatus === "REJECTED" ? (
        <p className="px-3.5 pb-2.5 text-[11px] leading-[1.6] text-ink-3">申诉被驳回</p>
      ) : null}

      {hasActions ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line-soft px-3.5 py-2.5">
          {item.status === "PENDING_SUBJECT_CONFIRM" ? (
            <Button size="md" loading={busy} onClick={onConfirm}>
              确认这个时段
            </Button>
          ) : null}
          {item.status === "CONFIRMED" && item.canCheckIn ? (
            <Button size="md" loading={busy} onClick={onCheckin}>
              到场签到
            </Button>
          ) : null}
          {item.canAppeal ? (
            <Button size="md" variant="outline" onClick={onAppeal}>
              主试没来
            </Button>
          ) : null}
          {item.canCancel ? (
            <Button size="md" variant="ghost" className="ml-auto" onClick={onCancel}>
              取消预约
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

/**
 * 轻空态（规范 .empty-mini）：虚线框 + 一句说明 + 一个出口。
 * 不用大号插画空状态 —— 三个分段里两个常年是空的，大空态会显得整页都是故障。
 */
function EmptyMini({ segment }: { segment: AppointmentSegment }) {
  const copy: Record<AppointmentSegment, string> = {
    // 副标题已经说了「还没有进行中的预约」，这里别再重复一遍，改说"这块以后会出现什么"
    active: "约上时段后，时间、地点和签到入口都会出现在这里。",
    done: "实验结束后，记录会落到这里，也计入你的守约次数。",
    cancelled: "没有取消记录，这是好事。",
  };
  return (
    <div className="rounded-inner border border-dashed border-line px-4 py-4">
      <p className="meta-text">{copy[segment]}</p>
      <Link href="/" className="mt-2 inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-moss">
        去逛实验
        <ChevronRight size={12} strokeWidth={2.4} />
      </Link>
    </div>
  );
}
