import { ok, handle } from "@/lib/http";
import { emailLoginSchema, roleLabel } from "@/lib/domain";
import {
  attachAuthCookies,
  isSecureRequest,
  signAccess,
  signRefresh,
  type SessionPayload,
} from "@/lib/auth";
import { accountRepo } from "@/adapters/db/prisma/account-repo";
import { verifyPassword } from "@/adapters/crypto/password";
import { loginWithEmail } from "@/application/login-account";

/**
 * 邮箱 + 密码登录。route 只做「解析 → 调用用例 → 写 cookie」。
 */
export const POST = handle(async (req: Request) => {
  const body = await req.json();
  const { email, password, role } = emailLoginSchema.parse(body);

  const user = await loginWithEmail(
    { email, password, role },
    {
      accounts: accountRepo,
      verifyPassword,
      roleLabel: (r) => roleLabel[r as "SUBJECT" | "RESEARCHER"] ?? r,
    },
  );

  const payload: SessionPayload = {
    sub: user.id,
    role: user.role as SessionPayload["role"],
    name: user.name,
  };
  const [access, refresh] = await Promise.all([signAccess(payload), signRefresh(user.id)]);

  const res = ok({
    id: user.id,
    name: user.name,
    role: user.role,
    email: user.email,
    studentVerified: user.studentVerified,
    profileCompleted: user.profileCompleted,
    creditScore: user.creditScore,
  });
  return attachAuthCookies(res, access, refresh, isSecureRequest(req));
});
