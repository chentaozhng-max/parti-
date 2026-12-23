"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/toast";
import { postJson } from "@/lib/api-client";
import { homeFor } from "@/lib/home";
import { EmailAuthForm } from "./email-auth-form";

// 演示账号清单已搬到 `src/domain/demo-accounts.ts`，只有管理员模式（/admin）才读。
// 放在这里等于向所有打开登录页的人公开 6 个可登录账号 —— 不要搬回来。

export function LoginForm() {
  const router = useRouter();
  const [role, setRole] = useState<"SUBJECT" | "RESEARCHER">("SUBJECT");
  const [channel, setChannel] = useState<"email" | "phone">("email");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  async function sendCode() {
    if (!/^1\d{10}$/.test(phone)) {
      toast("先填 11 位手机号", "error");
      return;
    }
    setSending(true);
    try {
      await postJson<{ sent: boolean }>("/api/auth/send-code", { phone });
      setCode("123456");
      setHint("开发环境验证码固定为 123456，已自动填入");
      toast("验证码已发送");
    } catch (error) {
      toast(error instanceof Error ? error.message : "发送失败", "error");
    } finally {
      setSending(false);
    }
  }

  async function login() {
    if (!/^1\d{10}$/.test(phone)) {
      toast("手机号格式不对", "error");
      return;
    }
    setLoading(true);
    try {
      const data = await postJson<{ role: string; profileCompleted: boolean }>(
        "/api/auth/login",
        { phone, code, role },
      );
      if (!data.profileCompleted) router.replace("/onboarding");
      else router.replace(homeFor(data.role));
    } catch (error) {
      toast(error instanceof Error ? error.message : "登录失败", "error");
      setLoading(false);
    }
  }

  return (
    <main className="shell min-h-dvh px-5 pb-10 pt-16">
      <div className="flex items-end gap-2">
        <h1 className="text-[34px] font-semibold leading-none tracking-[-0.02em] text-moss-deep">
          parti<span className="text-verify">+</span>
        </h1>
      </div>
      <p className="mt-3 max-w-[20em] text-[14px] leading-6 text-ink-soft">
        心理学实验的报名与排期
      </p>

      {/* 角色插画：一眼看出"你现在是哪种身份" */}
      <div className="mt-6 flex justify-center">
        <div className="h-[148px] w-[148px] overflow-hidden rounded-full bg-mist">
          <img
            src={role === "SUBJECT" ? "/illustrations/subject.png" : "/illustrations/researcher.png"}
            alt={role === "SUBJECT" ? "被试形象" : "主试形象"}
            width={148}
            height={148}
            className="h-full w-full object-cover object-[50%_12%]"
          />
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-4 flex justify-center">
          <div className="inline-flex rounded-pill border border-line bg-surface p-0.5">
          {(["SUBJECT", "RESEARCHER"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`h-8 rounded-pill px-4 text-[13px] transition-colors ${
                role === r ? "bg-moss text-white" : "text-ink-soft"
              }`}
            >
              {r === "SUBJECT" ? "我是被试" : "我是主试"}
            </button>
          ))}
          </div>
        </div>
        <p className="mb-3 -mt-2 text-center text-[11px] text-ink-soft">
          {role === "SUBJECT"
            ? "报名实验 · 查看预约 · 到点签到"
            : "发布实验 · 开放时段 · 确认报名"}
        </p>

        {channel === "email" ? (
          <EmailAuthForm role={role} onSwitchToPhone={() => setChannel("phone")} />
        ) : (
          <>
            <div className="space-y-3">
              <Input
                inputMode="numeric"
                autoComplete="tel"
                placeholder="手机号"
                maxLength={11}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
              />
              <div className="flex gap-2">
                <Input
                  inputMode="numeric"
                  placeholder="6 位验证码"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void login();
                  }}
                />
                <Button variant="outline" size="lg" onClick={() => sendCode()} loading={sending} className="shrink-0">
                  获取验证码
                </Button>
              </div>
            </div>

            {hint ? <p className="mt-2 text-[11px] text-moss">{hint}</p> : null}

            <Button size="lg" block className="mt-4" onClick={login} loading={loading}>
              登录
            </Button>

            <p className="mt-3 text-center text-[11px] leading-5 text-ink-soft">
              <button type="button" onClick={() => setChannel("email")} className="text-moss underline">
                改用邮箱登录 / 注册
              </button>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
