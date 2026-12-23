import { cn } from "@/lib/cn";

/**
 * 学生认证徽章：所有展示姓名的位置都跟在名字后面。
 *
 * 规范 `.profile` 的 verifiedTag 明确要求**绿系**，禁止蓝紫 —— 整站只有一个强调色，
 * 冒出一个蓝色标签会把单一强调色体系打破。原来是 verify-tint 蓝底 + 蓝色字，
 * 而且用了 pill 圆角；现在改 4px 方角 + moss 底字 + 10/600。
 */
export function VerifiedBadge({
  verified,
  className,
}: {
  verified: boolean;
  className?: string;
}) {
  if (!verified) return null;
  return (
    <span
      className={cn(
        "rounded-[4px] bg-moss-tint px-1.5 py-0.5 align-middle text-[10px] font-semibold text-moss",
        className,
      )}
      title="已完成学生认证"
    >
      已认证
    </span>
  );
}

export function StatusPill({
  tone,
  children,
}: {
  tone: "moss" | "clay" | "warn" | "danger" | "grey" | "verify";
  children: React.ReactNode;
}) {
  const map: Record<string, string> = {
    moss: "bg-moss-tint text-moss",
    clay: "bg-clay-tint text-clay",
    warn: "bg-[#f8efdd] text-warn",
    danger: "bg-[#f9e9e6] text-danger",
    grey: "bg-mist text-ink-soft",
    verify: "bg-verify-tint text-verify",
  };
  return <span className={cn("chip", map[tone])}>{children}</span>;
}
