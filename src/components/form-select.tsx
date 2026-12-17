"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface Option {
  value: string;
  label: string;
}

/** shadcn Select that posts its value with a normal <form>. */
export function FormSelect({
  name,
  options,
  defaultValue,
  placeholder = "Select…",
  className,
  id,
  required,
  size,
  onValueChange,
}: {
  name: string;
  options: Option[];
  defaultValue?: string;
  placeholder?: string;
  className?: string;
  id?: string;
  required?: boolean;
  size?: "sm" | "default";
  onValueChange?: (value: string) => void;
}) {
  return (
    <Select name={name} defaultValue={defaultValue ?? ""} items={options} required={required} onValueChange={onValueChange ? (v) => onValueChange(String(v ?? "")) : undefined}>
      <SelectTrigger id={id} size={size} className={cn("w-full", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
