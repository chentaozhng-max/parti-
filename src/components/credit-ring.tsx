import { cn } from "@/lib/cn";

/**
 * 信誉分环形。分值本身就是这个产品最重要的自我认知指标，所以给了它一个独立构件，
 * 而不是塞进文字行里。
 *
 * 两种用法：
 * - 大号（默认 96）放在信誉明细页，环里同时写「信誉分」三个字；
 * - 小号（44 / stroke 3.5 / 无标签）放在「我的」页的 scoreCard 里。
 *   规范要求那一屏的信誉环是**唯一的大号焦点**，但尺寸本身不大 ——
 *   靠"全页只有它是彩色图形"而不是靠体积来立焦点，所以环里只留数字，标签交给右边的文字。
 */
export function CreditRing({
  score,
  size = 96,
  label = "信誉分",
  stroke,
  valueSize,
  className,
}: {
  score: number;
  size?: number;
  /** 传 null 只画环和数字，不画环下的标签 */
  label?: string | null;
  /** 环的线宽；不给就按尺寸推（大环 7 / 小环 5） */
  stroke?: number;
  /** 环里数字的字号；不给就按尺寸推 */
  valueSize?: number;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const ringStroke = stroke ?? (size >= 80 ? 7 : 5);
  const radius = (size - ringStroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);
  const tone = clamped < 60 ? "var(--danger)" : clamped < 80 ? "var(--warn)" : "var(--moss)";

  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label ?? "信誉分"} ${clamped} 分，满分 100`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          // 规范：轨迹用 rgba(23,27,25,.07)，不留空。原来的 var(--line) 是 .10，比规范重一档
          stroke="rgba(23,27,25,.07)"
          strokeWidth={ringStroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth={ringStroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset .6s cubic-bezier(.2,.7,.3,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="num font-semibold leading-none"
          style={{ fontSize: valueSize ?? (size >= 80 ? 26 : 17), color: tone }}
        >
          {clamped}
        </span>
        {label ? <span className="mt-1 text-[10px] text-ink-soft">{label}</span> : null}
      </div>
    </div>
  );
}
