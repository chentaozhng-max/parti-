"use client";

/**
 * 主试手动排期的两个入口：单时段「加人」弹层 + 「粘名单让 Agent 排」。
 *
 * 三处复用：日程总表（每个时段加人 / 顶部粘名单，可选实验）、
 * 实验详情页的报名者 tab（粘名单，锁定当前实验）。
 *
 * 两条路最后都打到同一个接口 `/api/r/schedule/appointments` ——
 * 名额规则、账号复用、权限校验只在一处生效，Agent 只是帮用户把
 * 「姓名 + 时间」翻译成 slotId，没有特权通道。
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles, UserPlus } from "lucide-react";
import { api } from "@/lib/api-client";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/page-header";

type AddResult = { subjectName: string; reusedAccount: boolean };

// ─────────────────────────────────────────────────────────────
// 单时段加人
// ─────────────────────────────────────────────────────────────

export function ManualAddDialog({ slotId, slotLabel }: { slotId: string; slotLabel: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!name.trim()) {
      toast("先填姓名", "error");
      return;
    }
    setBusy(true);
    try {
      const res = await api<AddResult>("/api/r/schedule/appointments", {
        method: "POST",
        body: JSON.stringify({ slotId, name, phone, note }),
      });
      toast(`已排入：${res.subjectName}`);
      setOpen(false);
      setName("");
      setPhone("");
      setNote("");
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "排期失败", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex shrink-0 items-center gap-0.5 rounded-[6px] border border-line px-1.5 py-0.5 text-[11px] text-ink-soft transition-colors active:bg-mist"
        aria-label={`给 ${slotLabel} 加一个外部被试`}
      >
        <UserPlus size={11} strokeWidth={2.2} />
        加人
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="加一位外部被试">
        <p className="mb-3 text-[12px] leading-5 text-ink-soft">
          {slotLabel}。这位被试不在平台上，只进你的排班表；以后他注册了平台，
          用同一个手机号会自动对上。
        </p>
        <div className="space-y-2.5">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="姓名（必填）"
            maxLength={20}
            autoFocus
          />
          <Input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="手机号（选填，会和平台账号对上）"
            inputMode="tel"
            maxLength={11}
          />
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="备注（选填，如「微信群 · 大二」）"
            maxLength={60}
          />
        </div>
        <div className="mt-4 flex gap-2">
          <Button block loading={busy} onClick={submit}>
            排进这个时段
          </Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            取消
          </Button>
        </div>
      </Modal>
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// 粘名单让 Agent 排
// ─────────────────────────────────────────────────────────────

type PreviewItem = {
  raw: string;
  name: string | null;
  phone: string | null;
  timeText: string;
  slotId: string | null;
  slotLabel: string | null;
  candidates: { slotId: string; label: string }[];
  error: string | null;
};

type PreviewResponse = {
  experiment: { id: string; title: string };
  slots: { id: string; label: string; bookedCount: number; capacity: number }[];
  items: PreviewItem[];
  mode: "llm" | "fallback";
  notice: string | null;
};

export function ManualAgentBox({
  experiments = [],
  lockedExperimentId,
}: {
  experiments?: { id: string; title: string }[];
  /**
   * 传了 = 实验详情页的用法：名单直接排到「当前这一个实验」，
   * 不显示实验下拉（用户已经在实验里了，再选一遍只添乱）。
   */
  lockedExperimentId?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(!lockedExperimentId ? false : false);
  const [experimentId, setExperimentId] = useState(lockedExperimentId ?? experiments[0]?.id ?? "");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [rows, setRows] = useState<PreviewItem[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  if (!lockedExperimentId && experiments.length === 0) return null;
  const locked = Boolean(lockedExperimentId);

  async function parse() {
    if (!text.trim()) {
      toast("先把名单粘进来", "error");
      return;
    }
    setParsing(true);
    try {
      const res = await api<PreviewResponse>("/api/r/schedule/agent", {
        method: "POST",
        body: JSON.stringify({ experimentId, text }),
      });
      setPreview(res);
      setRows(res.items);
      if (res.notice) toast(res.notice);
    } catch (error) {
      toast(error instanceof Error ? error.message : "解析失败", "error");
    } finally {
      setParsing(false);
    }
  }

  function setRowSlot(index: number, slotId: string) {
    setRows((prev) =>
      prev.map((row, i) =>
        i === index
          ? {
              ...row,
              slotId: slotId || null,
              slotLabel: preview?.slots.find((s) => s.id === slotId)?.label ?? null,
              error: slotId ? null : row.error,
            }
          : row,
      ),
    );
  }

  const importable = rows.filter((r) => r.name && r.slotId);
  const blocked = rows.length - importable.length;

  async function importAll() {
    if (importable.length === 0) {
      toast("没有一条可以导入：先给每行选好时段", "error");
      return;
    }
    setImporting(true);
    let okCount = 0;
    const failures: string[] = [];
    for (const row of importable) {
      try {
        await api<AddResult>("/api/r/schedule/appointments", {
          method: "POST",
          body: JSON.stringify({
            slotId: row.slotId,
            name: row.name,
            phone: row.phone,
            note: `Agent 批量导入：${row.raw}`,
          }),
        });
        okCount += 1;
      } catch (error) {
        failures.push(`${row.name}：${error instanceof Error ? error.message : "失败"}`);
      }
    }
    setImporting(false);
    if (okCount > 0) toast(`已排入 ${okCount} 人`);
    if (failures.length > 0) {
      toast(`${failures.length} 人没排进去 —— ${failures.slice(0, 2).join("；")}`, "error");
    }
    setPreview(null);
    setRows([]);
    setText("");
    // 两个页面都要刷新：日程页是 server component（router.refresh），
    // 实验详情页的报名者列表在 react-query 缓存里（invalidate）
    void queryClient.invalidateQueries();
    router.refresh();
  }

  return (
    <section className="mb-4 rounded-card border border-line bg-surface p-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <Sparkles size={14} className="text-moss" strokeWidth={2.2} />
          {locked ? "群里收来的人？把名单粘进来" : "群体收集的被试？把名单粘进来"}
        </span>
        <span className="text-[11px] text-ink-soft">{open ? "收起" : "展开"}</span>
      </button>

      {open ? (
        <div className="mt-3">
          <div className="flex gap-2">
            {locked ? null : (
              <select
                value={experimentId}
                onChange={(e) => {
                  setExperimentId(e.target.value);
                  setPreview(null);
                  setRows([]);
                }}
                className="h-9 min-w-0 flex-1 rounded-[8px] border border-line bg-surface px-2 text-[12.5px] text-ink outline-none"
                aria-label="选择实验"
              >
                {experiments.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.title}
                  </option>
                ))}
              </select>
            )}
            <Button size="md" block={locked} loading={parsing} onClick={parse}>
              解析名单
            </Button>
          </div>

          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder={"一行一人，时间怎么写的都行：\n张三 周三下午3点\n李四 13900001111 11-12 15:00\n王五、明天上午10点半"}
            className="mt-2 text-[13px]"
          />

          {preview ? (
            <div className="mt-3">
              <div className="mb-2 flex items-baseline justify-between">
                <span className="text-[12px] text-ink-soft">
                  共 {rows.length} 行 · 可导入{" "}
                  <span className="num text-ink">{importable.length}</span>
                  {blocked > 0 ? ` · 待处理 ${blocked}` : ""}
                  {preview.mode === "fallback" ? " · 规则解析" : " · Agent 解析"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    setRows([]);
                  }}
                  className="text-[11px] text-ink-soft underline"
                >
                  清空预览
                </button>
              </div>

              <ul className="max-h-[320px] space-y-1.5 overflow-y-auto pr-1">
                {rows.map((row, i) => (
                  <li
                    key={`${row.raw}-${i}`}
                    className="rounded-[8px] border border-line-soft bg-paper/60 px-2.5 py-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-ink">
                          {row.name ?? "（没认出姓名）"}
                          {row.phone ? (
                            <span className="num ml-1.5 text-[11px] text-ink-soft">{row.phone}</span>
                          ) : null}
                        </p>
                        <p className="truncate text-[11px] text-ink-soft">
                          {row.timeText ? `时间：${row.timeText}` : "没写时间"}
                        </p>
                      </div>
                      {row.slotId ? (
                        <span className="shrink-0 rounded-[4px] bg-moss-tint px-1.5 py-0.5 text-[10.5px] text-moss">
                          已对上
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-[4px] bg-clay-tint px-1.5 py-0.5 text-[10.5px] text-clay">
                          待选时段
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex items-center gap-1.5">
                      <select
                        value={row.slotId ?? ""}
                        onChange={(e) => setRowSlot(i, e.target.value)}
                        className="h-8 min-w-0 flex-1 rounded-[6px] border border-line bg-surface px-1.5 text-[11.5px] text-ink outline-none"
                      >
                        <option value="">选一个时段…</option>
                        {preview.slots.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}（{s.bookedCount}/{s.capacity}）
                          </option>
                        ))}
                      </select>
                      {row.slotId && row.candidates.length > 0 ? (
                        <span className="shrink-0 text-[10.5px] text-ink-soft">
                          另有 {row.candidates.length} 个候选
                        </span>
                      ) : null}
                    </div>
                    {row.error && !row.slotId ? (
                      <p className="mt-1 text-[10.5px] text-clay">{row.error}</p>
                    ) : null}
                  </li>
                ))}
              </ul>

              <Button block className="mt-2" loading={importing} onClick={importAll}>
                导入这 {importable.length} 人
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function ManualBadge({ note }: { note: string | null }) {
  return (
    <span
      title={note ?? "主试手工录入的外部被试"}
      className="ml-1 inline-flex shrink-0 items-center rounded-[3px] border border-line px-1 py-[1px] text-[9.5px] leading-none text-ink-soft"
    >
      外部
    </span>
  );
}
