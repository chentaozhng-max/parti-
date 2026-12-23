/**
 * 邮箱注册用例 —— 应用层。
 *
 * 顺序：校验验证码 → 查重 → 哈希密码 → 建号。没有 Prisma、没有 HTTP。
 *
 * 为什么注册**必须**验证码通过才建号（二二 2026-11-10 定）：
 * 注册口是「谁都能调」的公开接口，不校验验证码就等于任何人都能批量造号。
 * 代价是发信故障时注册不通 —— 这个代价已被接受，兜底方案是后续换付费邮件服务，
 * 而不是降级成「先建号后验证」。
 *
 * 昵称规则：不填就用**邮箱 @ 之前的部分**（并截断到 20），不用「被试abcd」这类前缀。
 */
import { ApiError } from "@/lib/http";
import type { AccountRecord, AccountRepository, VerifyCodeRepository } from "@/domain/ports/account";
import type { HashPassword } from "@/domain/ports/password";
import { consumeVerifyCode } from "./verify-code";

/** 与 schema 的 name 上限一致 */
const MAX_NAME_LENGTH = 20;

export type RegisterInput = {
  email: string;
  password: string;
  /** 邮箱验证码：必须通过才建号 */
  code: string;
  name?: string;
  role?: string;
};

export type RegisterDeps = {
  accounts: AccountRepository;
  codes: VerifyCodeRepository;
  hashPassword: HashPassword;
};

/** 昵称兜底：邮箱 @ 前段，超长截断 */
export function defaultNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  return local.slice(0, MAX_NAME_LENGTH) || email.slice(0, MAX_NAME_LENGTH);
}

export async function registerWithEmail(
  input: RegisterInput,
  deps: RegisterDeps,
): Promise<AccountRecord> {
  // 先校验验证码：不过就不该碰账号表（也避免「先 409 后又发现码不对」的歧义）
  await consumeVerifyCode(
    { target: input.email, purpose: "REGISTER", code: input.code },
    { codes: deps.codes },
  );

  const existing = await deps.accounts.findByEmail(input.email);
  if (existing) {
    throw new ApiError(409, "这个邮箱已经注册过了，请直接登录");
  }

  const role = input.role ?? "SUBJECT";
  const passwordHash = await deps.hashPassword(input.password);

  return deps.accounts.create({
    email: input.email,
    passwordHash,
    name: input.name?.trim() || defaultNameFromEmail(input.email),
    role,
  });
}
