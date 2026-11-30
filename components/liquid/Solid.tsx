import { cn } from "@/lib/utils";

/** 阅读卡：实心不折射。长文本、表格、明细一律用它 */
export function Solid({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("lg-solid rounded-[24px] p-6", className)} {...props} />;
}
