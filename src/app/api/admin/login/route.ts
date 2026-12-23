import { ok, handle } from "@/lib/http";
import { adminLoginSchema } from "@/lib/domain";
import {
  attachAuthCookies,
  isSecureRequest,
  signAccess,
  signRefresh,
  type SessionPayload,
} from "@/lib/auth";
import { accountRepo } from "@/adapters/db/prisma/account-repo";
import { verifyPassword } from "@/adapters/crypto/password";
import { loginAsAdmin } from "@/application/admin-login";

/**
 * 管理员入口：邮箱 + 密码 → 只认 role=ADMIN 的账号。
 *
 * 与 /api/auth/email-login 分开成一个接口，是为了让「管理员模式」
 * 在协议层就是另一条路，而不是普通登录的一个分支 —— 分支出 bug 时
 * 会把管理员放进被试端，而独立接口不可能。
 */
export const POST = handle(async (req: Request) => {
  const { email, password } = adminLoginSchema.parse(await req.json());

  const user = await loginAsAdmin({ email, password }, { accounts: accountRepo, verifyPassword });

  const payload: SessionPayload = {
    sub: user.id,
    role: user.role as SessionPayload["role"],
    name: user.name,
  };
  const [access, refresh] = await Promise.all([signAccess(payload), signRefresh(user.id)]);

  const res = ok({ id: user.id, name: user.name, role: user.role, email: user.email });
  return attachAuthCookies(res, access, refresh, isSecureRequest(req));
});
