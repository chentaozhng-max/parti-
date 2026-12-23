import { z } from "zod";
import { handle, ok } from "@/lib/http";
import { requireRole } from "@/lib/auth";
import { previewManualSchedule } from "@/server/manual-schedule";

const bodySchema = z.object({
  experimentId: z.string().min(1, "先选一个实验"),
  text: z.string().min(1, "先把名单粘进来"),
});

/**
 * 排期助手：一段名单 → 「每一行对到哪个时段」的预览。
 *
 * 只读不写。确认后的写入逐条走 /api/r/schedule/appointments，
 * 这样名额规则只在一处生效，模型再怎么错也绕不过去。
 */
export const POST = handle(async (req: Request) => {
  const researcher = await requireRole("RESEARCHER");
  const body = bodySchema.parse(await req.json());

  const preview = await previewManualSchedule({
    researcherId: researcher.id,
    experimentId: body.experimentId,
    text: body.text,
  });

  return ok(preview);
});
