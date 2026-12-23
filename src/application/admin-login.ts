/**
 * 管理员登录用例 —— 应用层。
 *
 * 与普通登录的三点不同：
 *   1. **不接收「我是什么身份」**。管理员就是管理员，不能选，选了也没用。
 *   2. **身份不对一律同一个错误**。非 ADMIN 的账号来这里登录，返回与「没这个邮箱」完全相同
 *      的文案，否则 /admin/login 就变成了「这个邮箱是不是管理员」的查询器。
 *   3. 不做 `isFresh` 改身份那套逻辑 —— 管理员身份不能被登录动作改掉。
 */
import { ApiError } from "@/lib/http";
import type { AccountRecord, AccountRepository } from "@/domain/ports/account";
import type { VerifyPassword } from "@/domain/ports/password";
import { Role } from "@/domain/constants";

export type AdminLoginDeps = {
  accounts: AccountRepository;
  verifyPassword: VerifyPassword;
};

const INVALID = "邮箱或密码不正确";

export async function loginAsAdmin(
  input: { email: string; password: string },
  deps: AdminLoginDeps,
): Promise<AccountRecord> {
  const user = await deps.accounts.findByEmail(input.email);
  if (!user || !user.passwordHash) throw new ApiError(400, INVALID);

  const valid = await deps.verifyPassword(input.password, user.passwordHash);
  if (!valid) throw new ApiError(400, INVALID);

  if (user.role !== Role.ADMIN) throw new ApiError(400, INVALID);

  return user;
}
