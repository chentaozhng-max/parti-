"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * 根页面的顶栏（规范 `.nav` 的 root 变体）。
 *
 * 两个要点：
 * 1. **不放返回箭头**。根页面放返回箭头会让人误以为自己在一级页下面（反模式 A9）。
 * 2. 标题平时是隐形的，滚过 16px 才浮现。页面顶部已经有一个大标题（宋体 displayTitle），
 *    顶栏再常驻一个同样内容的标题就成了重复；滚动后大标题离开视口，
 *    小标题补上来属于"内容升格"，不是新增信息。
 *
 * 阈值必须是 16 而不是 0：贴 0 会出现"手一抖就闪一下"。
 * 底色和发丝线是**常驻**的（用户反馈顶栏存在感太弱）：纸色半透明 +
 * 高饱和毛玻璃从第 0px 就在，内容从顶栏下透出；只有居中小标题保留
 * 「滚过 16px 才浮现」，避免和页面顶部的大标题重复。
 * 底色先给实色 rgba，不支持 backdrop-filter 的浏览器只是少了点通透，
 * 不会变成透明。
 */
export function ScrollNav({ title, right }: { title: string; right?: React.ReactNode }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll(); // 刷新后可能停在中间，先同步一次
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="sticky top-0 z-30 flex h-[46px] items-center border-b border-line bg-[rgba(241,239,232,0.86)] px-3 backdrop-blur-xl backdrop-saturate-150">
      <h1
        className={cn(
          "pointer-events-none absolute inset-x-0 text-center text-[15px] font-semibold text-ink transition-all duration-200",
          scrolled ? "translate-y-0 opacity-100" : "translate-y-[3px] opacity-0",
        )}
      >
        {title}
      </h1>
      <div className="relative z-10 ml-auto flex items-center gap-1">{right}</div>
    </header>
  );
}

/** 顶栏右侧的图标按钮（36×36，规范 .nav 的 iconButton） */
export function NavIconLink({
  href,
  label,
  badge,
  children,
}: {
  href: string;
  label: string;
  badge?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="relative flex h-9 w-9 items-center justify-center rounded-full text-ink-soft transition-colors active:bg-[rgba(23,27,25,0.05)]"
    >
      {children}
      {badge ? (
        <span
          aria-hidden
          className="absolute right-[7px] top-[7px] h-[7px] w-[7px] rounded-full bg-clay ring-[1.5px] ring-paper"
        />
      ) : null}
    </Link>
  );
}
