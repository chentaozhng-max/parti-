import { ok, handle } from "@/lib/http";
import { emailRegisterSchema, roleLabel } from "@/lib/domain";
import {
  attachAuthCookies,
  isSecureRequest,
  signAccess,
  signRefresh,
  type SessionPayload,
} from "@/lib/auth";
import { accountRepo, verifyCodeRepo } from "@/adapters/db/prisma/account-repo";
import { hashPassword } from "@/adapters/crypto/password";
import { registerWithEmail } from "@/application/register-account";

/**
 * 邮箱 + 密码注册（需邮箱验证码）。route 只做「解析 → 调用用例 → 写 cookie」。
 */
export const POST = handle(async (req: Request) => {
  const body = await req.json();
  const { email, code, password, name, role } = emailRegisterSchema.parse(body);

  const user = await registerWithEmail(
    { email, code, password, name, role },
    {
      accounts: accountRepo,
      codes: verifyCodeRepo,
      hashPassword,
    },
  );

  const payload: SessionPayload = {
    sub: user.id,
    role: user.role as SessionPayload["role"],
    name: user.name,
  };
  const [access, refresh] = await Promise.all([signAccess(payload), signRefresh(user.id)]);

  const res = ok(
    {
      id: user.id,
      name: user.name,
      role: user.role,
      email: user.email,
      studentVerified: user.studentVerified,
      profileCompleted: user.profileCompleted,
      creditScore: user.creditScore,
    },
    "注册成功",
  );
  return attachAuthCookies(res, access, refresh, isSecureRequest(req));
});
