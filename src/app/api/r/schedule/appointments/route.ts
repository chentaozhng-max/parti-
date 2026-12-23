import { z } from "zod";
import { handle, ok } from "@/lib/http";
import { requireRole } from "@/lib/auth";
import { addManualParticipant } from "@/server/manual-schedule";

const bodySchema = z.object({
  slotId: z.string().min(1, "缺少时段"),
  name: z.string().min(1, "姓名不能为空"),
  phone: z.string().optional().nullable(),
  note: z.string().optional().nullable(),
});

/**
 * 主试把外部被试（微信群里收集的）排进一个时段。
 *
 * 规则全在 application/add-manual-appointment：归属校验、满档拒绝、
 * 按手机号复用账号、直接落 CONFIRMED。这里只是薄壳。
 */
export const POST = handle(async (req: Request) => {
  const researcher = await requireRole("RESEARCHER");
  const body = bodySchema.parse(await req.json());

  const result = await addManualParticipant({
    researcherId: researcher.id,
    slotId: body.slotId,
    name: body.name,
    phone: body.phone ?? null,
    note: body.note ?? null,
  });

  return ok(
    result,
    result.reusedAccount
      ? `已把 ${result.subjectName} 排进这个时段（手机号对上了已有账号）`
      : `已把 ${result.subjectName} 排进这个时段`,
  );
});
