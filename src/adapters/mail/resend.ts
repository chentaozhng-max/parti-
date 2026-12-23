/**
 * Resend 适配器 —— MailPort 的一个实现。
 *
 * 只用原生 fetch 调 HTTP API，不引官方 SDK：
 * SDK 只是把这一次 POST 包了一层，换来的是一份要跟版本走的依赖
 * + 一次 npm install 的风险（本仓库踩过「残废 node_modules」的坑）。
 */
import type { MailKind, MailPort, MailResult } from "@/domain/ports/mail";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/** 发件人。Resend 要求 `Name <addr@已验证域名>` 格式。 */
const FROM_NAME = "parti+";
const DEFAULT_FROM = `${FROM_NAME} <no-reply@partiplus.cn>`;

const SUBJECT_OF: Record<MailKind, string> = {
  REGISTER_CODE: `【${FROM_NAME}】注册验证码`,
  LOGIN_CODE: `【${FROM_NAME}】登录验证码`,
  EDU_EMAIL_CODE: `【${FROM_NAME}】学生邮箱验证码`,
};

export type ResendOptions = {
  apiKey: string;
  from?: string;
  /** 便于测试注入；默认用全局 fetch */
  fetchImpl?: typeof fetch;
};

export function makeResendMailPort(opts: ResendOptions): MailPort {
  const doFetch = opts.fetchImpl ?? fetch;

  return {
    configured() {
      return opts.apiKey.trim().length > 0;
    },

    async sendVerifyCode(to: string, code: string, kind: MailKind): Promise<MailResult> {
      const from = opts.from?.trim() || DEFAULT_FROM;
      const subject = `${SUBJECT_OF[kind] || SUBJECT_OF.LOGIN_CODE} ${code}`;
      const text = [
        `你的验证码是 ${code}，5 分钟内有效。`,
        "",
        "如果不是你本人操作，忽略这封邮件即可。",
        "",
        `—— ${FROM_NAME}`,
      ].join("\n");

      // 邮件客户端里纯文本会被折叠；附一份最简 HTML（不引样式表/外链，降低进垃圾箱概率）
      const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111;line-height:1.6">
<p>你的验证码是：</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:600;margin:16px 0">${code}</p>
<p>5 分钟内有效。</p>
<p style="color:#888;font-size:13px">如果不是你本人操作，忽略这封邮件即可。</p>
<p style="color:#888;font-size:13px">—— ${FROM_NAME}</p>
</body></html>`;

      try {
        const res = await doFetch(RESEND_ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opts.apiKey.trim()}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ from, to: [to], subject, text, html }),
        });

        const raw = await res.text();
        if (!res.ok) {
          console.error(`[mail] Resend 发信失败 ${res.status}: ${raw}`);
          return { delivered: false, provider: "failed", error: `${res.status} ${raw}`.slice(0, 300) };
        }

        let id = "";
        try {
          id = (JSON.parse(raw) as { id?: string }).id ?? "";
        } catch {
          /* 返回体不是 JSON 也不影响「已发出」这个事实 */
        }
        console.log(`[mail] Resend 已发送 to=${to} id=${id || "(no id)"}`);
        return { delivered: true, provider: "resend", id };
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.error(`[mail] Resend 请求异常: ${msg}`);
        return { delivered: false, provider: "failed", error: msg.slice(0, 300) };
      }
    },
  };
}
