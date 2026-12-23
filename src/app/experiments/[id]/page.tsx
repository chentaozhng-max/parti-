import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { makeExperimentPageQuery } from "@/adapters/db/prisma/page-query-experiment";
import { requirePage } from "@/lib/page-auth";
import { currentUser } from "@/lib/auth";
import { checkEligibility } from "@/lib/credit";
import { VerifiedBadge } from "@/components/ui/badge";
import { PageHeader } from "@/components/page-header";
import { rewardAmountText, rewardLabel } from "@/lib/reward";
import { SlotGrid } from "@/components/slot-grid";
import { formatDateTimeCN, formatDayCN, formatDayKey, formatHM, formatShortDayCN } from "@/lib/time";
import { remainingOf } from "@/server/experiments";
import { getSubjectState } from "@/server/questionnaire-service";
import { cn } from "@/lib/cn";
import { Bot, ChevronRight } from "lucide-react";
import { GuidedTour } from "@/components/guided-tour";
import { EXPERIMENT_TOUR_STEPS } from "@/app/tour-steps";
import { BookCta } from "./book-cta";
import { ContactCard } from "./contact-card";

/**
 * 实验详情页。信息结构参照招聘类 App 的职位详情：
 * 标题 + 奖励金额同行 → 元信息 → 发布者卡 → 信息表 → 正文 → 可选时段 → 底部固定 CTA。
 * 白底 + 细分隔线 + 高信息密度，不再用一堆描边卡片。
 */
