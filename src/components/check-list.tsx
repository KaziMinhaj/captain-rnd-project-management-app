"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

/** Scrollable group of checkboxes posted under one field name. */
export function CheckList({
  name,
  items,
  checked = [],
  className = "max-h-44",
}: {
  name: string;
  items: { value: string; label: string }[];
  checked?: string[];
  className?: string;
}) {
  return (
    <div className={`${className} space-y-2 overflow-y-auto rounded-lg border p-3`}>
      {items.map((it) => {
        const id = `${name}-${it.value}-${Math.abs(hash(items.map((i) => i.value).join()))}`;
        return (
          <div key={it.value} className="flex items-center gap-2">
            <Checkbox id={id} name={name} value={it.value} defaultChecked={checked.includes(it.value)} />
            <Label htmlFor={id} className="font-normal">
              {it.label}
            </Label>
          </div>
        );
      })}
    </div>
  );
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
