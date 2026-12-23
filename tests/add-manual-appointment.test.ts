import { describe, expect, it } from "vitest";
import { addManualAppointment, type AddManualAppointmentDeps } from "@/application/add-manual-appointment";
import { AppointmentStatus, ExperimentStatus } from "@/domain/constants";
import type {
  AppointmentRecord,
  CreateAppointmentInput,
  RepositoryBundle,
  SlotRecord,
  TransactionPort,
} from "@/domain/ports/repositories";
import type { ManualParticipantRepository } from "@/domain/ports/manual-participant";

/**
 * 手动排期用例 —— 纯内存假依赖。
 *
 * 关注四件事：
 *  1. 名额走 tryOccupy（防后门超卖）
 *  2. 手机号能对上就复用账号，不重复建人
 *  3. 满档 / 重复 / 越权 都拒绝，且不落任何单
 *  4. 状态直接 CONFIRMED（没有「被试确认」这一步）
 */

const NOW = new Date("2026-11-10T00:00:00Z");

function makeSlot(over: Partial<SlotRecord> = {}): SlotRecord {
  return {
    id: "slot_1",
    experimentId: "exp_1",
    startAt: new Date("2026-11-11T07:00:00Z"),
    endAt: new Date("2026-11-11T07:40:00Z"),
    capacity: 1,
    bookedCount: 0,
    experiment: {
      id: "exp_1",
      title: "面孔吸引力判断实验",
      researcherId: "res_1",
      status: ExperimentStatus.PUBLISHED,
      signupDeadline: new Date("2026-11-10T12:00:00Z"),
      minCreditScore: 60,
      needsVerification: false,
    },
    ...over,
  };
}

function makeDeps(opts: {
  slot?: SlotRecord | null;
  existing?: AppointmentRecord | null;
  occupyOk?: boolean;
  findByPhone?: { id: string; name: string; phone: string | null; source: string } | null;
  journal?: string[];
}): AddManualAppointmentDeps & { journal: string[]; created: { name: string }[] } {
  const journal = opts.journal ?? [];
  const created: { name: string }[] = [];
  const slot = opts.slot === undefined ? makeSlot() : opts.slot;

  const participants: ManualParticipantRepository = {
    async findByPhone() {
      journal.push("findByPhone");
      return opts.findByPhone ?? null;
    },
    async create({ name, phone }) {
      journal.push("createUser");
      created.push({ name });
      return { id: "u_new", name, phone, source: "MANUAL" };
    },
  };

  const tx: RepositoryBundle = {
    slots: {
      async findById() {
        return slot;
      },
      async tryOccupy(id: string) {
        journal.push(`tryOccupy:${id}`);
        return opts.occupyOk ?? true;
      },
      async release() {},
    },
    appointments: {
      async findBySlotAndSubject() {
        return null;
      },
      async findConflicts() {
        return [];
      },
      async create(input: CreateAppointmentInput) {
        journal.push("createAppointment");
        return {
          id: "ap_new",
          experimentId: input.experimentId,
          slotId: input.slotId,
          subjectId: input.subjectId,
          status: input.status,
          createdAt: input.createdAt,
        };
      },
      async reactivate() {
        throw new Error("手动排期不该走 reactivate");
      },
    },
  };

  // TransactionPort 是 RepositoryBundle + runInTransaction：
  // 事务外读写成一组，事务内换成 tx 那一组
  const uow: TransactionPort = {
    slots: tx.slots,
    appointments: tx.appointments,
    async runInTransaction<T>(fn: (bundle: RepositoryBundle) => Promise<T>) {
      journal.push("tx:begin");
      const r = await fn(tx);
      journal.push("tx:commit");
      return r;
    },
  };

  return {
    journal,
    created,
    participants,
    readers: {
      slots: tx.slots,
      appointments: {
        async findBySlotAndSubject() {
          return opts.existing ?? null;
        },
        async findConflicts() {
          return [];
        },
        async create() {
          throw new Error("事务外不该 create");
        },
        async reactivate() {
          throw new Error("事务外不该 reactivate");
        },
      },
    },
    uow,
  };
}

describe("addManualAppointment", () => {
  it("新外部被试：建档 + 占位 + 直接 CONFIRMED", async () => {
    const deps = makeDeps({});
    const result = await addManualAppointment(
      { researcherId: "res_1", slotId: "slot_1", name: "  张三 ", note: "微信群" },
      deps,
    );

    expect(result.subjectName).toBe("张三");
    expect(result.reusedAccount).toBe(false);
    expect(deps.created.map((c) => c.name)).toEqual(["张三"]);
    expect(deps.journal).toEqual(["createUser", "tx:begin", "tryOccupy:slot_1", "createAppointment", "tx:commit"]);
  });

  it("手机号对上已有账号：复用它，不再建人", async () => {
    const deps = makeDeps({
      findByPhone: { id: "u_old", name: "张三", phone: "13900001111", source: "PLATFORM" },
    });
    const result = await addManualAppointment(
      { researcherId: "res_1", slotId: "slot_1", name: "张三", phone: "13900001111" },
      deps,
    );

    expect(result.reusedAccount).toBe(true);
    expect(result.subjectId).toBe("u_old");
    expect(deps.journal).not.toContain("createUser");
  });

  it("满档：拒绝，且不进入事务", async () => {
    const deps = makeDeps({ slot: makeSlot({ capacity: 1, bookedCount: 1 }) });
    await expect(
      addManualAppointment({ researcherId: "res_1", slotId: "slot_1", name: "张三" }, deps),
    ).rejects.toMatchObject({ status: 409 });
    expect(deps.journal).toEqual([]);
  });

  it("占位失败（并发抢走最后一个名额）：抛 409，不建单", async () => {
    const deps = makeDeps({ occupyOk: false });
    await expect(
      addManualAppointment({ researcherId: "res_1", slotId: "slot_1", name: "张三" }, deps),
    ).rejects.toMatchObject({ status: 409 });
    expect(deps.journal).toContain("tryOccupy:slot_1");
    expect(deps.journal).not.toContain("createAppointment");
  });

  it("不是自己的时段：403", async () => {
    const deps = makeDeps({});
    await expect(
      addManualAppointment({ researcherId: "res_other", slotId: "slot_1", name: "张三" }, deps),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("同一个人已在该时段：409，不重复占位", async () => {
    const deps = makeDeps({
      existing: {
        id: "ap_old",
        experimentId: "exp_1",
        slotId: "slot_1",
        subjectId: "u_new",
        status: AppointmentStatus.CONFIRMED,
        createdAt: NOW,
      },
    });
    await expect(
      addManualAppointment({ researcherId: "res_1", slotId: "slot_1", name: "张三" }, deps),
    ).rejects.toMatchObject({ status: 409 });
    expect(deps.journal).not.toContain("tx:begin");
  });

  it("手机号格式不对：400，不建档也不占位", async () => {
    const deps = makeDeps({});
    await expect(
      addManualAppointment(
        { researcherId: "res_1", slotId: "slot_1", name: "张三", phone: "123" },
        deps,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(deps.journal).toEqual([]);
  });

  it("草稿实验：409", async () => {
    const deps = makeDeps({
      slot: makeSlot({
        experiment: { ...makeSlot().experiment, status: ExperimentStatus.DRAFT },
      }),
    });
    await expect(
      addManualAppointment({ researcherId: "res_1", slotId: "slot_1", name: "张三" }, deps),
    ).rejects.toMatchObject({ status: 409 });
  });
});
