import { requirePage } from "@/lib/page-auth";
import { DEMO_ACCOUNTS } from "@/domain/demo-accounts";
import { DemoSwitcher } from "./demo-switcher";
import { LogoutButton } from "./logout-button";

/**
 * 管理员模式首页。
 *
 * 这里唯一的作用是「现场演示切换身份」。演示账号清单从登录页搬到了这里 ——
 * 之前那份清单写死在 `login-form.tsx`，任何打开登录页的人都能看到 6 个账号的
 * 手机号和「禁报名中」这类内部备注。
 *
 * 守卫在服务端：`requirePage("ADMIN")` 非管理员一律送回各自首页，
 * 页面本身不渲染任何内容（不存在「前端藏起来」的做法）。
 */
export default async function AdminPage() {
  const session = await requirePage("ADMIN");

  return (
    <main className="shell min-h-dvh px-5 pb-12 pt-12">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-ink-soft">Admin</p>
          <h1 className="mt-1 text-[26px] font-semibold leading-tight tracking-[-0.01em] text-moss-deep">
            管理员模式
          </h1>
          <p className="mt-1.5 text-[13px] text-ink-soft">{session.name} · 演示控制台</p>
        </div>
        <LogoutButton />
      </div>

      <div className="mt-7">
        <DemoSwitcher accounts={DEMO_ACCOUNTS} />
      </div>
    </main>
  );
}
