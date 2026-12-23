import { fail, handle, ok } from "@/lib/http";
import {
  attachAuthCookies,
  isSecureRequest,
  requireRole,
  signAccess,
  signRefresh,
  type SessionPayload,
} from "@/lib/auth";
import { accountRepo } from "@/adapters/db/prisma/account-repo";

/**
 * 管理员「变成某个演示账号」——只为现场演示，不引入任何持久状态。
 *
 * 两种做法对比：
 *   A（本实现）为目标用户签一份正常 cookie，管理员身份留在浏览器里被覆盖。
 *   B 保留管理员 cookie，另加一个「当前正在扮演谁」的 header。
 * 选 A 是因为演示只需要「切换过去看被试看到什么」，看完重新用管理员密码登录即可；
 * B 会让每个接口都得区分「真实身份 / 扮演身份」，一个漏判就是越权。
 *
 * 代价（要在页面上写清楚）：切换过去后就不再是管理员了，回 /admin 会跳走。
 *
 * 非 ADMIN 调用 → 403。会话过期后这条也会随 cookie 一起失效。
 */
export const POST = handle(async (req: Request) => {
  await requireRole("ADMIN");

  const body = (await req.json()) as { phone?: string };
  const phone = (body.phone ?? "").trim();
  if (!/^1\d{10}$/.test(phone)) return fail(400, "手机号格式不对");

  const target = await accountRepo.findByPhone(phone);
  if (!target) return fail(404, "没有这个演示账号，先跑一次 db:seed");

  const payload: SessionPayload = {
    sub: target.id,
    role: target.role as SessionPayload["role"],
    name: target.name,
  };
  const [access, refresh] = await Promise.all([signAccess(payload), signRefresh(target.id)]);

  const res = ok({ id: target.id, name: target.name, role: target.role });
  return attachAuthCookies(res, access, refresh, isSecureRequest(req));
});
