import { describe, it, expect } from "vitest";
import {
  emailSchema,
  passwordSchema,
  emailRegisterSchema,
  emailLoginSchema,
  sendEmailCodeSchema,
} from "@/lib/domain";

describe("emailSchema", () => {
  it("大小写与首尾空格会被归一（否则同一邮箱能注册两次）", () => {
    expect(emailSchema.parse("  Alice@Example.COM  ")).toBe("alice@example.com");
  });

  it("非法邮箱被拒", () => {
    for (const bad of ["", "a", "a@", "@b.com", "a@b", "a b@c.com"]) {
      expect(() => emailSchema.parse(bad)).toThrow();
    }
  });

  it("超长邮箱被拒", () => {
    expect(() => emailSchema.parse(`${"a".repeat(120)}@b.com`)).toThrow();
  });
});

describe("passwordSchema", () => {
  it("8 位起", () => {
    expect(() => passwordSchema.parse("1234567")).toThrow(/至少 8 位/);
    expect(passwordSchema.parse("12345678")).toBe("12345678");
  });

  it("不强制字符类（故意宽松，减少重置摩擦）", () => {
    expect(passwordSchema.parse("aaaaaaaa")).toBe("aaaaaaaa");
  });

  it("上限 64 位", () => {
    expect(() => passwordSchema.parse("a".repeat(65))).toThrow(/最多 64/);
  });
});

describe("emailRegisterSchema / emailLoginSchema", () => {
  it("注册角色只能是两种身份之一", () => {
    expect(() =>
      emailRegisterSchema.parse({ email: "a@b.com", code: "123456", password: "12345678", role: "ADMIN" }),
    ).toThrow();
    expect(
      emailRegisterSchema.parse({ email: "a@b.com", code: "123456", password: "12345678", role: "RESEARCHER" })
        .role,
    ).toBe("RESEARCHER");
  });

  it("注册必须有 6 位验证码（缺了不许建号）", () => {
    expect(() => emailRegisterSchema.parse({ email: "a@b.com", password: "12345678" })).toThrow();
    expect(() =>
      emailRegisterSchema.parse({ email: "a@b.com", code: "12345", password: "12345678" }),
    ).toThrow(/6 位/);
    expect(
      emailRegisterSchema.parse({ email: "a@b.com", code: "123456", password: "12345678" }).code,
    ).toBe("123456");
  });

  it("注册昵称可省略、有长度上限", () => {
    expect(
      emailRegisterSchema.parse({ email: "a@b.com", code: "123456", password: "12345678" }).name,
    ).toBeUndefined();
    expect(() =>
      emailRegisterSchema.parse({
        email: "a@b.com",
        code: "123456",
        password: "12345678",
        name: "a".repeat(21),
      }),
    ).toThrow();
  });

  it("登录不校验密码长度（老账号可能是别的规则，别在登录口拦）", () => {
    expect(emailLoginSchema.parse({ email: "a@b.com", password: "1" }).password).toBe("1");
    expect(() => emailLoginSchema.parse({ email: "a@b.com", password: "" })).toThrow();
  });

  it("登录**不**收验证码：登录严格用密码", () => {
    // 结构上就不该有 code 字段；传了也解析不出来
    const parsed = emailLoginSchema.parse({ email: "a@b.com", password: "12345678", code: "123456" });
    expect((parsed as Record<string, unknown>).code).toBeUndefined();
  });

  it("发码接口只收 email", () => {
    expect(sendEmailCodeSchema.parse({ email: "A@B.com" }).email).toBe("a@b.com");
    expect(() => sendEmailCodeSchema.parse({ phone: "13800000000" })).toThrow();
  });
});
