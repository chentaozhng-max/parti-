/**
 * 邮件端口 —— 领域层对「怎么发信」的唯一认知。
 *
 * 领域层只知道「发一封带验证码的信给某人，可能成功也可能失败」。
 * 背后是 Resend、SMTP 还是只打控制台的 mock，一概不知道。
 *
 * 依赖方向：application/ → domain/ports/ ← adapters/mail/
 */

export type MailKind = "REGISTER_CODE" | "LOGIN_CODE" | "EDU_EMAIL_CODE";

export type MailResult =
  /** 真投递成功（provider 标注走哪个通道，便于日志排查） */
  | { delivered: true; provider: "resend" | "smtp"; id?: string }
  /** 没真发：本地 mock，验证码打到控制台。调用方可以放心把码回给前端 */
  | { delivered: false; provider: "mock" }
  /** 尝试发但失败 */
  | { delivered: false; provider: "failed"; error: string };

export interface MailPort {
  /** 是否配置了真投递能力（决定「发不出去时能不能降级」） */
  configured(): boolean;

  sendVerifyCode(to: string, code: string, kind: MailKind): Promise<MailResult>;
}
