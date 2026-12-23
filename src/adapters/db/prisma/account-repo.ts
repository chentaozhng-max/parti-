/**
 * Prisma 实现：AccountRepository + VerifyCodeRepository。
 *
 * 序列化与字段挑选只在这里发生：出库即裁剪成 AccountRecord，
 * 领域层看不到 Prisma 的 payload 类型，也拿不到多余字段。
 */
import { prisma } from "@/lib/prisma";
import type {
  AccountRecord,
  AccountRepository,
  CreateAccountInput,
  VerifyCodeRecord,
  VerifyCodeRepository,
  IssueVerifyCodeInput,
} from "@/domain/ports/account";

const ACCOUNT_SELECT = {
  id: true,
  email: true,
  phone: true,
  name: true,
  role: true,
  passwordHash: true,
  studentVerified: true,
  profileCompleted: true,
  creditScore: true,
} as const;

type AccountClient = {
  user: {
    findUnique(args: unknown): Promise<AccountRecord | null>;
    create(args: unknown): Promise<AccountRecord>;
    update(args: unknown): Promise<AccountRecord>;
    count(args: unknown): Promise<number>;
  };
  experiment: { count(args: unknown): Promise<number> };
  creditEvent: { count(args: unknown): Promise<number> };
};

type VerifyClient = {
  verifyCode: {
    findFirst(args: unknown): Promise<VerifyCodeRecord | null>;
    create(args: unknown): Promise<{ id: string }>;
    update(args: unknown): Promise<{ attempts: number }>;
    delete(args: unknown): Promise<unknown>;
  };
};

export function makeAccountRepository(db: AccountClient): AccountRepository {
  return {
    async findByEmail(email) {
      return db.user.findUnique({ where: { email }, select: ACCOUNT_SELECT });
    },

    async findById(id) {
      return db.user.findUnique({ where: { id }, select: ACCOUNT_SELECT });
    },

    async findByPhone(phone) {
      return db.user.findUnique({ where: { phone }, select: ACCOUNT_SELECT });
    },

    async create(input: CreateAccountInput) {
      return db.user.create({
        data: {
          email: input.email,
          passwordHash: input.passwordHash,
          name: input.name,
          role: input.role,
        },
        select: ACCOUNT_SELECT,
      });
    },

    async changeRole(id, role) {
      return db.user.update({ where: { id }, data: { role }, select: ACCOUNT_SELECT });
    },

    async isFresh(id) {
      const [experiments, events] = await Promise.all([
        db.experiment.count({ where: { researcherId: id } }),
        db.creditEvent.count({ where: { userId: id } }),
      ]);
      return experiments === 0 && events === 0;
    },
  };
}

export function makeVerifyCodeRepository(db: VerifyClient): VerifyCodeRepository {
  return {
    async latestUnconsumed(target, purpose) {
      return db.verifyCode.findFirst({
        where: { target, purpose, consumed: false },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          target: true,
          purpose: true,
          code: true,
          attempts: true,
          expiresAt: true,
          createdAt: true,
        },
      });
    },

    async issue(input: IssueVerifyCodeInput) {
      const row = await db.verifyCode.create({ data: input, select: { id: true } });
      return row.id;
    },

    async consume(id) {
      await db.verifyCode.update({ where: { id }, data: { consumed: true } });
    },

    async discard(id) {
      await db.verifyCode.delete({ where: { id } });
    },

    async bumpAttempts(id) {
      // 原子自增：并发下的两次错误尝试不能互相覆盖计数
      const row = await db.verifyCode.update({
        where: { id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      });
      return row.attempts;
    },
  };
}

/* ---------------- 现成单例（供 route / server 层直接取用） ----------------
 * 放在适配层里 new，是为了让 `prisma.` 这个外部世界只出现在 src/adapters/**。
 * 调用方 import 的是端口接口，拿到的却是绑好 prisma 的实现。
 */
export const accountRepo = makeAccountRepository(prisma as unknown as AccountClient);
export const verifyCodeRepo = makeVerifyCodeRepository(prisma as unknown as VerifyClient);

