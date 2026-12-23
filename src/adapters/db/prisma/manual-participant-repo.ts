/**
 * Prisma 实现：外部被试档案。
 *
 * 为什么复用 User 表而不是新开一张 ExternalParticipant：
 *   · Appointment 的 subjectId 是硬外键，新表意味着把整条预约链路改成
 *     「双态 subject」，book-slot / 日程查询 / CSV 导出 / 报名者管理全要改；
 *   · 轻量 User（source=MANUAL，无 phone/email/passwordHash）本来就登录不了，
 *     安全性上和「没有账号」等价；
 *   · 手机号能对上平台用户时直接复用，同一个人在两种来源下不会分叉。
 *
 * 写入时固定 `role=SUBJECT`、`source=MANUAL`，不接受调用方传 —— 这两个值决定了
 * 「不能登录、不发提醒、不结算信誉」，不该由上层决定。
 */
import { prisma } from "@/lib/prisma";
import { Role, UserSource } from "@/domain/constants";
import type {
  ManualParticipantProfile,
  ManualParticipantRepository,
} from "@/domain/ports/manual-participant";

type UserRow = {
  id: string;
  name: string;
  phone: string | null;
  source: string;
};

export type ManualParticipantClientLike = {
  user: {
    findUnique(args: unknown): Promise<UserRow | null>;
    create(args: unknown): Promise<UserRow>;
  };
};

const PROFILE_SELECT = { id: true, name: true, phone: true, source: true } as const;

export function makeManualParticipantRepository(
  db: ManualParticipantClientLike,
): ManualParticipantRepository {
  return {
    async findByPhone(phone: string): Promise<ManualParticipantProfile | null> {
      const user = await db.user.findUnique({
        where: { phone },
        select: PROFILE_SELECT,
      });
      return user ?? null;
    },

    async create(input: {
      name: string;
      phone: string | null;
      note: string | null;
    }): Promise<ManualParticipantProfile> {
      const user = await db.user.create({
        data: {
          name: input.name,
          phone: input.phone,
          note: input.note,
          role: Role.SUBJECT,
          source: UserSource.MANUAL,
        },
        select: PROFILE_SELECT,
      });
      return user;
    },
  };
}

export function makeDefaultManualParticipantRepository(): ManualParticipantRepository {
  return makeManualParticipantRepository(prisma as unknown as ManualParticipantClientLike);
}
