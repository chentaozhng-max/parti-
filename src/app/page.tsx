import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { requirePage } from "@/lib/page-auth";
import { listExperimentCards } from "@/server/experiments";
import { ExperimentCardSkeleton, EmptyState } from "@/components/experiment-card";
import { ExpRow } from "@/components/exp-row";
import { TabBar } from "@/components/tab-bar";
import { ProfileLink } from "@/components/profile-link";
import { SearchBar } from "./search-bar";
import { FilterChips } from "./filter-chips";
import { GuidedTour } from "@/components/guided-tour";
import { HOME_TOUR_STEPS } from "./tour-steps";
import { CheckCircle2 } from "lucide-react";
import { startOfShanghaiDay } from "@/lib/time";

type Search = {
  keyword?: string;
  duration?: string;
  reward?: string;
  date?: string;
  onlyEligible?: string;
  tour?: string;
};

function resolveDate(value: string | undefined, now: Date) {
  if (value !== "today" && value !== "tomorrow") return undefined;
  const base = startOfShanghaiDay(now);
  const offset = value === "tomorrow" ? 1 : 0;
  return new Date(base.getTime() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  await requirePage("SUBJECT");
  const sp = await searchParams;
  const user = await currentUser();
  if (user && !user.profileCompleted) redirect("/onboarding");
  const now = new Date();

  const cards = await listExperimentCards({
    viewer: user
      ? {
          id: user.id,
          creditScore: user.creditScore,
          studentVerified: user.studentVerified,
          bannedUntil: user.bannedUntil,
        }
      : null,
    keyword: sp.keyword,
    duration: sp.duration,
    reward: sp.reward,
    date: resolveDate(sp.date, now),
    onlyEligible: sp.onlyEligible === "true",
    now,
  });

  const banned = user?.bannedUntil && user.bannedUntil.getTime() > now.getTime();
  const eligibleCount = cards.filter((c) => c.eligibility.ok).length;

  return (
    <main className="shell tabbar-space">
      {/* 根页面不放返回箭头：放了会让人误以为自己在一级页下面（反模式 A9） */}
      <div className="flex items-center justify-end gap-1 px-5 pb-1 pt-3">
        <ProfileLink role="SUBJECT" />
      </div>

      <header className="px-5 pb-[18px] pt-1.5">
        <p className="eyebrow">被试 · 招募中</p>
        <h1 className="display-title mt-[9px]">找实验</h1>
        <p className="meta-text mt-2">
          本周 <span className="num text-ink-soft">{cards.length}</span> 个在招，其中{" "}
          <span className="num text-moss">{eligibleCount}</span> 个你符合条件
        </p>
      </header>

      <div className="sticky top-0 z-30 bg-paper px-5 pb-2 pt-2">
        <Suspense fallback={<div className="h-11 rounded-pill bg-mist" />}>
          <SearchBar initial={sp.keyword ?? ""} />
        </Suspense>
        <div className="mt-2">
          <Suspense fallback={null}>
            <FilterChips />
          </Suspense>
        </div>
      </div>

      {/* data-tour 挂在这一整块上而不是卡片容器：没有实验时会渲染空状态，
          卡片容器不存在会让「列表」这一步被 Tour 跳过 */}
      <div className="px-5 pt-3" data-tour="list">
        {banned ? (
          <div className="mb-3 rounded-inner bg-danger-tint px-3 py-2 text-[12px] leading-5 text-danger">
            因未到场被限制报名，解禁后可继续预约。
          </div>
        ) : null}

        {user && !user.studentVerified ? (
          <Link
            href="/me/verify"
            className="mb-3 flex items-center justify-between rounded-inner bg-verify-tint px-3 py-2 text-[12px] text-verify"
          >
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={14} strokeWidth={2} />
              完成学生认证后可以报名全部实验
            </span>
            <span className="shrink-0 text-[11px] underline">去认证</span>
          </Link>
        ) : null}

        {cards.length === 0 ? (
          <div className="pt-6">
            <EmptyState
              title="这个条件下还没有实验"
              description="换个筛选条件看看，或者把搜索框清空。新的实验通常在工作日下午发布。"
            />
          </div>
        ) : (
          <>
            {/* 一组实验共用一张白纸，行间只隔发丝线 —— 不是四张各自带阴影的卡片 */}
            <div className="file-sheet">
              {cards.map((card) => (
                <ExpRow key={card.id} card={card} />
              ))}
            </div>
            <p className="meta-text pb-2 pt-3 text-center">以上为全部在招实验</p>
          </>
        )}
      </div>

      {/* 新手引导：只被客户端组件挂载，锚点都在上面这个服务端渲染的结构里。
          `?tour=1` 进来强制弹一次（「我的」里的重看入口），否则 localStorage 判首次 */}
      <GuidedTour
        steps={HOME_TOUR_STEPS}
        storageKey="partiplus:tour:subject:v1"
        tourRequested={sp.tour === "1"}
      />

      <TabBar role="SUBJECT" />
    </main>
  );
}

