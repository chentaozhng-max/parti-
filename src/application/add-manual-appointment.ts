/**
 * 主试手动排期（外部被试）—— 应用层。
 *
 * 只做四件事：取时段 → 领域规则判定 → 找/建档案 → 事务里占位 + 建单。
 * 规则全部在 `domain/manual-schedule.ts`，这里一句话业务判断都没有。
 *
 * 两个和后门有关的决定：
 *  1. **名额必须走 `tryOccupy`**：外部被试和线上报名抢的是同一批名额，
 *     从后门直接 +1 会让「主试手动塞人」变成超卖通道。满了直接 409。
 *  2. **手机号能对上平台账号时复用那个账号**：主试录的是「同一个张三」，
 *     以后张三自己注册了平台，预约记录不该分成两个人。
 *
 * 状态直接落 `CONFIRMED`：这条预约是主试自己建的，不存在「被试确认」这一步。
 * 也因此不会发站内通知 —— 外部被试没有账号，发也收不到（提醒任务另有守卫）。
 */

import { ApiError } from "@/lib/http";
import { AppointmentStatus } from "@/domain/constants";
import {
  assertSlotAcceptsManual,
  normalizeManualName,
  normalizeManualNote,
  normalizeManualPhone,
} from "@/domain/manual-schedule";
import type { ManualParticipantRepository } from "@/domain/ports/manual-participant";
import type { RepositoryBundle, TransactionPort } from "@/domain/ports/repositories";

export type AddManualAppointmentInput = {
  /** 当前登录的主试；必须是这个时段所属实验的主人 */
  researcherId: string;
  slotId: string;
  name: string;
  phone?: string | null;
  note?: string | null;
  now?: Date;
};

export type AddManualAppointmentDeps = {
  readers: Pick<RepositoryBundle, "slots" | "appointments">;
  participants: ManualParticipantRepository;
  uow: TransactionPort;
};

export type AddManualAppointmentResult = {
  appointmentId: string;
  slotId: string;
  subjectId: string;
  subjectName: string;
  /** true = 复用了已有账号（手机号对上了），false = 新建了轻量档案 */
  reusedAccount: boolean;
};

export async function addManualAppointment(
  input: AddManualAppointmentInput,
  deps: AddManualAppointmentDeps,
): Promise<AddManualAppointmentResult> {
  const now = input.now ?? new Date();

  const slot = await deps.readers.slots.findById(input.slotId);
  if (!slot) throw new ApiError(404, "时段不存在");
  if (slot.experiment.researcherId !== input.researcherId) {
    throw new ApiError(403, "这个时段不属于你的实验");
  }

  const name = normalizeManualName(input.name);
  if (!name) throw new ApiError(400, "姓名不能为空");

  const phone = normalizeManualPhone(input.phone);
  if (!phone.ok) throw new ApiError(400, "手机号格式不对（11 位、1 开头）");

  const note = normalizeManualNote(input.note);

  // 先查重、再查容量：同一个人重复加时，说「已经在这个时段里了」比说
  // 「时段已满」有用得多（满档的时候尤其容易误以为换个人就行）
  let participant = phone.phone ? await deps.participants.findByPhone(phone.phone) : null;
  const reusedAccount = Boolean(participant);
  if (participant) {
    const existing = await deps.readers.appointments.findBySlotAndSubject(slot.id, participant.id);
    if (existing) {
      throw new ApiError(409, `${participant.name} 已经在这个时段里了`);
    }
  }

  const rejection = assertSlotAcceptsManual({
    experimentStatus: slot.experiment.status,
    capacity: slot.capacity,
    bookedCount: slot.bookedCount,
  });
  if (rejection) throw new ApiError(409, rejection);

  // 档案解析放在事务外：手机号能对上就复用，对不上才建。
  // 极端并发下可能多建一条同名档案，但不会出现两条预约抢同一个名额 ——
  // 名额是在下面的事务里用条件 UPDATE 抢的。
  if (!participant) {
    participant = await deps.participants.create({ name, phone: phone.phone, note });
  }

  const existing = await deps.readers.appointments.findBySlotAndSubject(slot.id, participant.id);
  if (existing) {
    throw new ApiError(409, `${participant.name} 已经在这个时段里了`);
  }

  const appointment = await deps.uow.runInTransaction(async (tx: RepositoryBundle) => {
    const ok = await tx.slots.tryOccupy(slot.id);
    if (!ok) {
      throw new ApiError(409, `这个时段已满（${slot.bookedCount}/${slot.capacity}）`);
    }
    return tx.appointments.create({
      experimentId: slot.experiment.id,
      slotId: slot.id,
      subjectId: participant!.id,
      // 主试自己排的人：没有「被试确认」环节，直接算已确认
      status: AppointmentStatus.CONFIRMED,
      createdAt: now,
    });
  });

  return {
    appointmentId: appointment.id,
    slotId: slot.id,
    subjectId: participant.id,
    subjectName: participant.name,
    reusedAccount,
  };
}
