"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/toast";
import { postJson } from "@/lib/api-client";
import type { DemoAccount } from "@/domain/demo-accounts";

/**
 * 演示账号列表 + 一键切换身份。
 *
 * 切换 = 调 /api/admin/impersonate 让服务端为目标用户签一份正常 cookie。
 * **切换后本浏览器就不再是管理员了**（这是 A 方案的代价，页面上明写了），
 * 想回管理员模式需重新用管理员密码登录 /admin/login。
 */
export function DemoSwitcher({ accounts }: { accounts: DemoAccount[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function impersonate(a: DemoAccount) {
    setBusy(a.phone);
    try {
      const data = await postJson<{ role: string }>("/api/admin/impersonate", { phone: a.phone });
      toast(`已切换成 ${a.name}`);
      router.replace(data.role === "RESEARCHER" ? "/r/experiments" : "/");
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "切换失败", "error");
      setBusy(null);
    }
  }

  const groups: { role: "SUBJECT" | "RESEARCHER"; title: string; hint: string }[] = [
    { role: "SUBJECT", title: "被试端", hint: "报名实验 · 查看预约 · 到点签到" },
    { role: "RESEARCHER", title: "主试端", hint: "发布实验 · 开放时段 · 确认报名" },
  ];

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.role}>
          <p className="section-title mb-1">{g.title}</p>
          <p className="mb-2 text-[11px] text-ink-soft">{g.hint}</p>
          <div className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {accounts
              .filter((a) => a.role === g.role)
              .map((a) => (
                <button
                  key={a.phone}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void impersonate(a)}
                  className="flex w-full items-center justify-between px-3.5 py-3 text-left active:bg-mist disabled:opacity-50"
                >
                  <span className="min-w-0">
                    <span className="text-[14px] font-medium text-ink">{a.name}</span>
                    <span className="num ml-2 text-[12px] text-ink-soft">{a.phone}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-ink-soft">{a.note}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-moss">
                    {busy === a.phone ? "切换中…" : "切换"}
                  </span>
                </button>
              ))}
          </div>
        </section>
      ))}

      <p className="rounded-card border border-line bg-mist px-3.5 py-3 text-[11px] leading-5 text-ink-soft">
        切换后这个浏览器就变成该账号了，回不到管理员模式。
        需要再切换别人，用管理员账号密码重新登录 <span className="num">/admin/login</span>。
      </p>
    </div>
  );
}
