import { describe, it, expect, vi } from "vitest";
import { loginAsAdmin } from "@/application/admin-login";
import { homeFor } from "@/lib/home";
import type { AccountRecord, AccountRepository } from "@/domain/ports/account";

/**
 * 管理员模式的关键不变量，都在这里钉死：
 *   1. 非 ADMIN 账号不能从管理员入口登录 —— 而且错误文案必须与「没这个账号」一致，
 *      否则 /admin/login 变成「这个邮箱是不是管理员」的查询器。
 *   2. 管理员登录不做「空账号就改身份」那套逻辑，身份不会被登录动作改掉。
 *   3. `homeFor` 是唯一的跳转表：加了 ADMIN 之后，任何一处漏改都会把管理员
 *      扔进被试首页 —— 所以这里直接把三个身份都断言一遍。
 */
function makeAccount(over: Partial<AccountRecord> = {}): AccountRecord {
  return {
    id: "u-admin",
    email: "admin@partiplus.cn",
    phone: null,
    name: "管理员",
    role: "ADMIN",
    passwordHash: "scrypt$32768$8$1$c2FsdA$aGFzaA",
    studentVerified: true,
    profileCompleted: true,
    creditScore: 100,
    ...over,
  };
}

function makeRepo(over: Partial<AccountRepository> = {}): AccountRepository {
  return {
    findByEmail: vi.fn(async () => null),
    findById: vi.fn(async () => null),
    findByPhone: vi.fn(async () => null),
    create: vi.fn(async () => makeAccount()),
    changeRole: vi.fn(async (id, role) => makeAccount({ id, role })),
    isFresh: vi.fn(async () => true),
    ...over,
  };
}

const yes = vi.fn(async () => true);
const no = vi.fn(async () => false);

describe("loginAsAdmin", () => {
  it("管理员账号 + 正确密码 → 登录成功", async () => {
    const accounts = makeRepo({ findByEmail: vi.fn(async () => makeAccount()) });
    const user = await loginAsAdmin(
      { email: "admin@partiplus.cn", password: "partiplus2026" },
      { accounts, verifyPassword: yes },
    );
    expect(user.role).toBe("ADMIN");
  });

  it("密码错 → 400「邮箱或密码不正确」", async () => {
    const accounts = makeRepo({ findByEmail: vi.fn(async () => makeAccount()) });
    await expect(
      loginAsAdmin({ email: "admin@partiplus.cn", password: "wrong" }, { accounts, verifyPassword: no }),
    ).rejects.toThrow("邮箱或密码不正确");
  });

  it("邮箱不存在 → 与密码错完全同一句文案（不泄露账号是否存在）", async () => {
    const accounts = makeRepo();
    await expect(
      loginAsAdmin({ email: "nobody@partiplus.cn", password: "x" }, { accounts, verifyPassword: yes }),
    ).rejects.toThrow("邮箱或密码不正确");
  });

  it("被试账号 + 正确密码 → 仍然进不去，且文案一致", async () => {
    const accounts = makeRepo({
      findByEmail: vi.fn(async () => makeAccount({ role: "SUBJECT", name: "林知夏" })),
    });
    await expect(
      loginAsAdmin({ email: "13900000001@x.com", password: "partiplus2026" }, { accounts, verifyPassword: yes }),
    ).rejects.toThrow("邮箱或密码不正确");
  });

  it("主试账号 + 正确密码 → 也进不去（不能从管理员入口越级）", async () => {
    const accounts = makeRepo({
      findByEmail: vi.fn(async () => makeAccount({ role: "RESEARCHER", name: "陈砚" })),
    });
    await expect(
      loginAsAdmin({ email: "r@x.com", password: "partiplus2026" }, { accounts, verifyPassword: yes }),
    ).rejects.toThrow("邮箱或密码不正确");
  });

  it("没有密码哈希的账号（手机号验证码账号）→ 直接拒，不调 verifyPassword", async () => {
    const verify = vi.fn(async () => true);
    const accounts = makeRepo({
      findByEmail: vi.fn(async () => makeAccount({ passwordHash: null })),
    });
    await expect(
      loginAsAdmin({ email: "admin@partiplus.cn", password: "x" }, { accounts, verifyPassword: verify }),
    ).rejects.toThrow("邮箱或密码不正确");
    expect(verify).not.toHaveBeenCalled();
  });

  it("不改身份：即使账号是「空账号」也不会 changeRole", async () => {
    const accounts = makeRepo({
      findByEmail: vi.fn(async () => makeAccount({ role: "SUBJECT" })),
      isFresh: vi.fn(async () => true),
    });
    await expect(
      loginAsAdmin({ email: "x@y.com", password: "partiplus2026" }, { accounts, verifyPassword: yes }),
    ).rejects.toThrow();
    expect(accounts.changeRole).not.toHaveBeenCalled();
  });
});

describe("homeFor —— 各身份登录后去哪", () => {
  it("ADMIN → /admin", () => {
    expect(homeFor("ADMIN")).toBe("/admin");
  });

  it("RESEARCHER → /r/experiments", () => {
    expect(homeFor("RESEARCHER")).toBe("/r/experiments");
  });

  it("SUBJECT → /", () => {
    expect(homeFor("SUBJECT")).toBe("/");
  });

  it("未知身份回落到被试首页（不抛错，不让页面白屏）", () => {
    expect(homeFor("WHATEVER")).toBe("/");
  });
});
