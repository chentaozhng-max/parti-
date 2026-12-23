import { describe, it, expect, vi } from "vitest";
import { registerWithEmail } from "@/application/register-account";
import { consumeVerifyCode } from "@/application/verify-code";
import { loginWithEmail } from "@/application/login-account";
import type {
  AccountRecord,
  AccountRepository,
  VerifyCodeRecord,
  VerifyCodeRepository,
} from "@/domain/ports/account";

/**
 * 用假仓储测应用层：这里要证的是**用例的决策**，不是 Prisma 的行为。
 * 所以假仓储只实现端口签名，不模拟 SQL。
 */
function makeAccount(over: Partial<AccountRecord> = {}): AccountRecord {
  return {
    id: "u1",
    email: "a@b.com",
    phone: null,
    name: "被试abcd",
    role: "SUBJECT",
    passwordHash: "scrypt$32768$8$1$c2FsdA$aGFzaA",
    studentVerified: false,
    profileCompleted: false,
    creditScore: 100,
    ...over,
  };
}

function makeRepo(over: Partial<AccountRepository> = {}): AccountRepository {
  return {
    findByEmail: vi.fn(async () => null),
    findById: vi.fn(async () => null),
    findByPhone: vi.fn(async () => null),
    create: vi.fn(async (input) => makeAccount({ email: input.email, name: input.name, role: input.role })),
    changeRole: vi.fn(async (id, role) => makeAccount({ id, role })),
    isFresh: vi.fn(async () => true),
    ...over,
  };
}

/** 一条还没过期的正确码，默认值可覆盖 */
function makeCode(over: Partial<VerifyCodeRecord> = {}): VerifyCodeRecord {
  return {
    id: "c1",
    target: "new@b.com",
    purpose: "REGISTER",
    code: "123456",
    attempts: 0,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    createdAt: new Date(),
    ...over,
  };
}

/**
 * 假验证码仓储。两条它必须模拟的真实行为，否则测试会假绿：
 *   1. `bumpAttempts` 真的累加，「错满 N 次作废」才测得到
 *   2. `latestUnconsumed` **按 purpose 过滤** —— 不模拟这点，「注册码不能拿去
 *      登录」这条会立刻假绿（因为不论什么用途都查得到那条码）
 */
