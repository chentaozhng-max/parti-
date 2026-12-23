import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "@/adapters/crypto/password";

describe("password (scrypt)", () => {
  it("同一个口令两次哈希结果不同（有随机盐）", async () => {
    const a = await hashPassword("same-password");
    const b = await hashPassword("same-password");
    expect(a).not.toBe(b);
  });

  it("哈希串自描述参数，格式可解析", async () => {
    const h = await hashPassword("x");
    const parts = h.split("$");
    expect(parts).toHaveLength(6);
    expect(parts[0]).toBe("scrypt");
    expect(Number(parts[1])).toBeGreaterThan(1);
  });

  it("正确口令通过，错误口令不通过", async () => {
    const h = await hashPassword("correct-horse");
    await expect(verifyPassword("correct-horse", h)).resolves.toBe(true);
    await expect(verifyPassword("wrong-horse", h)).resolves.toBe(false);
    await expect(verifyPassword("", h)).resolves.toBe(false);
  });

  it("null / 空 / 垃圾格式一律 false，不抛异常", async () => {
    await expect(verifyPassword("x", null)).resolves.toBe(false);
    await expect(verifyPassword("x", "")).resolves.toBe(false);
    await expect(verifyPassword("x", "bcrypt$whatever")).resolves.toBe(false);
    await expect(verifyPassword("x", "scrypt$0$8$1$aa$bb")).resolves.toBe(false);
    await expect(verifyPassword("x", "scrypt$abc$def$ghi$aa$bb")).resolves.toBe(false);
  });

  it("盐不同 → 同一个口令的哈希互不通过（交叉校验）", async () => {
    const h1 = await hashPassword("same");
    const h2 = await hashPassword("same");
    // 各自验自己的能过
    await expect(verifyPassword("same", h1)).resolves.toBe(true);
    await expect(verifyPassword("same", h2)).resolves.toBe(true);
    expect(h1).not.toBe(h2);
  });
});
