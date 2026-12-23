/**
 * 校验并消费一条验证码 —— 应用层。
 *
 * 抽出来是因为「注册」和将来的「重置密码 / 教育邮箱验证」都要走同一套判据：
 * 找最新未消费 → 判过期 → 判相等 → 记失败次数 → 成功则消费。
 * 这套判据散在路由里，改一处就会漏两处。
 *
 * 三条不变式：
 *   1. **用途严格隔离**：注册码不能拿去登录。purpose 由调用方给定，不从请求体读。
 *   2. **失败次数有上限**：错满 MAX_CODE_ATTEMPTS 次这条码直接作废，
 *      否则 6 位码在 5 分钟窗口内是可以被穷举的。
 *   3. **过期与不存在给同一句文案**：别让攻击者靠文案差异判断「这条码存在过」。
 */
import { ApiError } from "@/lib/http";
import { MAX_CODE_ATTEMPTS } from "@/domain/constants";
import type { VerifyCodePurpose, VerifyCodeRepository } from "@/domain/ports/account";

export type VerifyCodeDeps = {
  codes: VerifyCodeRepository;
};

export type VerifyCodeInput = {
  target: string;
  purpose: VerifyCodePurpose;
  code: string;
};

/** 校验失败 / 不存在 / 过期，都用这一句（不泄露差异） */
const INVALID = "验证码不正确或已过期，请重新获取";

export async function consumeVerifyCode(
  input: VerifyCodeInput,
  deps: VerifyCodeDeps,
): Promise<void> {
  const record = await deps.codes.latestUnconsumed(input.target, input.purpose);
  if (!record) throw new ApiError(400, INVALID);

  if (record.expiresAt.getTime() < Date.now()) {
    await deps.codes.discard(record.id);
    throw new ApiError(400, INVALID);
  }

  if (record.code !== input.code) {
    const attempts = await deps.codes.bumpAttempts(record.id);
    if (attempts >= MAX_CODE_ATTEMPTS) {
      // 错满了：作废这条码，用户必须重新获取
      await deps.codes.discard(record.id);
      throw new ApiError(429, "验证码错误次数过多，请重新获取");
    }
    throw new ApiError(400, INVALID);
  }

  await deps.codes.consume(record.id);
}
