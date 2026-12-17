import { getStuckDays, listTemplate } from "@/server/queries";
import {
  addTemplateStageAction,
  deleteTemplateStageAction,
  moveTemplateStageAction,
  setTemplateLinksAction,
  updateSettingsAction,
  updateTemplateStageAction,
} from "@/app/actions";
import { Banner } from "@/components/ui";
import { ROLES, ROLE_LABELS } from "@/lib/permissions";

type Stage = Awaited<ReturnType<typeof listTemplate>>[number];

const trackName: Record<string, string> = { common: "Shared", text: "Text track", design: "Design track" };
const COLS = "grid grid-cols-[minmax(15rem,1fr)_6.5rem_5rem_5.5rem_6rem_5.5rem_4.5rem] items-center gap-3";
const gateRoleOptions = ROLES.filter((r) => r !== "production_manager" && r !== "executive" && r !== "senior_executive");

function StageChecklist({ stages, name, checked, exclude }: { stages: Stage[]; name: string; checked?: string[]; exclude?: string }) {
  return (
    <div className="max-h-44 overflow-y-auto rounded-md border border-line bg-white p-2 text-sm">
      {stages
        .filter((x) => x.key !== exclude)
        .map((x) => (
          <label key={x.id} className="flex items-center gap-2 py-0.5">
            <input type="checkbox" name={name} value={x.key} defaultChecked={checked?.includes(x.key)} />
            <span>{x.name}</span>
          </label>
        ))}
    </div>
  );
}

