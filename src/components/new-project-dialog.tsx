"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { createProjectAction } from "@/app/actions";
import { FormSelect } from "@/components/form-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface FlowOption {
  id: number;
  name: string;
  stageCount: number;
  isDefault: boolean;
}

/** The "New project" form as a dialog: three questions, everything else is filled in on the project page. */
export function NewProjectDialog({ open, onOpenChange, flows }: { open: boolean; onOpenChange: (open: boolean) => void; flows: FlowOption[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const path = usePathname();
  const first = flows.find((f) => f.isDefault) ?? flows[0];

  // Once the new project's page has opened, close the dialog.
  useEffect(() => {
    onOpenChange(false);
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setError(null);
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>Just the basics. Section, handover date, responsible person and the rest are added on the project page.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            setError(null);
            start(async () => {
              const res = await createProjectAction(fd);
              if (res?.error) setError(res.error);
            });
          }}
        >
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="space-y-2">
            <Label htmlFor="np-title">Title</Label>
            <Input id="np-title" name="title" required autoFocus placeholder="e.g. Class 5 All in one" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="np-edition">Edition</Label>
            <Input id="np-edition" name="edition" placeholder="e.g. Edition 2027" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="np-flow">Flow</Label>
            <FormSelect id="np-flow" name="flowId" required defaultValue={first ? String(first.id) : ""} placeholder="Choose a flow" options={flows.map((f) => ({ value: String(f.id), label: `${f.name} (${f.stageCount} steps)` }))} />
            <p className="text-xs text-muted-foreground">The project will follow the steps of this flow.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const Ctx = createContext<(() => void) | null>(null);

/** Gives any button in the app the power to open the New project dialog. */
export function NewProjectProvider({ flows, children }: { flows: FlowOption[]; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Ctx.Provider value={() => setOpen(true)}>
      {children}
      {flows.length > 0 && <NewProjectDialog open={open} onOpenChange={setOpen} flows={flows} />}
    </Ctx.Provider>
  );
}

export const useOpenNewProject = () => useContext(Ctx);

export function NewProjectButton() {
  const open = useOpenNewProject();
  return <Button onClick={() => open?.()}>New project</Button>;
}
