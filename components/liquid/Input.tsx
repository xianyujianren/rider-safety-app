"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

export function Input({ label, hint, className, id, ...props }: InputProps) {
  const uid = useId();
  const inputId = id ?? `lg-input-${uid}`;

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-sm font-medium text-[#202929]/90">
        {label}
      </label>
      <input
        id={inputId}
        aria-describedby={hint ? `${inputId}-hint` : undefined}
        className={cn(
          "w-full min-h-[44px] rounded-xl px-4 text-[#202929] placeholder:text-[#202929]/40",
          "bg-white/90 border border-[#202929]/15",
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#557b79]",
          className
        )}
        {...props}
      />
      {hint && (
        <p id={`${inputId}-hint`} className="text-xs text-[#202929]/55">
          {hint}
        </p>
      )}
    </div>
  );
}
