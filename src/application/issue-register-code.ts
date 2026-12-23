/**
 * 发注册验证码 —— 应用层。
 *
 * 判据顺序（每一步都是「先拒再做」，别先发了信再发现不该发）：
 *   1. **邮箱已注册则直接拒**（409）。这是刻意做的、与登录口相反的取舍：
 *      让人在填完 5 个栏位之前就知道该去登录。副作用是本接口在行为上
 *      变成了账号存在性查询器 —— 已知并接受。
 *   2. 60 秒冷却（防被当成发信炮台，Resend 免费版 100 封/天）
 *   3. 发信；失败则把刚落库的码作废，避免留下一条用户永远收不到的「有效码」
 *
 * 用途固定 REGISTER：注册码不能用于登录，登录码也不能用于注册。
 */
import { ApiError } from "@/lib/http";
import type { MailPort } from "@/domain/ports/mail";
import type { AccountRepository, VerifyCodeRepository } from "@/domain/ports/account";

const RESEND_COOLDOWN_MS = 60 * 1000;
const CODE_TTL_MS = 5 * 60 * 1000;

export type IssueRegisterCodeDeps = {
  accounts: AccountRepository;
  codes: VerifyCodeRepository;
  mail: MailPort;
  /** 便于测试注入固定码 */
  randomCode?: () => string;
};

export type IssueRegisterCodeResult = {
  channel: string;
  /** 只在没真投递（本地 mock）时给：真投递还回码等于把验证码公开 */
  devCode?: string;
};

export async function issueRegisterCode(
  email: string,
  deps: IssueRegisterCodeDeps,
): Promise<IssueRegisterCodeResult> {
  if (await deps.accounts.findByEmail(email)) {
    throw new ApiError(409, "这个邮箱已经注册过了，请直接登录");
  }

  const recent = await deps.codes.latestUnconsumed(email, "REGISTER");
  if (recent && Date.now() - recent.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    const wait = Math.ceil(
      (RESEND_COOLDOWN_MS - (Date.now() - recent.createdAt.getTime())) / 1000,
    );
    throw new ApiError(429, `发送太频繁，请 ${wait} 秒后再试`);
  }

  const code = (deps.randomCode ?? randomCode)();
  const issuedId = await deps.codes.issue({
    target: email,
    purpose: "REGISTER",
    code,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });

  const result = await deps.mail.sendVerifyCode(email, code, "REGISTER_CODE");

  if (result.provider === "failed") {
    // 没发出去就作废，避免留下一条用户永远收不到的「有效码」
    if (issuedId) await deps.codes.discard(issuedId);
    throw new ApiError(502, "验证码发送失败，请稍后重试");
  }

  if (!result.delivered) {
    return { channel: "mock", devCode: code };
  }
  return { channel: result.provider };
}

function randomCode() {
  return String(
    Math.floor(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)),
  );
}
