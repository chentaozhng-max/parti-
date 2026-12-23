"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/toast";
import { postJson } from "@/lib/api-client";

/**
 * 管理员登录表单。
 *
 * 与普通登录页的两点区别（都是刻意的）：
 *   1. 没有「我是被试 / 我是主试」的选择 —— 管理员不选身份。
 *   2. 没有注册入口 —— 管理员账号只能由 `scripts/create-admin.mjs` 建。
 */
export function AdminLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!email.trim() || !password) {
      toast("邮箱和密码都要填", "error");
      return;
    }
    setLoading(true);
    try {
      await postJson<{ role: string }>("/api/admin/login", {
        email: email.trim(),
        password,
      });
      toast("已进入管理员模式");
      router.replace("/admin");
    } catch (error) {
      toast(error instanceof Error ? error.message : "登录失败", "error");
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="space-y-3">
        <Input
          type="email"
          inputMode="email"
          autoComplete="username"
          placeholder="管理员邮箱"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Input
          type="password"
          autoComplete="current-password"
          placeholder="密码"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void submit();
          }}
        />
      </div>

      <Button size="lg" block className="mt-4" onClick={submit} loading={loading}>
        进入管理员模式
      </Button>

      <p className="mt-4 text-center text-[11px] leading-5 text-ink-soft">
        <a href="/login" className="text-moss underline">
          返回普通登录
        </a>
      </p>
    </div>
  );
}
