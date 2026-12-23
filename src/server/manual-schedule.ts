/**
 * 手动排期的生产装配 —— server 层只负责「把真依赖接上」。
 *
 * 和 src/server/appointments.ts 一样的手法：读仓储与事务都从 UnitOfWork 来，
 * 适配器在这里实例化，用例本身不知道 Prisma 的存在。
 */
import { ApiError } from "@/lib/http";
import { makeUnitOfWork } from "@/adapters/db/prisma/unit-of-work";
import { makeDefaultManualParticipantRepository } from "@/adapters/db/prisma/manual-participant-repo";
import { makeDefaultManualScheduleQuery } from "@/adapters/db/prisma/manual-schedule-query";
import {
  addManualAppointment as addManualAppointmentUseCase,
  type AddManualAppointmentInput,
} from "@/application/add-manual-appointment";
import { previewManualBatch } from "@/server/schedule-agent";
import { formatSlotLabelCN } from "@/domain/manual-schedule";

export async function addManualParticipant(input: AddManualAppointmentInput) {
  const uow = makeUnitOfWork();
  return addManualAppointmentUseCase(input, {
    readers: uow,
    uow,
    participants: makeDefaultManualParticipantRepository(),
  });
}

export type ManualPreviewResponse = {
  experiment: { id: string; title: string };
  slots: { id: string; label: string; bookedCount: number; capacity: number }[];
  items: Awaited<ReturnType<typeof previewManualBatch>>["items"];
  mode: "llm" | "fallback";
  notice: string | null;
};

/** 解析一段名单 → 预览。不落库；写入走 addManualParticipant */
export async function previewManualSchedule(input: {
  researcherId: string;
  experimentId: string;
  text: string;
}): Promise<ManualPreviewResponse> {
  const experiment = await makeDefaultManualScheduleQuery().findExperiment(input.experimentId);
  if (!experiment) throw new ApiError(404, "实验不存在");
  if (experiment.researcherId !== input.researcherId) throw new ApiError(403, "没有权限");

  const preview = await previewManualBatch({
    text: input.text,
    slots: experiment.slots,
  });

  return {
    experiment: { id: experiment.id, title: experiment.title },
    slots: experiment.slots.map((s) => ({
      id: s.id,
      label: formatSlotLabelCN(s.startAt, s.endAt),
      bookedCount: s.bookedCount,
      capacity: s.capacity,
    })),
    items: preview.items,
    mode: preview.mode,
    notice: preview.notice,
  };
}
