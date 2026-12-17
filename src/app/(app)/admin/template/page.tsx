import { ChevronDown, ChevronUp, GitBranch, Plus, Trash2 } from "lucide-react";
import { getStuckDays, listTemplate } from "@/server/queries";
import {
  addTemplateStageAction,
  deleteTemplateStageAction,
  moveTemplateStageAction,
  setTemplateLinksAction,
  updateSettingsAction,
  updateTemplateStageAction,
} from "@/app/actions";
import { ActionDialog } from "@/components/action-dialog";
import { CheckList } from "@/components/check-list";
import { FormSelect } from "@/components/form-select";
import { Banner, PageHeader, Tag } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROLES, ROLE_LABELS } from "@/lib/permissions";

type Stage = Awaited<ReturnType<typeof listTemplate>>[number];

const trackName: Record<string, string> = { common: "Shared", text: "Text track", design: "Design track" };
const trackOptions = Object.entries(trackName).map(([value, label]) => ({ value, label }));
const COLS = "md:grid md:grid-cols-[minmax(14rem,1fr)_6.5rem_5.5rem_5.5rem_6rem_5.5rem_4.5rem] md:items-center md:gap-3";
const gateRoleOptions = ROLES.filter((r) => r === "admin" || r === "rnd_incharge" || r === "section_head");

const asItems = (stages: Stage[], exclude?: string) => stages.filter((x) => x.key !== exclude).map((x) => ({ value: x.key, label: x.name }));

