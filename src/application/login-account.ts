/**
 * 邮箱密码登录用例 —— 应用层。
 *
 * 两条不变式：
 *   1. 「账号不存在」和「密码错误」对外文案必须一样，否则接口变账号枚举器。
 *   2. 选的身份与账号身份冲突时，只有「空账号」才允许改过去（与手机号登录同一条判据）。
 */
import { ApiError } from "@/lib/http";
import type { AccountRecord, AccountRepository } from "@/domain/ports/account";
import type { VerifyPassword } from "@/domain/ports/password";

export type EmailLoginInput = {
  email: string;
  password: string;
  role?: string;
};

export type EmailLoginDeps = {
  accounts: AccountRepository;
  verifyPassword: VerifyPassword;
  roleLabel(role: string): string;
};

/** 密码错或账号不存在，都用这一句 */
const INVALID = "邮箱或密码不正确";

export async function loginWithEmail(
  input: EmailLoginInput,
  deps: EmailLoginDeps,
): Promise<AccountRecord> {
  const user = await deps.accounts.findByEmail(input.email);
  if (!user || !user.passwordHash) throw new ApiError(400, INVALID);

  const valid = await deps.verifyPassword(input.password, user.passwordHash);
  if (!valid) throw new ApiError(400, INVALID);

  const claimed = input.role;
  if (!claimed || claimed === user.role) return user;

  const fresh = await deps.accounts.isFresh(user.id);
  if (fresh) return deps.accounts.changeRole(user.id, claimed);

  throw new ApiError(
    400,
    `这个邮箱是${deps.roleLabel(user.role)}账号，请切回「我是${deps.roleLabel(user.role)}」再登录`,
  );
}
