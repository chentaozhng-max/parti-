/**
 * 密码哈希（Node 内置 scrypt）。
 *
 * 为什么不用 bcrypt / argon2：
 * 两个库都要 node-gyp 原生编译，Windows 上编译失败的概率不低，而这是**演示前一天**。
 * `node:crypto` 的 scrypt 是同一梯队的 KDF（内存硬、可调 cost），零依赖零编译风险。
 *
 * 存储格式（单字段自描述，便于将来升级参数或换算法）：
 *   scrypt$N$r$p$<salt_b64>$<hash_b64>
 * 校验时按记录里的参数重算，不依赖当前代码里的默认值 —— 老密码在调参后依然可验。
 */
import { randomBytes, scrypt as _scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(_scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem?: number },
) => Promise<Buffer>;

/** OWASP 建议的 scrypt 下限档位（N=2^15, r=8, p=1 ≈ 32MB 内存）。 */
const DEFAULTS = { N: 32768, r: 8, p: 1 };
const KEYLEN = 64;
const SALT_BYTES = 16;

function b64(buf: Buffer) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64(s: string) {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const { N, r, p } = DEFAULTS;
  // maxmem 必须显式给：scrypt 要求 128*N*r < maxmem，N=32768 时默认 32MB 刚好卡线会报错
  const hash = await scrypt(password, salt, KEYLEN, { N, r, p, maxmem: 128 * N * r * 2 });
  return `scrypt$${N}$${r}$${p}$${b64(salt)}$${b64(hash)}`;
}

/** 校验密码。格式不合法、算法不认识都返回 false，不抛异常（避免登录接口 500 泄露信息）。 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) return false;
  if (N <= 1 || r <= 0 || p <= 0) return false;

  try {
    const salt = unb64(parts[4]);
    const expected = unb64(parts[5]);
    const actual = await scrypt(password, salt, expected.length, { N, r, p, maxmem: 128 * N * r * 2 });
    // 长度不同 timingSafeEqual 会抛，先比长度
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
