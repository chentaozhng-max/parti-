/**
 * 建 / 重置管理员账号。可重复执行 —— 第二次跑就是「改密码」。
 *
 * 用法：
 *   npx tsx scripts/create-admin.ts <邮箱> <密码> [昵称]
 *   npx tsx scripts/create-admin.ts                      # 用默认值，见下
 *
 * 为什么不放进 /api/auth/register：注册接口只允许 SUBJECT/RESEARCHER，
 * 让任何人都能通过 HTTP 造管理员是最典型的提权。管理员账号只能从这台机器上、 
 * 拿着仓库写权限的人来建 —— 也就是这个脚本。
 *
 * 为什么单独成脚本而不是塞进 seed：`db:seed` 第一步是 deleteMany 清全表，
 * 演示前一晚跑它会把预约/问卷全清掉（11-08 踩过）。这个脚本只 upsert 一行。
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/adapters/crypto/password";

const DEFAULTS = {
  email: "admin@partiplus.cn",
  password: "partiplus2026",
  name: "管理员",
};

async function main() {
  const [argEmail, argPassword, argName] = process.argv.slice(2);
  const email = (argEmail ?? DEFAULTS.email).trim().toLowerCase();
  const password = argPassword ?? DEFAULTS.password;
  const name = (argName ?? DEFAULTS.name).trim().slice(0, 20);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error(`❌ 邮箱格式不对：${email}`);
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("❌ 密码至少 8 位（登录接口按同样规则，太短建了也进不去）");
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const passwordHash = await hashPassword(password);

    // 邮箱可能已被某个被试/主试占用 —— 直接改 role 会把真账号变成管理员，
    // 所以先查一下，占用了就报错退出，让操作的人自己决定。
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && existing.role !== "ADMIN") {
      console.error(
        `❌ 邮箱 ${email} 已被一个${existing.role === "RESEARCHER" ? "主试" : "被试"}账号占用（${existing.name}）。\n` +
          `   换一个邮箱，或先手工处理那个账号。不自动改它的 role。`,
      );
      process.exit(1);
    }

    const user = await prisma.user.upsert({
      where: { email },
      update: { passwordHash, name, role: "ADMIN", profileCompleted: true },
      create: {
        email,
        passwordHash,
        name,
        role: "ADMIN",
        profileCompleted: true,
        studentVerified: true,
      },
    });

    console.log(`✅ 管理员账号已就绪`);
    console.log(`   邮箱：${user.email}`);
    console.log(`   密码：${password}`);
    console.log(`   登录：/admin/login`);
    console.log(`   (${existing ? "已存在，密码与昵称已重置" : "新建"})`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("❌ 失败：", error instanceof Error ? error.message : error);
  process.exit(1);
});