export default async function TemplateAdmin({ searchParams }: PageProps<"/admin/template">) {
  const q = await searchParams;
  const [stages, stuck] = await Promise.all([listTemplate(), getStuckDays()]);
  const nameOf = (k: string) => stages.find((x) => x.key === k)?.name ?? k;

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title="Stages & settings" description={<>Changes here apply to <b>new projects</b>. Projects already running keep the stages they started with.</>}>
        <ActionDialog trigger={<><Plus /> Add stage</>} triggerVariant="default" triggerSize="default" title="Add a stage" description="Choose where it fits in the flow." action={addTemplateStageAction} submitLabel="Add stage" contentClassName="sm:max-w-2xl">
          <div className="space-y-2">
            <Label htmlFor="new-name">Stage name</Label>
            <Input id="new-name" name="name" required placeholder="e.g. Cover Review" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="new-track">Track</Label>
              <FormSelect id="new-track" name="track" defaultValue="common" options={trackOptions} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-days">Standard days</Label>
              <Input id="new-days" name="stdDays" type="number" min={0} max={365} defaultValue={2} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Starts after</Label>
              <CheckList name="dependsOn" items={asItems(stages)} />
            </div>
            <div className="space-y-2">
              <Label>Must finish before</Label>
              <CheckList name="before" items={asItems(stages)} />
              <p className="text-xs text-muted-foreground">Leave empty to finish before the handover.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="new-skip" name="skippable" />
            <Label htmlFor="new-skip" className="font-normal">
              Can be skipped by Admin / R&amp;D In-charge
            </Label>
          </div>
        </ActionDialog>
      </PageHeader>
      <Banner error={typeof q.error === "string" ? q.error : undefined} />

      <Card>
        <CardHeader>
          <CardTitle>Stuck threshold</CardTitle>
          <CardDescription>A stage is marked “stuck” when it has been with the same person this long.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={updateSettingsAction} className="flex items-end gap-3">
            <div className="space-y-2">
              <Label htmlFor="stuckDays">Days</Label>
              <Input id="stuckDays" name="stuckDays" type="number" min={1} defaultValue={stuck} className="w-28" />
            </div>
            <Button type="submit">Save</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Stages</CardTitle>
          <CardDescription>{stages.length} stages in the default flow.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <div className="overflow-x-auto">
            <div className="min-w-[56rem]">
              <div className={`${COLS} hidden border-y bg-muted/40 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground`}>
                <span>Stage</span>
                <span>Track</span>
                <span>Std days</span>
                <span>Skippable</span>
                <span>Repeatable</span>
                <span>Round limit</span>
                <span />
              </div>
              <ul className="divide-y border-t">
                {stages.map((s, i) => (
                  <li key={s.id} id={`stage-${s.id}`} className="scroll-mt-20 px-4 py-3">
                    <form action={updateTemplateStageAction} className={COLS}>
                      <input type="hidden" name="id" value={s.id} />
                      <div className="space-y-1">
                        <Input name="name" defaultValue={s.name} aria-label="Stage name" />
                        {(s.isGate || s.isAcceptance) && <Tag tone="violet">{s.isAcceptance ? "Production acceptance" : "Sign-off"}</Tag>}
                      </div>
                      <span className="text-sm text-muted-foreground">{trackName[s.track]}</span>
                      <Input name="stdDays" type="number" min={0} max={365} defaultValue={s.stdDays} aria-label={`${s.name} standard days`} />
                      <label className="flex items-center gap-2 pl-3 text-sm md:pl-4">
                        <Checkbox name="skippable" defaultChecked={s.skippable} disabled={s.isAcceptance} aria-label={`${s.name} skippable`} />
                        <span className="md:hidden">Skippable</span>
                      </label>
                      <label className="flex items-center gap-2 pl-3 text-sm md:pl-4">
                        <Checkbox name="repeatable" defaultChecked={s.repeatable} aria-label={`${s.name} repeatable`} />
                        <span className="md:hidden">Repeatable</span>
                      </label>
                      <Input name="maxRounds" type="number" min={1} defaultValue={s.maxRounds ?? ""} placeholder="none" aria-label={`${s.name} round limit`} />
                      <Button type="submit" variant="outline" size="sm">
                        Save
                      </Button>
                    </form>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>After: {s.dependsOn.length ? s.dependsOn.map(nameOf).join(", ") : "nothing (starts the project)"}</span>
                      <span className="ml-auto flex items-center gap-1">
                        <ActionDialog trigger={<><GitBranch /> Order &amp; sign-off</>} title={`Edit “${s.name}”`} description="Change what it starts after, its track, and whether it needs a sign-off." action={setTemplateLinksAction} submitLabel="Save changes" contentClassName="sm:max-w-2xl">
                          <input type="hidden" name="id" value={s.id} />
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                              <Label>Starts after</Label>
                              <CheckList name="dependsOn" items={asItems(stages, s.key)} checked={s.dependsOn} />
                            </div>
                            <div className="space-y-4">
                              <div className="space-y-2">
                                <Label htmlFor={`track-${s.id}`}>Track</Label>
                                <FormSelect id={`track-${s.id}`} name="track" defaultValue={s.track} options={trackOptions} />
                              </div>
                              {!s.isAcceptance && (
                                <>
                                  <div className="flex items-center gap-2">
                                    <Checkbox id={`gate-${s.id}`} name="isGate" defaultChecked={s.isGate} />
                                    <Label htmlFor={`gate-${s.id}`} className="font-normal">
                                      Sign-off stage (needs approval)
                                    </Label>
                                  </div>
                                  <div className="space-y-2">
                                    <Label>Who can approve</Label>
                                    <CheckList className="" name="gateRoles" items={gateRoleOptions.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} checked={s.gateRoles} />
                                    <p className="text-xs text-muted-foreground">Admin can always approve.</p>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </ActionDialog>
                        <form action={moveTemplateStageAction}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="dir" value="up" />
                          <Button type="submit" variant="ghost" size="icon-sm" disabled={i === 0} aria-label={`Move ${s.name} up`}>
                            <ChevronUp />
                          </Button>
                        </form>
                        <form action={moveTemplateStageAction}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="dir" value="down" />
                          <Button type="submit" variant="ghost" size="icon-sm" disabled={i === stages.length - 1} aria-label={`Move ${s.name} down`}>
                            <ChevronDown />
                          </Button>
                        </form>
                        {!s.isAcceptance && (
                          <ActionDialog trigger={<Trash2 aria-label={`Delete ${s.name}`} />} triggerSize="icon-sm" title={`Delete “${s.name}”?`} description="Stages after it will connect to the stages before it. Running projects are not affected." action={deleteTemplateStageAction} submitLabel="Delete stage" submitVariant="destructive">
                            <input type="hidden" name="id" value={s.id} />
                          </ActionDialog>
                        )}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