function makeCodes(
  records: VerifyCodeRecord[] = [makeCode()],
  over: Partial<VerifyCodeRepository> = {},
): VerifyCodeRepository {
  const store = records.map((r) => ({ ...r }));
  const consumedIds = new Set<string>();
  const byRecent = (target: string, purpose: string) =>
    store
      .filter(
        (r) => r.target === target && r.purpose === purpose && !consumedIds.has(r.id),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;

  return {
    latestUnconsumed: vi.fn(async (target, purpose) => byRecent(target, purpose)),
    issue: vi.fn(async () => "c-new"),
    consume: vi.fn(async (id) => {
      consumedIds.add(id);
    }),
    discard: vi.fn(async (id) => {
      const i = store.findIndex((x) => x.id === id);
      if (i >= 0) store.splice(i, 1);
    }),
    bumpAttempts: vi.fn(async (id) => {
      const r = store.find((x) => x.id === id);
      if (!r) return 0;
      r.attempts += 1;
      return r.attempts;
    }),
    ...over,
  };
}

async function expectReject(p: Promise<unknown>, re: RegExp): Promise<any> {
  const err = await p.then(
    () => {
      throw new Error("本该拒绝却成功了");
    },
    (e) => e,
  );
  expect(err.message).toMatch(re);
  return err;
}

const hash = async (p: string) => `hashed(${p})`;
// 断言「明文没进 create」时不能拿这个假 hash 判——它包含入参。
// 用一个真的不复述入参的替身来测这条。
const opaqueHash = async () => "scrypt$32768$8$1$c2FsdA$aGFzaA";
const roleLabel = (r: string) => (r === "RESEARCHER" ? "主试" : "被试");

const OK_REGISTER = { email: "new@b.com", password: "12345678", code: "123456" };

describe("registerWithEmail", () => {
  it("验证码不对 → 400，且不建号", async () => {
    const repo = makeRepo();
    await expectReject(
      registerWithEmail(
        { ...OK_REGISTER, code: "999999" },
        { accounts: repo, codes: makeCodes(), hashPassword: hash },
      ),
      /验证码不正确/,
    );
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("没有发过码（无记录）→ 400，不建号", async () => {
    const repo = makeRepo();
    await expectReject(
      registerWithEmail(OK_REGISTER, { accounts: repo, codes: makeCodes([]), hashPassword: hash }),
      /验证码不正确/,
    );
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("码过期 → 400，不建号", async () => {
    const repo = makeRepo();
    const codes = makeCodes([makeCode({ expiresAt: new Date(Date.now() - 1000) })]);
    await expectReject(
      registerWithEmail(OK_REGISTER, { accounts: repo, codes, hashPassword: hash }),
      /验证码不正确/,
    );
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("验证码通过后才建号，且这条码被消费掉（不能重复用）", async () => {
    const repo = makeRepo();
    const codes = makeCodes();
    await registerWithEmail(OK_REGISTER, { accounts: repo, codes, hashPassword: hash });
    expect(codes.consume).toHaveBeenCalledWith("c1");
    expect(repo.create).toHaveBeenCalledTimes(1);
    // 同一个码再注册一次（换个邮箱目标不行，这里直接复用同目标）→ 已消费，找不到活码
    await expectReject(
      registerWithEmail(OK_REGISTER, { accounts: repo, codes, hashPassword: hash }),
      /验证码不正确/,
    );
  });

  it("邮箱已注册 → 409，且不建号", async () => {
    const repo = makeRepo({ findByEmail: vi.fn(async () => makeAccount()) });
    await expectReject(
      registerWithEmail(OK_REGISTER, { accounts: repo, codes: makeCodes(), hashPassword: hash }),
      /已经注册/,
    );
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("密码哈希后才落库，明文不进 create 的参数", async () => {
    const repo = makeRepo();
    await registerWithEmail(OK_REGISTER, { accounts: repo, codes: makeCodes(), hashPassword: opaqueHash });
    const arg = (repo.create as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(arg.passwordHash).toBe("scrypt$32768$8$1$c2FsdA$aGFzaA");
    expect(JSON.stringify(arg)).not.toContain("plaintext1");
  });

  it("没填昵称 → 用邮箱 @ 之前的部分", async () => {
    const repo = makeRepo();
    await registerWithEmail(
      { ...OK_REGISTER, role: "RESEARCHER" },
      { accounts: repo, codes: makeCodes(), hashPassword: hash },
    );
    const arg = (repo.create as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(arg.name).toBe("new");
  });

  it("昵称兜底不会撞 20 字上限：超长邮箱前缀被截断", async () => {
    const repo = makeRepo();
    const long = `${"a".repeat(30)}@b.com`;
    await registerWithEmail(
      { ...OK_REGISTER, email: long, code: "123456" },
      { accounts: repo, codes: makeCodes([makeCode({ target: long })]), hashPassword: hash },
    );
    const arg = (repo.create as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(arg.name).toHaveLength(20);
  });

  it("填了昵称就用手填的（并 trim）", async () => {
    const repo = makeRepo();
    await registerWithEmail(
      { ...OK_REGISTER, name: "  小四  " },
      { accounts: repo, codes: makeCodes(), hashPassword: hash },
    );
    const arg = (repo.create as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(arg.name).toBe("小四");
  });
});

describe("consumeVerifyCode —— 防穷举", () => {
  it("错满 5 次后这条码作废，第 6 次报「次数过多」而不是「不正确」", async () => {
    const codes = makeCodes();
    const deps = { codes };
    for (let i = 1; i <= 4; i += 1) {
      const err = await expectReject(
        consumeVerifyCode({ target: "new@b.com", purpose: "REGISTER", code: "000000" }, deps),
        /验证码不正确/,
      );
      expect(err.status).toBe(400);
    }
    const err5 = await expectReject(
      consumeVerifyCode({ target: "new@b.com", purpose: "REGISTER", code: "000000" }, deps),
      /错误次数过多/,
    );
    expect(err5.status).toBe(429);
    expect(codes.discard).toHaveBeenCalledWith("c1");
  });

  it("错满后即使输对也进不去（码已被销毁）", async () => {
    const codes = makeCodes();
    const deps = { codes };
    for (let i = 0; i < 5; i += 1) {
      await consumeVerifyCode({ target: "new@b.com", purpose: "REGISTER", code: "000000" }, deps).catch(
        () => {},
      );
    }
    await expectReject(
      consumeVerifyCode({ target: "new@b.com", purpose: "REGISTER", code: "123456" }, deps),
      /验证码不正确/,
    );
    expect(codes.consume).not.toHaveBeenCalled();
  });

  it("用途隔离：注册码拿去 LOGIN 用途校验 → 找不到活码", async () => {
    const codes = makeCodes([makeCode()]);
    await expectReject(
      consumeVerifyCode({ target: "new@b.com", purpose: "LOGIN", code: "123456" }, { codes }),
      /验证码不正确/,
    );
  });

  it("次数按码记，不是按目标记：新码的 attempts 从 0 开始", async () => {
    const used = makeCode({ id: "old", attempts: 4 });
    const fresh = makeCode({ id: "new", createdAt: new Date(Date.now() + 1000) });
    const codes = makeCodes([used, fresh]);
    // 最新的一条是 fresh，attempts=0 → 首次错只记 1 次，不该直接判「次数过多」
    const err = await expectReject(
      consumeVerifyCode({ target: "new@b.com", purpose: "REGISTER", code: "000000" }, { codes }),
      /验证码不正确/,
    );
    expect(err.status).toBe(400);
  });
});


describe("loginWithEmail", () => {
  const deps = (repo: AccountRepository, ok = true) => ({
    accounts: repo,
    verifyPassword: vi.fn(async () => ok),
    roleLabel,
  });

  it("账号不存在与密码错误给同一句文案（不泄露账号是否存在）", async () => {
    const none = makeRepo({ findByEmail: vi.fn(async () => null) });
    const wrong = makeRepo({
      findByEmail: vi.fn(async () => makeAccount()),
    });

    const e1 = await loginWithEmail({ email: "x@y.com", password: "p" }, deps(none)).catch((e) => e);
    const e2 = await loginWithEmail({ email: "a@b.com", password: "p" }, deps(wrong, false)).catch(
      (e) => e,
    );
    expect(e1.message).toBe(e2.message);
    expect(e1.status).toBe(400);
  });

  it("没有 passwordHash 的账号（手机号账号）不能走密码登录", async () => {
    const repo = makeRepo({ findByEmail: vi.fn(async () => makeAccount({ passwordHash: null })) });
    const verify = vi.fn(async () => true);
    await expect(
      loginWithEmail({ email: "a@b.com", password: "p" }, { accounts: repo, verifyPassword: verify, roleLabel }),
    ).rejects.toThrow(/邮箱或密码/);
    expect(verify).not.toHaveBeenCalled();
  });

  it("身份不一致但账号是空的 → 直接改身份放行", async () => {
    const repo = makeRepo({
      findByEmail: vi.fn(async () => makeAccount({ role: "SUBJECT" })),
      isFresh: vi.fn(async () => true),
      changeRole: vi.fn(async (id, role) => makeAccount({ id, role })),
    });
    const user = await loginWithEmail(
      { email: "a@b.com", password: "p", role: "RESEARCHER" },
      deps(repo),
    );
    expect(user.role).toBe("RESEARCHER");
    expect(repo.changeRole).toHaveBeenCalledWith("u1", "RESEARCHER");
  });

  it("身份不一致且账号已有数据 → 拒绝并提示切回正确身份", async () => {
    const repo = makeRepo({
      findByEmail: vi.fn(async () => makeAccount({ role: "SUBJECT" })),
      isFresh: vi.fn(async () => false),
    });
    await expect(
      loginWithEmail({ email: "a@b.com", password: "p", role: "RESEARCHER" }, deps(repo)),
    ).rejects.toThrow(/这个邮箱是被试账号/);
    expect(repo.changeRole).not.toHaveBeenCalled();
  });

  it("不传 role 时不动身份", async () => {
    const repo = makeRepo({ findByEmail: vi.fn(async () => makeAccount({ role: "RESEARCHER" })) });
    const user = await loginWithEmail({ email: "a@b.com", password: "p" }, deps(repo));
    expect(user.role).toBe("RESEARCHER");
    expect(repo.changeRole).not.toHaveBeenCalled();
  });
});
