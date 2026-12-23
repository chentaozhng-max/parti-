import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { makePageQuery } from "@/adapters/db/prisma/page-query";
import { makeSubjectTodoQuery } from "@/adapters/db/prisma/page-query-subject-todo";
import { requirePage } from "@/lib/page-auth";
import { TabBar } from "@/components/tab-bar";
import { CreditRing } from "@/components/credit-ring";
import { VerifiedBadge } from "@/components/ui/badge";
import { Rows, Row } from "@/components/rows";
import { ScrollNav } from "@/components/scroll-nav";
import { LogoutRow } from "@/components/logout-button";
import { NotificationBell } from "./reminder-entry";
import { formatDateTimeCN } from "@/lib/time";
import { makeDefaultNotificationRepository } from "@/adapters/db/prisma/notification-repo";
import { pickPendingQuestionnaires } from "@/domain/questionnaire-todo";

/**
 * 「我的」（editorial-archive 规范第 6 屏）。
 *
 * 与旧版最大的区别不是配色，是**焦点分配**：
 * 规范里这一屏只有信誉环一个视觉焦点，所有导航动作必须弱于它。
 * 所以三件事被拿掉了 —— 顶部的返回箭头（根页面不该有）、底部三颗全宽大按钮、
 * 以及一整列 20 条信誉分变动记录（那些明细在 /me/credit，放这里会把环淹没）。
 *
 * 结构：profile → scoreCard → statsRow → rowsGroup × 2 → footer。
 */

/** 环旁边的说明。文案写清"下一步会怎样"，不写空话 */
function creditHint(score: number): string {
  if (score >= 100) return "满分。按时到场会一直保持。";
  if (score >= 90) return `再按时到场 ${100 - score} 次就回满分。`;
  if (score >= 80) return "正常。未到场一次扣 2 分，并禁约 1 天。";
  if (score >= 60) return "偏低。累计 3 次未到场禁约 1 天，之后每次 7 天。";
  return "低于 60 分，可报名的实验会明显变少。";
}