export default async function ExperimentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tour?: string }>;
}) {
  await requirePage("SUBJECT");
  const { id } = await params;
  const sp = await searchParams;
  const now = new Date();

  const query = makeExperimentPageQuery(prisma);
  const experiment = await query.findExperimentPageDetail(id);
  if (!experiment) notFound();

  const user = await currentUser();
  const openSlots = experiment.slots.filter(
    (s) => s.startAt.getTime() > now.getTime() && remainingOf(s) > 0,
  );
  const eligibility = user
    ? checkEligibility(
        {
          bannedUntil: user.bannedUntil,
          creditScore: user.creditScore,
          studentVerified: user.studentVerified,
          minCreditScore: experiment.minCreditScore,
          needsVerification: experiment.needsVerification,
        },
        now,
      )
    : ({ ok: false, reason: "VERIFY" as const, message: "请先登录" });

  const mine = user
    ? await query.findMyAppointment(id, user.id, [
        "PENDING_SUBJECT_CONFIRM",
        "AWAITING_RESEARCHER",
        "CONFIRMED",
        "CHECKED_IN",
      ])
    : null;

  const researcher = experiment.researcher;
  const researchCount = await query.countPublishedExperiments(researcher.id);

  // 需要问卷的实验：三种状态决定底部按钮（未发布 / 没填 / 没通过）
  const qState = experiment.needsQuestionnaire
    ? await getSubjectState(experiment.id, user?.id ?? null)
    : null;

  const isWindow = qState?.scheduleMode === "WINDOW";
  const todayRound = qState?.currentRound ?? null;

  const ctaOverride = qState
    ? !qState.published
      ? { label: "问卷准备中", disabled: true, reason: "主试还在编辑问卷，稍后再来" }
      : // 主试已经发消息说「这轮不匹配」了，界面不能再让人傻等
        qState.declined
        ? {
            label: "本轮未入选",
            disabled: true,
            reason: "主试已发消息说明。之后有合适的实验会再联系你。",
          }
        : isWindow
          ? // 连续多天：每天只开一次，今天填完就等明天
            todayRound === null
            ? {
                label: qState.windowStartsAt && new Date(qState.windowStartsAt) > new Date()
                  ? "还没开始"
                  : "本轮已结束",
                disabled: true,
                reason: qState.windowStartsAt
                  ? `本轮从 ${formatDayCN(new Date(qState.windowStartsAt))} 起，连续 ${qState.repeatCount} 天`
                  : "主试还没有设置填写窗口",
              }
            : qState.submittedToday
              ? {
                  label: "今天填完了",
                  disabled: true,
                  reason: `第 ${todayRound} 天已完成（共 ${qState.repeatCount} 天），明天再来`,
                }
              : {
                  label: `填写第 ${todayRound} 天`,
                  href: `/experiments/${experiment.id}/questionnaire`,
                }
          : !qState.submitted
            ? { label: "先填写问卷", href: `/experiments/${experiment.id}/questionnaire` }
            : !qState.passed
              ? {
                  label: "等待主试筛选",
                  disabled: true,
                  reason:
                    experiment.mode === "ONLINE"
                      ? "有结果后主试会给你发消息"
                      : "通过后主试会给你发消息，届时就能预约",
                }
              : experiment.mode === "ONLINE"
                ? // 线上固定场次：通过筛选后该让他去选场次。
                  // 返回 null 会让「立即预约」露出来 —— 用「已入选」会把唯一的报名入口挡掉
                  qState.scheduleMode === "SCHEDULED"
                  ? null
                  : qState.invited
                    ? { label: "已入选", disabled: true, reason: "主试会通过消息和你安排后续" }
                    : { label: "问卷已完成", disabled: true, reason: "线上实验提交问卷即完成" }
                : null
    : null;

  const slotViews = openSlots.map((s) => ({
    id: s.id,
    startAt: s.startAt.toISOString(),
    endAt: s.endAt.toISOString(),
    capacity: s.capacity,
    bookedCount: s.bookedCount,
    remaining: remainingOf(s),
    label: `${formatDayCN(s.startAt)} ${formatHM(s.startAt)}-${formatHM(s.endAt)}`,
  }));

  const closed = experiment.status !== "PUBLISHED";
  // 「全时段可填写」的线上实验没有截止时间：signupDeadline 是远期哨兵值，
  // 直接比较虽然也不会截止，但显式排除更不容易被后来的改动带偏
  const deadlinePassed =
    !experiment.openAnytime && experiment.signupDeadline.getTime() <= now.getTime();
  const remainingSeats = openSlots.reduce((n, s) => n + remainingOf(s), 0);

  // 问卷入口也要受截止时间约束：过了截止还在收答卷，主试的筛选就没意义了
  const finalOverride =
    ctaOverride && ctaOverride.href && (closed || deadlinePassed)
      ? {
          label: closed ? "实验已关闭" : "问卷已截止",
          disabled: true,
          reason: closed ? "该实验已关闭" : "已过报名截止时间",
        }
      : ctaOverride;

  return (
    <main className="shell actionbar-space">
      <PageHeader title="实验详情" back="auto" profile={{ role: "SUBJECT" }} />

      {/* 展示级标题用宋体：这是"实验公告"而不是"App 功能页"的分界 */}
      <header className="px-5 pb-4 pt-2">
        <p className="eyebrow">
          {experiment.mode === "ONLINE" ? "线上实验" : "线下实验"} · {researcher.school ?? "未填写学校"}
        </p>
        <div className="mt-2 flex items-start justify-between gap-3">
          <h1 className="display-title-sm flex-1">{experiment.title}</h1>
          <div className="shrink-0 pt-1 text-right">
            <p className="num font-serif text-[26px] font-semibold leading-none text-clay">
              {rewardAmountText(experiment.rewardText)}
            </p>
            <p className="meta-text mt-1">报酬</p>
          </div>
        </div>
        <p className="meta-text mt-2.5">
          {experiment.mode === "ONLINE"
            ? `${experiment.durationMin} 分钟 · 线上填写`
            : `${experiment.durationMin} 分钟 · ${experiment.location}`}
          {experiment.minCreditScore > 0 ? `　信誉 ≥ ${experiment.minCreditScore}` : ""}
          {experiment.needsVerification ? "　需学生认证" : ""}
        </p>
      </header>

      {/* 数据网格：三格一行，格间 1px 透出分隔线。不用彩色胶囊表示状态（反模式 A2） */}
      <div className="mx-5 grid grid-cols-3 gap-px overflow-hidden rounded-inner bg-line-soft shadow-outline">
        <div className="bg-surface px-[13px] py-3">
          <p className="text-[10.5px] leading-[14px] tracking-[0.04em] text-ink-3">剩余</p>
          <p className="num mt-1 text-[19px] font-semibold leading-none text-ink">
            {experiment.mode === "ONLINE" ? "—" : remainingSeats}
            <span className="ml-0.5 text-[11px] font-normal text-ink-3">
              {experiment.mode === "ONLINE" ? "" : "位"}
            </span>
          </p>
        </div>
        <div className="bg-surface px-[13px] py-3">
          <p className="text-[10.5px] leading-[14px] tracking-[0.04em] text-ink-3">
            {experiment.mode === "ONLINE" ? "填写方式" : "剩余时段"}
          </p>
          <p className="num mt-1 text-[19px] font-semibold leading-none text-ink">
            {experiment.mode === "ONLINE" ? "线上" : openSlots.length}
            <span className="ml-0.5 text-[11px] font-normal text-ink-3">
              {experiment.mode === "ONLINE" ? "" : "段"}
            </span>
          </p>
        </div>
        <div className="bg-surface px-[13px] py-3">
          <p className="text-[10.5px] leading-[14px] tracking-[0.04em] text-ink-3">报名截止</p>
          <p className="num mt-1 text-[13px] font-semibold leading-tight text-ink">
            {experiment.openAnytime ? "随时可填" : formatShortDayCN(experiment.signupDeadline)}
          </p>
        </div>
      </div>

      {/* 纸底 + 分块白卡：区块之间靠间距和 1px 阴影分层，不用通栏分隔线 */}
      <div className="mt-3 space-y-3 px-5 pb-4">
        {/* 发布者：点头像直接开私信 */}
        <section className="rounded-card bg-surface p-4 shadow-outline">
          <ContactCard
            experimentId={experiment.id}
            researcher={{
              id: researcher.id,
              name: researcher.name,
              school: researcher.school,
              department: researcher.department,
              studentVerified: researcher.studentVerified,
              creditScore: researcher.creditScore,
            }}
          />
          <p className="num mt-1.5 text-[11px] leading-5 text-ink-3">
            信誉 {researcher.creditScore} · 在招 {researchCount} 个实验
          </p>
        </section>

        {/* 正文 */}
        <section className="rounded-card bg-surface p-4 shadow-outline">
          <h2 className="text-[13px] font-semibold leading-[1.4] tracking-[0.02em] text-ink-soft">实验说明</h2>
          <p className="body-text mt-2 whitespace-pre-line text-ink">{experiment.description}</p>

          {experiment.requirements ? (
            <>
              <h2 className="mt-4 text-[13px] font-semibold leading-[1.4] tracking-[0.02em] text-ink-soft">
                参加要求
              </h2>
              <p className="body-text mt-2 text-ink">{experiment.requirements}</p>
            </>
          ) : null}
        </section>

        {/* 可选时段 —— 线上实验没有时段，整块不渲染；data-tour 供引导第 1 步锚定 */}
        {experiment.mode === "ONLINE" ? null : (
          <section className="rounded-card bg-surface p-4 shadow-outline" data-tour="slots">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[13px] font-semibold leading-[1.4] tracking-[0.02em] text-ink-soft">
                可参加时段
              </h2>
              <span className="num text-[11.5px] text-ink-3">
                {openSlots.length > 0 ? `共 ${openSlots.length} 段` : "暂无可约时段"}
              </span>
            </div>
            <div className="mt-3">
              <SlotGrid
                slots={slotViews}
                value={[]}
                readOnly
                experimentType={experiment.type}
                emptyHint="所有时段都已约满，可以给主试留言问问有没有人取消"
              />
            </div>
          </section>
        )}

        {/* AI 入口 —— 每个实验都留一个，进来就能让助手帮你挑时段。
            实验已关闭/报名已截止时不显示：这时候进去也约不了，等于给个死路。
            但资格不符（信誉/认证/禁期）时仍然显示 —— 进去能看到原因，也顺带拿到「去约别的实验」的出口。
            data-tour 供引导第 2 步锚定。 */}
        {!closed && !deadlinePassed && experiment.mode !== "ONLINE" ? (
          <Link
            data-tour="ai"
            href={`/experiments/${experiment.id}/chat`}
            className="press flex items-center gap-3 rounded-card bg-surface p-4 shadow-outline"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-inner bg-moss-tint">
              <Bot size={16} className="text-moss" strokeWidth={2.1} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium leading-tight text-ink">
                让 AI 助手帮我挑时段
              </span>
              <span className="meta-text mt-1 block">说「周三下午」，它帮你挑</span>
            </span>
            <ChevronRight size={15} className="shrink-0 text-ink-4" strokeWidth={2.2} />
          </Link>
        ) : null}

        {!eligibility.ok ? (
          <div className="rounded-inner bg-danger-tint px-3 py-2.5 text-[12px] leading-5 text-danger">
            {eligibility.message}
            {eligibility.reason === "VERIFY" ? (
              <Link href="/me/verify" className="ml-1 underline">
                去认证
              </Link>
            ) : null}
          </div>
        ) : null}

        {closed ? (
          <p className="meta-text">该实验已关闭，不再接受新的报名。</p>
        ) : deadlinePassed ? (
          <p className="meta-text">报名已截止。</p>
        ) : null}
      </div>

      {/* 详情页引导：锚点是「可选时段」和「AI 入口」。
          线上实验没有时段（整块不渲染），Tour 会自动跳过找不到的那步，
          所以线上实验只会看到 AI 那一步、或者两步都跳过 —— 不会卡在半截。 */}
      <GuidedTour
        steps={EXPERIMENT_TOUR_STEPS}
        storageKey="partiplus:tour:experiment:v1"
        tourRequested={sp.tour === "1"}
      />

      {/* 底部固定操作条：毛玻璃只在「下方有内容滚过」的地方用（反模式 A6 的唯一例外） */}
      <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-line-soft bg-[rgba(248,247,242,.88)] backdrop-blur-xl">
        <div className="safe-bottom mx-auto flex h-16 w-full max-w-[480px] items-center gap-3 px-4">
          <div className="w-[104px] shrink-0">
            <p className="text-[10px] leading-[13px] text-ink-soft">奖励金额</p>
            <p className="num truncate text-[17px] font-semibold leading-6 text-clay">
              {rewardAmountText(experiment.rewardText)}
            </p>
            <p className="num truncate text-[11px] leading-4 text-ink-soft">
              {mine
                ? `已约 ${formatDayKey(mine.slot.startAt)} ${formatHM(mine.slot.startAt)}`
                : `${experiment.durationMin} 分钟`}
            </p>
          </div>
          <div className="flex-1">
            <BookCta
              experimentId={experiment.id}
              disabled={!eligibility.ok || openSlots.length === 0 || closed || deadlinePassed}
              disabledReason={
                closed
                  ? "实验已关闭"
                  : deadlinePassed
                    ? "报名已截止"
                    : openSlots.length === 0
                      ? "已约满，可到对话页登记候补"
                      : eligibility.ok
                        ? undefined
                        : eligibility.message
              }
              existingAppointmentId={mine?.id ?? null}
              override={finalOverride}
            />
          </div>
        </div>
      </div>
    </main>
  );
}

function Divider() {
  return <div className="h-2 bg-mist" aria-hidden />;
}

function Tag({
  children,
  tone = "grey",
}: {
  children: React.ReactNode;
  tone?: "grey" | "warn" | "verify";
}) {
  const toneClass = {
    grey: "bg-[#F4F5F2] text-ink-soft",
    warn: "bg-[#f8efdd] text-warn",
    verify: "bg-verify-tint text-verify",
  }[tone];

  return (
    <span className={cn("rounded-[3px] px-1.5 py-0.5 text-[11px] leading-4", toneClass)}>
      {children}
    </span>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-[64px] shrink-0 text-ink-soft">{label}</dt>
      <dd className="min-w-0 flex-1 text-ink">{value}</dd>
    </div>
  );
}
