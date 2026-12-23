/**
 * 演示账号清单 —— 只给管理员模式看。
 *
 * 为什么搬到这里：
 * 这份清单原来写死在登录页前端组件里，**任何打开登录页的人**都能看到
 * 6 个演示账号的手机号和「禁报名中」这类内部备注。演示账号等于后门，
 * 不该出现在公开页面上。
 *
 * 现在是纯数据：登录页不再引用它，只有 `/admin` 页（服务端 requirePage("ADMIN")）读。
 * 手机号要跟 prisma/seed.ts 里造的一致，改一处记得改另一处。
 */
export type DemoAccount = {
  phone: string;
  name: string;
  role: "SUBJECT" | "RESEARCHER";
  note: string;
};

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { phone: "13900000001", name: "林知夏", role: "SUBJECT", note: "信誉 100 · 有 1 条申诉在等" },
  { phone: "13900000002", name: "周叙", role: "SUBJECT", note: "信誉 100 · 空白账号" },
  { phone: "13900000003", name: "许一然", role: "SUBJECT", note: "信誉 72 · 未认证" },
  { phone: "13900000004", name: "沈栗", role: "SUBJECT", note: "禁报名中" },
  { phone: "13800000001", name: "陈砚", role: "RESEARCHER", note: "主试 · 有 5 个实验" },
  { phone: "13800000002", name: "谢秋池", role: "RESEARCHER", note: "主试 · 信誉 55" },
];