export default async function TemplateAdmin({ searchParams }: PageProps<"/admin/template">) {
  const q = await searchParams;
  const [stages, stuck] = await Promise.all([listTemplate(), getStuckDays()]);
  const nameOf = (k: string) => stages.find((x) => x.key === k)?.name ?? k;

  return (
    <div className="max-w-6xl">
      <h1 className="text-3xl font-semibold">Stages &amp; settings</h1>
      <p className="mt-1 text-sm text-muted">
        Changes here apply to <b>new projects</b>. Projects already running keep the stages they started with.
      </p>
      <div className="mt-5" />
      <Banner error={typeof q.error === "string" ? q.error : undefined} />

      <form action={updateSettingsAction} className="card mb-6 flex flex-wrap items-end gap-3 p-4">
        <div>
          <label className="label" htmlFor="stuckDays">Mark a stage as “stuck” after (days)</label>
          <input id="stuckDays" name="stuckDays" type="number" min={1} defaultValue={stuck} className="input w-32" />
        </div>
        <button className="btn">Save</button>
      </form>

      <details className="card mb-6 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-accent">Add a new stage</summary>
        <form action={addTemplateStageAction} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="new-name">Stage name</label>
            <input id="new-name" name="name" required className="input" placeholder="e.g. Cover Review" />
          </div>
          <div>
            <label className="label" htmlFor="new-track">Track</label>
            <select id="new-track" name="track" defaultValue="common" className="input">
              {Object.entries(trackName).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="new-days">Standard days</label>
            <input id="new-days" name="stdDays" type="number" min={0} max={365} defaultValue={2} className="input" />
          </div>
          <div>
            <p className="label">Starts after (tick all that apply)</p>
            <StageChecklist stages={stages} name="dependsOn" />
          </div>
          <div>
            <p className="label">Must finish before (leave empty = before handover)</p>
            <StageChecklist stages={stages} name="before" />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="skippable" /> Can be skipped by Admin / R&amp;D In-charge</label>
          <button className="btn sm:w-fit">Add stage</button>
        </form>
      </details>

      <div className="card overflow-x-auto">
        <div className="min-w-[58rem]">
          <div className={`${COLS} border-b border-line px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted`}>
            <span>Stage</span>
            <span>Track</span>
            <span>Std days</span>
            <span>Skippable</span>
            <span>Repeatable</span>
            <span>Round limit</span>
            <span />
          </div>
          <ul className="divide-y divide-line">
            {stages.map((s, i) => (
              <li key={s.id} id={`stage-${s.id}`} className="py-1">
                <form action={updateTemplateStageAction} className={`${COLS} px-3 py-2`}>
                  <input type="hidden" name="id" value={s.id} />
                  <div>
                    <input name="name" defaultValue={s.name} aria-label="Stage name" className="input py-1" />
                    {(s.isGate || s.isAcceptance) && <span className="text-xs text-muted">{s.isAcceptance ? "Production acceptance" : "Sign-off"}</span>}
                  </div>
                  <span className="text-sm text-muted">{trackName[s.track]}</span>
                  <input name="stdDays" type="number" min={0} max={365} defaultValue={s.stdDays} aria-label={`${s.name} standard days`} className="input py-1" />
                  <label className="pl-3"><input type="checkbox" name="skippable" defaultChecked={s.skippable} disabled={s.isAcceptance} aria-label={`${s.name} skippable`} /></label>
                  <label className="pl-3"><input type="checkbox" name="repeatable" defaultChecked={s.repeatable} aria-label={`${s.name} repeatable`} /></label>
                  <input name="maxRounds" type="number" min={1} defaultValue={s.maxRounds ?? ""} placeholder="none" aria-label={`${s.name} round limit`} className="input py-1" />
                  <button className="btn-ghost">Save</button>
                </form>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 pb-2 text-xs">
                  <span className="text-muted">After: {s.dependsOn.length ? s.dependsOn.map(nameOf).join(", ") : "nothing (starts the project)"}</span>
                  <span className="ml-auto flex items-center gap-2">
                    <form action={moveTemplateStageAction}>
                      <input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="up" />
                      <button className="text-accent hover:underline disabled:text-stone-300 disabled:no-underline" disabled={i === 0} aria-label={`Move ${s.name} up`}>↑ Up</button>
                    </form>
                    <form action={moveTemplateStageAction}>
                      <input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="down" />
                      <button className="text-accent hover:underline disabled:text-stone-300 disabled:no-underline" disabled={i === stages.length - 1} aria-label={`Move ${s.name} down`}>↓ Down</button>
                    </form>
                    {!s.isAcceptance && (
                      <form action={deleteTemplateStageAction}>
                        <input type="hidden" name="id" value={s.id} />
                        <button className="text-red-700 hover:underline" aria-label={`Delete ${s.name}`}>Delete</button>
                      </form>
                    )}
                  </span>
                </div>

                <details className="px-3 pb-2">
                  <summary className="cursor-pointer text-xs font-medium text-accent">Edit order, track and sign-off</summary>
                  <form action={setTemplateLinksAction} className="mt-2 grid gap-3 rounded-lg bg-stone-50 p-3 sm:grid-cols-2">
                    <input type="hidden" name="id" value={s.id} />
                    <div>
                      <p className="label">Starts after</p>
                      <StageChecklist stages={stages} name="dependsOn" checked={s.dependsOn} exclude={s.key} />
                    </div>
                    <div className="space-y-3">
                      <div>
                        <label className="label" htmlFor={`track-${s.id}`}>Track</label>
                        <select id={`track-${s.id}`} name="track" defaultValue={s.track} className="input">
                          {Object.entries(trackName).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      </div>
                      {!s.isAcceptance && (
                        <>
                          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isGate" defaultChecked={s.isGate} /> Sign-off stage (needs approval)</label>
                          <div>
                            <p className="label">Who can approve</p>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                              {gateRoleOptions.map((r) => (
                                <label key={r} className="flex items-center gap-1"><input type="checkbox" name="gateRoles" value={r} defaultChecked={s.gateRoles.includes(r)} /> {ROLE_LABELS[r]}</label>
                              ))}
                            </div>
                            <p className="mt-1 text-xs text-muted">Admin can always approve.</p>
                          </div>
                        </>
                      )}
                    </div>
                    <button className="btn sm:w-fit">Save changes</button>
                  </form>
                </details>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
