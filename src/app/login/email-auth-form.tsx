"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/toast";
import { postJson } from "@/lib/api-client";
import { homeFor } from "@/lib/home";

/**
 * 邮箱 + 密码的登录 / 注册表单。
 *
 * 单独成文件而不是塞进 login-form.tsx 的理由：
 * 手机号走「验证码」，邮箱走「密码」，两者的状态机、错误文案、提交接口完全不同，
 * 混在一个组件里会出现大量 `if (mode === ...)` 分支，改一处容易碰坏另一处。
 * 只在 login-form 顶部放一个切换。
 *
 * 注册与登录共用一个表单，靠 `tab` 区分。**两个模式的栏位不对称**，这是有意的：
 *   登录：邮箱 + 密码（二二定「登录严格用密码」，邮箱通道不提供验证码登录）
 *   注册：邮箱 + 验证码 + 密码 + 确认密码 + 昵称（可选）
 *
 * 注册需要验证码，是因为注册口谁都能调，不校验就等于能批量造号。
 * 代价是发信故障时注册不通 —— 已由需求方接受。
 *
 * 「确认密码」只在前端比对，不进 API：它防的是手滑，不是攻击。
 */
type Tab = "login" | "register";

const RESEND_SECONDS = 60;

export function EmailAuthForm({
  role,
  onSwitchToPhone,
}: {
  role: "SUBJECT" | "RESEARCHER";
  onSwitchToPhone: () => void;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("login");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  function startCountdown() {
    setCountdown(RESEND_SECONDS);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setCountdown((n) => {
        if (n <= 1) {
          if (timer.current) clearInterval(timer.current);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
  }

  function switchTab(t: Tab) {
    setTab(t);
    setCode("");
    setConfirm("");
    setHint(null);
  }

  async function sendCode() {
    const mail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      toast("先填正确的邮箱", "error");
      return;
    }
    setSending(true);
    try {
      const data = await postJson<{ sent: boolean; channel: string; devCode?: string }>(
        "/api/auth/send-email-code",
        { email: mail },
      );
      startCountdown();
      if (data.devCode) {
        setCode(data.devCode);
        setHint(`本地未配发信服务，验证码已自动填入（${data.devCode}）`);
      } else {
        setHint(`验证码已发送到 ${mail}，5 分钟内有效`);
      }
      toast("验证码已发送");
    } catch (error) {
      toast(error instanceof Error ? error.message : "发送失败", "error");
    } finally {
      setSending(false);
    }
  }

  function go(data: { role: string; profileCompleted: boolean }) {
    if (!data.profileCompleted) router.replace("/onboarding");
    else router.replace(homeFor(data.role));
  }

  async function submit() {
    const mail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      toast("邮箱格式不正确", "error");
      return;
    }

    if (tab === "register") {
      if (!/^\d{6}$/.test(code.trim())) {
        toast("请填写 6 位验证码", "error");
        return;
      }
      if (password.length < 8) {
        toast("密码至少 8 位", "error");
        return;
      }
      if (password !== confirm) {
        toast("两次输入的密码不一致", "error");
        return;
      }
    } else if (password.length < 1) {
      toast("请输入密码", "error");
      return;
    }

    setLoading(true);
    try {
      const data =
        tab === "register"
          ? await postJson<{ role: string; profileCompleted: boolean }>("/api/auth/register", {
              email: mail,
              code: code.trim(),
              password,
              name: name.trim() || undefined,
              role,
            })
          : await postJson<{ role: string; profileCompleted: boolean }>("/api/auth/email-login", {
              email: mail,
              password,
              role,
            });
      toast(tab === "register" ? "注册成功" : "登录成功");
      go(data);
    } catch (error) {
      toast(error instanceof Error ? error.message : "操作失败", "error");
      setLoading(false);
    }
  }

  const isRegister = tab === "register";

  return (
    <div>
      <div className="mb-4 flex justify-center">
        <div className="inline-flex rounded-pill border border-line bg-surface p-0.5">
          {(["login", "register"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => switchTab(t)}
              className={`h-8 rounded-pill px-4 text-[13px] transition-colors ${
                tab === t ? "bg-moss text-white" : "text-ink-soft"
              }`}
            >
              {t === "login" ? "登录" : "注册"}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <Input
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="邮箱"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        {isRegister ? (
          <div className="flex gap-2">
            <Input
              inputMode="numeric"
              placeholder="6 位验证码"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="flex-1"
            />
            <Button
              type="button"
              variant="outline"
              onClick={sendCode}
              loading={sending}
              disabled={countdown > 0}
              className="shrink-0 whitespace-nowrap"
            >
              {countdown > 0 ? `${countdown}s` : "获取验证码"}
            </Button>
          </div>
        ) : null}

        <Input
          type="password"
          autoComplete={isRegister ? "new-password" : "current-password"}
          placeholder={isRegister ? "设置密码（至少 8 位）" : "密码"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (!isRegister && e.key === "Enter") void submit();
          }}
        />

        {isRegister ? (
          <>
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="确认密码"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <Input
              placeholder="昵称（可不填，默认用邮箱前缀）"
              maxLength={20}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void submit();
              }}
            />
          </>
        ) : null}
      </div>

      {hint ? <p className="mt-2 text-[11px] leading-5 text-ink-soft">{hint}</p> : null}

      <Button
        size="lg"
        block
        className="mt-4"
        onClick={submit}
        loading={loading}
        disabled={isRegister && confirm.length > 0 && password !== confirm}
      >
        {isRegister ? "注册并登录" : "登录"}
      </Button>

      <p className="mt-3 text-center text-[11px] leading-5 text-ink-soft">
        用邮箱注册后，可在「我的」里补填手机号
        <br />
        <button type="button" onClick={onSwitchToPhone} className="text-moss underline">
          改用手机号验证码登录
        </button>
      </p>
    </div>
  );
}
