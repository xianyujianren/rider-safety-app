import { cn } from "@/lib/utils";

/** tinted 层：短菜单、浮层，半透但不折射，保证字压得住背景 */
export function Tinted({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("lg-tinted", className)} {...props} />;
}