export default async function MePage() {
  const session = await requirePage("SUBJECT");
  const pageQuery = makePageQuery(prisma);
  const todoQuery = makeSubjectTodoQuery(prisma);
  const now = new Date();

  // 这几件事都只依赖 session.sub（会话里已经带了用户 id），彼此没有先后关系，
  // 一次并发发出去。原来是「查资料 → 查统计 → 查未读」三段 await，
  // 云端每段都是一次往返，叠起来就是点进「我的」要等的那一下。
  // 明细列表不再查：那一屏不需要，去掉一次往返。
  const [user, counts, unread, todoCandidates, myRounds] = await Promise.all([
    pageQuery.findMeProfile(session.sub),
    pageQuery.countAppointmentsByStatus(
      session.sub,
      ["COMPLETED"],
      ["PENDING_SUBJECT_CONFIRM", "AWAITING_RESEARCHER", "CONFIRMED", "CHECKED_IN"],
    ),
    // 「我的」页顶栏铃铛的未读数，只查一个 count，不拉列表
    makeDefaultNotificationRepository().countUnread(session.sub),
    todoQuery.listQuestionnaireCandidatesForSubject(session.sub),
    todoQuery.listMyResponseRounds(session.sub),
  ]);
  if (!user) return null;

  const completed = counts.completed;
  const ongoing = counts.ongoing;
  // 「现在该填几份」由领域纯函数判（长程重复测量按轮次算，窗口没开的不算待办）
  const pendingQuestionnaires = pickPendingQuestionnaires(todoCandidates, myRounds, now).length;

  const banned = user.bannedUntil && user.bannedUntil.getTime() > now.getTime();
  // 规范：只显示学号后四位 / 学院，不展示完整号码。手机号同样打码。
  const maskedPhone = user.phone.replace(/^(\d{3})\d{4}(\d{4})$/, "$1****$2");
  const version = process.env.npm_package_version ?? "1.4.0";

  return (
    <main className="shell tabbar-space">
      <ScrollNav title="我的" right={<NotificationBell serverUnread={unread} />} />

      {/* profileHeader：头像取姓名首字，不加载外部图片（离线演示与隐私） */}
      <header className="px-5 pb-5 pt-2">
        <div className="flex items-center gap-[13px]">
          <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-ink text-[19px] font-medium text-white">
            {user.name.slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[19px] font-semibold leading-tight text-ink">{user.name}</span>
              <VerifiedBadge verified={user.studentVerified} />
            </div>
            <p className="mt-1 truncate text-[11.5px] text-ink-3">
              {user.school ?? "未填写学校"}
              {user.department ? ` · ${user.department}` : ""}
            </p>
            <p className="num mt-0.5 text-[11px] text-ink-4">{maskedPhone}</p>
          </div>
        </div>
      </header>

      {/* scoreCard：全页唯一的彩色图形，其余元素都更弱 */}
      <section className="mx-5 rounded-card bg-surface px-4 py-[15px] shadow-outline">
        <div className="flex items-center gap-3">
          <CreditRing score={user.creditScore} size={44} stroke={3.5} label={null} valueSize={12.5} />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold text-ink">信誉分</p>
            <p className="mt-0.5 text-[11px] leading-[1.5] text-ink-3">
              {creditHint(user.creditScore)}
            </p>
          </div>
          <Link
            href="/me/credit"
            className="flex shrink-0 items-center gap-0.5 text-[11.5px] font-semibold text-moss"
          >
            明细 <ChevronRight size={13} strokeWidth={2.2} />
          </Link>
        </div>
        {banned ? (
          <p className="mt-3 border-t border-line-soft pt-2.5 text-[11px] leading-[1.6] text-danger">
            因未到场被限制报名，{formatDateTimeCN(user.bannedUntil as Date)} 后解除
          </p>
        ) : null}
      </section>

      {/* statsRow：三个数字靠发丝线分隔，不给它们各自套盒子 */}
      <div className="mx-5 mt-3.5 grid grid-cols-3 divide-x divide-line-soft border-y border-line-soft">
        <Stat label="已完成" value={completed} href="/appointments?tab=done" />
        <Stat label="进行中" value={ongoing} href="/appointments?tab=active" />
        <Stat label="累计未到场" value={user.noShowCount} href="/me/credit" />
      </div>

      <section className="mx-5 mt-6">
        <h2 className="section-title mb-2">实验</h2>
        <Rows>
          <Row
            title="待填问卷"
            href="/me/questionnaires"
            tag={pendingQuestionnaires > 0 ? `${pendingQuestionnaires} 份` : undefined}
            note={pendingQuestionnaires > 0 ? undefined : "暂无待填"}
          />
          <Row
            title="我的预约"
            href="/appointments"
            note={ongoing > 0 ? `${ongoing} 个进行中` : undefined}
          />
        </Rows>
      </section>

      <section className="mx-5 mt-5">
        <h2 className="section-title mb-2">账号与设置</h2>
        <Rows>
          <Row
            title="学生认证"
            href="/me/verify"
            note={user.studentVerified ? "已认证" : undefined}
            tag={user.studentVerified ? undefined : "去认证"}
          />
          <Row title="信誉分明细" href="/me/credit" />
          {/* 教程只自动弹一次，之后靠这个入口重看（和主试端 /r/profile 一致） */}
          <Row title="新手引导" href="/?tour=1" note="重看一遍" />
          <LogoutRow />
        </Rows>
      </section>

      {/* footerLinks + version。仓库里没有协议页，就不放假链接 */}
      <footer className="mx-5 mt-7 text-center">
        <p className="text-[10.5px] text-ink-4">
          parti+ <span className="num">{version}</span> · 心理学实验招募与预约平台
        </p>
        <p className="mt-1 text-[10px] text-ink-4">账号数据仅用于实验招募与预约</p>
      </footer>

      <TabBar role="SUBJECT" />
    </main>
  );
}

function Stat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link
      href={href}
      aria-label={`${label} ${value}，点击查看`}
      className="block py-[15px] text-center transition-colors active:bg-[rgba(23,27,25,0.022)]"
    >
      <p className="num text-[17px] font-semibold leading-none tracking-[-0.02em] text-ink">
        {value}
      </p>
      <p className="mt-1 text-[10.5px] text-ink-3">{label}</p>
    </Link>
  );
}
