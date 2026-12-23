/**
 * 密码端口 —— 领域层对「怎么校验密码」的唯一认知。
 *
 * 领域层只说「把这个口令变成可存的东西」和「这个口令对不对」，
 * 至于用 scrypt 还是 argon2、参数多少位，是适配层的事。
 *
 * 依赖方向：application/ → domain/ports/ ← adapters/crypto/
 */

export type HashPassword = (plain: string) => Promise<string>;

export type VerifyPassword = (plain: string, stored: string | null) => Promise<boolean>;
