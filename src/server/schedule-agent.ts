/**
 * 排期助手编排 —— 主试侧，「把群里的名单粘进来 → 一条条对到时段上」。
 *
 * ## 与另外三个 agent 的分工
 *
 *   server/agent.ts             房间：锁死一门实验，7 个工具排期/预约
 *   server/assistant-agent.ts   门厅：跨实验搜索
 *   server/publish-agent.ts     发布台：一句话 → 实验草稿
 *   本文件                       排期台：一段名单 → 「姓名 + 时段」的映射
 *
 * ## 三件事刻意分开
 *
 *   · **模型只做「哪一行对哪个时段」**：时段列表由调用方从库里取好传进来，
 *     模型看不见库，也不会凭空造 slotId（返回的 slotId 必须落在传入清单里）；
 *   · **规则版解析器始终在跑**：模型没配 / 超时 / 输出跑偏时，直接用它兜底，
 *     功能不消失，只是匹配得笨一点；
 *   · **本函数不落库**：只产出预览，真正的写入走 addManualAppointment()。
 *     模型再怎么错，也不会绕过名额规则往库里塞人。
 */

import { getLlm, type LlmMessage } from "@/adapters/llm";
import {
  formatSlotLabelCN,
  matchSlotsByTimeText,
  normalizeManualName,
  normalizeManualPhone,
  parseManualBatchText,
  type SlotLike,
} from "@/domain/manual-schedule";

export type PreviewSlot = SlotLike & { experimentId: string };

export type BatchPreviewItem = {
  /** 原始行，预览里原样回显 */
  raw: string;
  name: string | null;
  phone: string | null;
  timeText: string;
  /** 对上的时段；null = 没对上（看 candidates / error） */
  slotId: string | null;
  slotLabel: string | null;
  /** 只有日期、没对上具体时刻时，当天的候选时段（前端让用户点选） */
  candidates: { slotId: string; label: string }[];
  error: string | null;
};

export type PreviewResult = {
  items: BatchPreviewItem[];
  mode: "llm" | "fallback";
  notice: string | null;
};

export type PreviewInput = {
  text: string;
  slots: PreviewSlot[];
  now?: Date;
};

/** 模型输出的一行映射（解析前不可信，字段全部要过归一化） */
type LlmMapping = { name?: unknown; phone?: unknown; slotId?: unknown };

function describeSlot(slot: PreviewSlot): string {
  return `${formatSlotLabelCN(slot.startAt, slot.endAt)}｜时段 ${slot.id}｜已报 ${slot.bookedCount}/${slot.capacity}`;
}

function buildPrompt(input: PreviewInput, lines: string[]): LlmMessage[] {
  const system = [
    "你是实验主试的排期助手。主试会把在微信群里收集到的被试名单粘贴给你，",
    "每一行一个人，格式五花八门（姓名 + 时间，可能带手机号）。",
    "你的任务：把每一行对到下面这个实验的现有时段上。",
    "",
    "## 现有时段（只能从这里面选，slotId 必须原样返回）",
    ...input.slots.map(describeSlot),
    "",
    "## 输出格式（只输出 JSON，不要解释文字）",
    '{"entries":[{"name":"姓名","phone":"手机号或空串","slotId":"时段 id 或空串"}]}',
    "",
    "## 规则",
    "1. entries 的顺序和行数必须与输入完全一致（一行一个对象），不许合并、不许丢弃。",
    "2. 时间对不上任何时段时 slotId 留空串，不要猜。",
    "3. 姓名原样保留（去掉「1.」「-」这类列表前缀），不要改写。",
    "4. 手机号只保留 11 位数字；没有就空串。",
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: `名单：\n${lines.join("\n")}` },
  ];
}

function parseJsonLoose(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * 解析一段粘贴文本，产出预览。
 *
 * 先跑规则解析（永远有结果），模型可用时再用它修「哪一行对哪个时段」。
 * 模型给的名字/手机号只在规则解析失败时采用 —— 规则解析对这两列是确定性的，
 * 没必要让模型重写一遍、再冒改错名字的风险。
 */
export async function previewManualBatch(input: PreviewInput): Promise<PreviewResult> {
  const now = input.now ?? new Date();
  const parsed = parseManualBatchText(input.text);

  if (parsed.length === 0) {
    return { items: [], mode: "fallback", notice: "没读到任何一行名单" };
  }

  const slotById = new Map(input.slots.map((s) => [s.id, s]));

  // ── 规则版：姓名/手机号 + 时间匹配 ─────────────────────────
  const items: BatchPreviewItem[] = parsed.map((line) => {
    const match = matchSlotsByTimeText(line.timeText, input.slots, now);
    const chosen = match.matches[0] ?? null;
    const candidates = match.loose
      .filter((s) => !chosen || s.id !== chosen.id)
      .slice(0, 5)
      .map((s) => ({ slotId: s.id, label: formatSlotLabelCN(s.startAt, s.endAt) }));

    let error = line.error;
    if (!error && !line.timeText) error = "没写时间";
    if (!error && match.matches.length === 0) {
      error = match.loose.length > 0 ? "只对到日期，没对上具体时刻" : "没对上任何时段";
    }

    return {
      raw: line.raw,
      name: line.name,
      phone: line.phone,
      timeText: line.timeText,
      slotId: chosen?.id ?? null,
      slotLabel: chosen ? formatSlotLabelCN(chosen.startAt, chosen.endAt) : null,
      candidates,
      error,
    };
  });

  // ── 模型版：只修 slotId（和规则解析失败的姓名/手机号）────────
  if (!getLlm().configured()) {
    return { items, mode: "fallback", notice: null };
  }

  try {
    const reply = await getLlm().chat({
      messages: buildPrompt(input, parsed.map((p) => p.raw)),
      tools: [],
      temperature: 0,
      maxTokens: 1200,
    });
    const data = parseJsonLoose(reply.content) as { entries?: LlmMapping[] } | null;
    const entries = Array.isArray(data?.entries) ? data!.entries! : null;
    if (!entries || entries.length !== items.length) {
      return { items, mode: "fallback", notice: "模型的解析条数对不上，已退回规则解析" };
    }

    const merged = items.map((item, i) => {
      const entry = entries[i] ?? {};
      const llmSlotId = typeof entry.slotId === "string" ? entry.slotId.trim() : "";
      const slot = llmSlotId ? slotById.get(llmSlotId) : undefined;

      // 模型只在规则解析失手时补姓名/手机号
      const name = item.name ?? normalizeManualName(String(entry.name ?? ""));
      const phoneCheck = normalizeManualPhone(
        item.phone ?? (typeof entry.phone === "string" ? entry.phone : ""),
      );

      if (item.name && !name) return item;
      if (item.phone && !phoneCheck.ok && !item.name) return item;

      if (slot) {
        return {
          ...item,
          name,
          phone: item.phone ?? phoneCheck.phone,
          slotId: slot.id,
          slotLabel: formatSlotLabelCN(slot.startAt, slot.endAt),
          // 模型给出了确定的时段 → 之前的「只对上日期」提示不再成立
          error: name ? null : "没认出姓名",
          candidates: item.candidates.filter((c) => c.slotId !== slot.id),
        };
      }
      return { ...item, name, phone: item.phone ?? phoneCheck.phone };
    });

    return { items: merged, mode: "llm", notice: null };
  } catch (error) {
    console.error(
      "[schedule-agent] llm failed",
      error instanceof Error ? error.message : error,
    );
    return { items, mode: "fallback", notice: "模型这会儿没响应，已用规则解析" };
  }
}
