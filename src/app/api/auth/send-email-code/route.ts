import { prisma } from "@/lib/prisma";
import { ok, handle } from "@/lib/http";
import { sendEmailCodeSchema } from "@/lib/domain";
import { getMailPort } from "@/adapters/mail";
import { accountRepo, makeVerifyCodeRepository } from "@/adapters/db/prisma/account-repo";
import { issueRegisterCode } from "@/application/issue-register-code";

/**
 * 邮箱验证码发送 —— **只服务注册**。
 *
 * ⚠️ purpose 固定 REGISTER，不能用 LOGIN：
 * 注册码若能通过登录校验，「注册页收到的码」就等于「任意已有账号的登录凭据」。
 *
 * ⚠️ 发码前**刻意查重并明示**「这个邮箱已注册」。这会让本接口在行为上
 * 变成一个账号存在性查询器（对着邮箱列表刷一遍即可筛出谁是本平台用户），
 * 与 `/api/auth/email-login` 刻意不泄露的做法**方向相反** —— 这是有意的取舍：
 * 让用户在填完 5 个栏位之前就知道该去登录，比藏住「某邮箱是否注册」更重要。
 * 请不要把这里"修"成统一口径。
 *
 * 具体判据在应用层 `application/issue-register-code.ts`，route 只是薄壳。
 */
const codes = makeVerifyCodeRepository(prisma as never);

export const POST = handle(async (req: Request) => {
  const body = await req.json();
  const { email } = sendEmailCodeSchema.parse(body);

  const result = await issueRegisterCode(email, {
    accounts: accountRepo,
    codes,
    mail: getMailPort(),
  });

  return ok(
    result.devCode
      ? { sent: true, channel: "mock", devCode: result.devCode }
      : { sent: true, channel: result.channel },
    result.devCode ? "验证码已发送（本地模式）" : "验证码已发送，请查收邮箱",
  );
});
