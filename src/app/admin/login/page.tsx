import { redirectIfLoggedIn } from "@/lib/page-auth";
import { AdminLoginForm } from "./admin-login-form";

/**
 * 管理员入口。故意**不列在导航里**，也不从普通登录页链接过来：
 * 演示时由讲解的人直接打开 /admin/login。
 *
 * 已登录的管理员再访问这里会被送回 /admin（redirectIfLoggedIn 走 homeFor）。
 * 已登录的普通用户访问这里也回各自首页 —— 不会看到管理员表单。
 */
export default async function AdminLoginPage() {
  await redirectIfLoggedIn();
  return (
    <main className="shell min-h-dvh px-5 pb-10 pt-16">
      <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.01em] text-moss-deep">
        管理员模式
      </h1>
      <p className="mt-2 max-w-[20em] text-[13px] leading-6 text-ink-soft">
        这里可以查看演示账号，并一键切换成任意一个身份查看对应端看到的内容。
      </p>
      <div className="mt-7">
        <AdminLoginForm />
      </div>
    </main>
  );
}
