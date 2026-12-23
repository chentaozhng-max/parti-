"use client";

import { Bell } from "lucide-react";
import { NavIconLink } from "@/components/scroll-nav";
import { useUnreadStore } from "@/lib/unread-store";

/**
 * 「我的」页顶栏的消息入口（规范 `.nav` root 变体右侧动作 + `.dot-badge`）。
 *
 * 以前这是一个全宽大胶囊按钮「提醒（7 条未读）」，摆在页面底部。
 * 改成顶栏里一个 36×36 的铃铛 + 7px 黏土色圆点：
 *   - 页面上唯一的焦点应该是信誉环，一个大按钮会把它抢走（规范 .rows 的规则）；
 *   - 规范明确说角标用圆点、**不做数字角标**，未读数量留给 /me/notifications 页面。
 *
 * 仍然是 client 组件：NotificationWatch 每 30 秒更新一次未读数，
 * store 里有值就用 store，没有才回落到服务端首屏给的值，避免"tab 红点已亮、铃铛没亮"。
 */
export function NotificationBell({ serverUnread }: { serverUnread: number }) {
  const storeUnread = useUnreadStore((s) => s.unread);
  const unread = storeUnread ?? serverUnread;

  return (
    <NavIconLink
      href="/me/notifications"
      label={unread > 0 ? `提醒，${unread} 条未读` : "提醒"}
      badge={unread > 0}
    >
      <Bell size={20} strokeWidth={1.8} />
    </NavIconLink>
  );
}
