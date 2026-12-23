import Link from "next/link";
import { rewardAmountText } from "@/domain/reward";
import type { CardView } from "@/server/experiments";

/**
 * 实验条目（文件页里的一行）。
 *
 * 和旧的 ExperimentCard 的区别不是"好不好看"，是结构：
 * 旧版每个实验是一张独立的带阴影卡片，一屏四条就有四层阴影 —— 那是模板感最强的结构。
 * 新版共用一张白纸，行与行之间只隔一条发丝线，读起来像一份招募清单。
 *
 * 金额固定右对齐成一列：扫读时眼睛沿右侧数字走，这是价目表的读法。
 */
export function ExpRow({ card }: { card: CardView }) {
  const online = card.mode === "ONLINE";
  const full = !online && card.remainingSeats === 0;
  // 只有真稀缺才挂标签。三席以上什么都不写 —— "名额充足" 属于废话
  const scarce = !online && card.remainingSeats > 0 && card.remainingSeats <= 2;

  const meta = [
    card.researcher.name,
    card.researcher.school,
    `${card.durationMin} 分钟`,
    online ? "线上" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Link href={`/experiments/${card.id}`} className="file-row flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h3 className="card-title truncate">{card.title}</h3>
        <p className="meta-text mt-1 truncate">{meta}</p>
        {!card.eligibility.ok ? (
          <p className="mt-1.5 text-[11px] leading-4 text-danger">{card.eligibility.message}</p>
        ) : null}
      </div>

      <div className="shrink-0 text-right">
        <p className="num text-[19px] font-semibold leading-none text-ink">
          {rewardAmountText(card.rewardText)}
        </p>
        {online ? (
          <p className="mt-1.5 text-[11px] leading-4 text-moss">随时可填</p>
        ) : full ? (
          <p className="mt-1.5 text-[11px] leading-4 text-ink-4">已约满</p>
        ) : scarce ? (
          <p className="num mt-1.5 text-[11px] leading-4 text-clay">剩 {card.remainingSeats} 席</p>
        ) : null}
      </div>
    </Link>
  );
}
