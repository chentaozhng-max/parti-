/**
 * 邮件端口装配 —— 按环境选实现。
 *
 * 优先级：
 *   1. 拿到 Resend key（环境变量 → 回落到 .secrets/resend.key）→ Resend（生产 / 演示）
 *   2. 配了 SMTP_HOST + SMTP_USER → 尚未实现投递，走 mock 但明确告警
 *   3. 都没有 → mock：验证码打到控制台 + mock-email.log
 *
 * 调用方只拿 `MailPort`，不知道背后是谁。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { MailKind, MailPort, MailResult } from "@/domain/ports/mail";
import { makeResendMailPort } from "./resend";

/**
 * 读 key：环境变量优先，其次 `.secrets/resend.key`。
 *
 * 让 key 只存在一处（文件），不必把它复制进 `.env` —— 少一份复制就少一次
 * 泄露面，也少一次「改了 env 忘了改文件」的不一致。读不到就返回空串，
 * 由上层退回 mock，本地无 key 也能跑。
 */
function resolveResendKey(): string {
  const fromEnv = process.env.RESEND_API_KEY?.trim();
  if (fromEnv) return fromEnv;

  for (const rel of [".secrets/resend.key", "../.secrets/resend.key"]) {
    try {
      const raw = readFileSync(path.join(process.cwd(), rel), "utf8").trim();
      if (raw) return raw;
    } catch {
      // 文件不存在是常态，继续尝试下一个位置
    }
  }
  return "";
}

/** 本地开发用：不真发信，打到控制台并追加日志文件 */
function makeMockMailPort(): MailPort {
  return {
    configured() {
      return false;
    },
    async sendVerifyCode(to: string, code: string, kind: MailKind): Promise<MailResult> {
      const label =
        kind === "EDU_EMAIL_CODE"
          ? "教育邮箱验证码"
          : kind === "REGISTER_CODE"
            ? "注册验证码"
            : "登录验证码";
      console.log(`[mail-mock] ${label} → ${to} : ${code}`);
      try {
        // 不用 "node:" 前缀：Turbopack 在 Windows 上给动态导入的外部模块
        // 生成 chunk 文件时直接拿模块路径当文件名，冒号在 NTFS 非法（os error 123）。
        // 无前缀写法在 Node 里完全等价。
        const { appendFile } = await import("fs/promises");
        const path = await import("path");
        const line = `[${new Date().toISOString()}] ${kind} to=${to} code=${code}\n`;
        await appendFile(path.join(process.cwd(), "mock-email.log"), line, "utf8");
      } catch (error) {
        console.warn("[mail-mock] 写入 mock-email.log 失败", error);
      }
      return { delivered: false, provider: "mock" };
    },
  };
}

let cached: MailPort | null = null;

export function getMailPort(): MailPort {
  if (cached) return cached;

  const resendKey = resolveResendKey();
  if (resendKey) {
    cached = makeResendMailPort({ apiKey: resendKey, from: process.env.MAIL_FROM });
    return cached;
  }

  if (process.env.SMTP_HOST && process.env.SMTP_USER) {
    console.warn("[mail] SMTP 已配置但投递未实现，降级为 mock");
  }

  cached = makeMockMailPort();
  return cached;
}

/** 测试用：清掉缓存，让下一次 getMailPort() 重新按环境变量决定 */
export function resetMailPort() {
  cached = null;
}
