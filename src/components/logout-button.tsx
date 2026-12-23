"use client";

import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";
import { toast } from "@/components/toast";
import { useState } from "react";

/**
 * 「我的」页用的**行式**退出入口。
 *
 * 主试端 /r/profile 仍然用下面那个大胶囊按钮（那边没有"唯一焦点"的约束）。
 * 被试端按规范 `.rows` / `.act-row`：导航动作做成行，危险动作只用文字色表达，
 * 不做整行红底、不做全宽大按钮 —— 否则会和信誉环抢焦点。
 */
export function LogoutRow() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  return (
    <button
      type="button"
      disabled={loading}
      onClick={async () => {
        setLoading(true);
        try {
          await postJson("/api/auth/logout");
          router.replace("/login");
        } catch (error) {
          toast(error instanceof Error ? error.message : "退出失败", "error");
          setLoading(false);
        }
      }}
      className="flex w-full items-center gap-2 px-4 py-[13px] text-left text-[13px] font-medium text-danger transition-colors active:bg-[rgba(23,27,25,0.022)]"
    >
      <span className="min-w-0 flex-1">{loading ? "正在退出…" : "退出登录"}</span>
      <ChevronRight size={16} className="shrink-0 text-ink-4" strokeWidth={2} />
    </button>
  );
}

export function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  return (
    <Button
      variant="ghost"
      size="lg"
      block
      loading={loading}
      onClick={async () => {
        setLoading(true);
        try {
          await postJson("/api/auth/logout");
          router.replace("/login");
        } catch (error) {
          toast(error instanceof Error ? error.message : "退出失败", "error");
          setLoading(false);
        }
      }}
    >
      退出登录
    </Button>
  );
}
