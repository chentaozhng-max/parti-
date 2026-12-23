"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";

export function SearchBar({ initial }: { initial: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [value, setValue] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setValue(initial);
  }, [initial]);

  function commit(next: string) {
    const query = new URLSearchParams(params.toString());
    if (next.trim()) query.set("keyword", next.trim());
    else query.delete("keyword");
    router.replace(`/?${query.toString()}`, { scroll: false });
  }

  // 原来是冷灰 #F5F6F7 的全圆胶囊（旧规格书的写法），
  // 在暖纸底 + 文件页结构里像贴上去的一块塑料。
  // 改成白底 + 发丝线 + 12px 连续圆角，和下面的文件页是同一种材质。
  return (
    <div className="relative" data-tour="search">
      <Search
        size={16}
        strokeWidth={1.9}
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3"
      />
      <input
        value={value}
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => commit(next), 320);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(value);
        }}
        placeholder="搜实验名称、地点"
        className="h-11 w-full rounded-inner border border-line bg-surface pl-9 pr-3 text-[14px] text-ink outline-none placeholder:text-ink-4 focus:border-line-strong focus:ring-1 focus:ring-[rgba(43,90,74,0.16)]"
        aria-label="搜索实验"
      />
    </div>
  );
}
