/**
 * Prisma 实现：排期助手要的「实验 + 全部时段」最小查询。
 *
 * 和 page-query 系列同一个原则：为页面/助手做一条**专用最小查询**，
 * 不去复用详情页那坨大 include —— 助手只关心时段的可排性与起止时间。
 */
import { prisma } from "@/lib/prisma";

export type ManualScheduleExperiment = {
  id: string;
  title: string;
  researcherId: string;
  slots: {
    id: string;
    experimentId: string;
    startAt: Date;
    endAt: Date;
    capacity: number;
    bookedCount: number;
  }[];
};

export type ManualScheduleClientLike = {
  experiment: {
    findUnique(args: unknown): Promise<ManualScheduleExperiment | null>;
  };
};

export function makeManualScheduleQuery(db: ManualScheduleClientLike) {
  return {
    async findExperiment(experimentId: string): Promise<ManualScheduleExperiment | null> {
      return db.experiment.findUnique({
        where: { id: experimentId },
        select: {
          id: true,
          title: true,
          researcherId: true,
          slots: {
            orderBy: { startAt: "asc" },
            select: {
              id: true,
              experimentId: true,
              startAt: true,
              endAt: true,
              capacity: true,
              bookedCount: true,
            },
          },
        },
      });
    },
  };
}

export function makeDefaultManualScheduleQuery() {
  return makeManualScheduleQuery(prisma as unknown as ManualScheduleClientLike);
}
