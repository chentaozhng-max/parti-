import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * 设置行组（规范 `.rows`）。
 *
 * 为什么是"行"不是"按钮"：整页的焦点只有信誉环一个，所有导航动作都得弱于它。
 * 一列全宽大胶囊按钮会把注意力从环上抢走，而且六七个按钮叠起来像设置面板。
 *
 * 行右侧只允许放**一个**信息 + 一个箭头（规范原话），所以 `note` 和 `tag` 二选一：
 * 传了 tag 就不画 note。
 */
export function Rows({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "divide-y divide-line-soft overflow-hidden rounded-card bg-surface shadow-outline",
        className,
      )}
    >
      {children}
    </div>
  );
}

const rowBase =
  "flex w-full items-center gap-2 px-4 py-[13px] text-left transition-colors active:bg-[rgba(23,27,25,0.022)]";

export function Row({
  title,
  href,
  onClick,
  note,
  tag,
  danger,
  trailing,
  chevron = true,
}: {
  title: string;
  href?: string;
  onClick?: () => void;
  /** 右侧的次要信息（11px 灰字），例如「已认证」 */
  note?: string;
  /** 右侧的计数标签（clay 8% 底 + clay 字），例如「3 份」；和 note 互斥 */
  tag?: string;
  /** 危险动作只用文字色，不做整行红底（规范 .act-row） */
  danger?: boolean;
  /** 右侧自定义内容，给了就不画 note/tag/chevron */
  trailing?: React.ReactNode;
  chevron?: boolean;
}) {
  const body = (
    <>
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-[13px] font-medium",
          danger ? "text-danger" : "text-ink",
        )}
      >
        {title}
      </span>
      {trailing ?? (
        <>
          {tag ? (
            <span className="num shrink-0 rounded-[4px] bg-[rgba(157,90,53,0.08)] px-1.5 py-0.5 text-[10px] font-semibold text-clay">
              {tag}
            </span>
          ) : note ? (
            <span className="shrink-0 text-[11px] text-ink-4">{note}</span>
          ) : null}
          {chevron ? <ChevronRight size={16} className="shrink-0 text-ink-4" strokeWidth={2} /> : null}
        </>
      )}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={rowBase}>
        {body}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={rowBase}>
      {body}
    </button>
  );
}
