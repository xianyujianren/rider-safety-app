"use client";

import { forwardRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const styles = cva(
  "inline-flex items-center justify-center gap-2 min-h-[44px] rounded-full font-medium transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#557b79] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f3f2ed] disabled:opacity-50 disabled:cursor-not-allowed",
  {
    variants: {
      variant: {
        primary: "bg-[#1f3a3f] text-white hover:bg-[#24464c]",
        glass: "lg-surface text-white hover:bg-white/20",
        outline:
          "bg-transparent text-[#202929] border border-[#202929]/15 hover:bg-[#202929]/5",
        tinted: "lg-tinted text-[#202929] hover:bg-[#eef3f0]",
      },
      size: {
        sm: "px-4 text-sm",
        md: "px-5 text-sm",
        lg: "px-6 text-base",
      },
    },
    defaultVariants: { variant: "glass", size: "md" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof styles> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, ...props },
  ref
) {
  return <button ref={ref} className={cn(styles({ variant, size }), className)} {...props} />;
});
