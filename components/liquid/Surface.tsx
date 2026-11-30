import { cn } from "@/lib/utils";

/** 玻璃面：可折射，适合压在场景上的容器 / 导航条 */
export function Surface({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("lg-surface", className)} {...props} />;
}
