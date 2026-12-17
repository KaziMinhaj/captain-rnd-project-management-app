"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Variant = "default" | "outline" | "secondary" | "ghost" | "destructive" | "link";

/**
 * A button that opens a dialog containing a form posted to a server action.
 * The dialog closes as soon as the form is submitted; the page then reloads
 * (or shows the error banner) when the action redirects.
 */
export function ActionDialog({
  trigger,
  title,
  description,
  action,
  submitLabel = "Save",
  triggerVariant = "ghost",
  submitVariant = "default",
  triggerSize = "sm",
  contentClassName,
  children,
}: {
  triggerSize?: "default" | "sm" | "xs" | "icon-sm";
  contentClassName?: string;
  trigger: React.ReactNode;
  title: string;
  description?: string;
  action: (formData: FormData) => void | Promise<void>;
  submitLabel?: string;
  triggerVariant?: Variant;
  submitVariant?: Variant;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant={triggerVariant} size={triggerSize} />}>{trigger}</DialogTrigger>
      <DialogContent className={cn("max-h-[90vh] overflow-y-auto sm:max-w-md", contentClassName)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form
          action={(fd) => {
            setOpen(false);
            return action(fd);
          }}
          className="space-y-4"
        >
          {children}
          <DialogFooter>
            <Button type="submit" variant={submitVariant}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
