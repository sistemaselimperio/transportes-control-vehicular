"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ClipboardList, FilePlus, FileText, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ActionMenu } from "@/modules/petty-cash/ui/action-menu";
import { ConfirmDeleteDialog } from "@/modules/petty-cash/ui/confirm-delete-dialog";
import { deleteTemplateAction } from "../application/document-actions";
import type { TemplateView } from "../application/document-queries";
import { groupTemplates } from "../domain/document-lists";
import { categoryLabel, draftTemplate } from "../domain/document-text";
import { sampleInput } from "../domain/special-sample";
import { sortByUsage, templateUsage } from "../domain/document-usage";
import type { DocumentCompany } from "../domain/document-types";
import { ListSearch } from "./document-row-list";
import { specialDocFor } from "./special-docs";
import { TemplateForm } from "./template-form";

const ALL = "__all__";

/**
 * "Documentos base": the types on the left ("Todos" first, each with its count, the chosen one on a pale tint) and the
 * documents of that type on the right, each with its type, company, a visible "Usar" and the rest in the row menu.
 */
export function DocumentTemplatesTab({
  templates,
  history,
  shared,
  companies,
  onUse,
  onDeleted,
  onDone,
}: {
  templates: readonly TemplateView[];
  history: ReadonlyArray<{ templateId: string | null; createdAt: string }>;
  shared: ReadonlyArray<{ kind: string; createdAt: string }>;
  companies: readonly DocumentCompany[];
  onUse: (template: TemplateView) => void;
  onDeleted: (id: string) => void;
  onDone: (message: string) => void;
}) {
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<TemplateView | null>(null);
  const [deleting, setDeleting] = useState<TemplateView | null>(null);
  const [previewing, setPreviewing] = useState<TemplateView | null>(null);

  const companyName = (id: string | null) => (id ? (companies.find((c) => c.id === id)?.name ?? "—") : "Todas las empresas");
  const groups = groupTemplates(templates, term);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  // A type emptied by the search falls back to "Todos", so the list never goes blank without a reason.
  const current = category === ALL || groups.some((g) => g.category === category) ? category : ALL;
  // Most used first (PDFs generated plus links shared), so the everyday documents are the first ones seen.
  const usage = useMemo(() => templateUsage(templates, history, shared), [templates, history, shared]);
  const shown = sortByUsage(current === ALL ? groups.flatMap((g) => g.items) : (groups.find((g) => g.category === current)?.items ?? []), usage);
  const menuFor = (t: TemplateView) => (
    <ActionMenu
      label={`Acciones de ${t.name}`}
      items={[
        // The special documents do not use the text of their template: they are not edited.
        ...(specialDocFor(t) ? [] : [{ label: "Editar", icon: Pencil, onSelect: () => setEditing(t) }]),
        { label: "Eliminar", icon: Trash2, onSelect: () => setDeleting(t), destructive: true },
      ]}
    />
  );

  const logoOf = (t: TemplateView) => (t.companyId ? (companies.find((c) => c.id === t.companyId)?.logoPath ?? null) : null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold">Documentos base</h2>
        <ListSearch value={term} onChange={setTerm} label="Buscar documento base" placeholder="Buscar por nombre" className="min-w-0 basis-full sm:ml-auto sm:basis-80" />
        <Button type="button" variant="outline" className="h-11 gap-2 px-4 max-sm:w-full md:h-10" onClick={() => setCreating(true)}>
          <FilePlus aria-hidden /> Nueva plantilla
        </Button>
      </div>

      {templates.length === 0 ? (
        <div className="panel flex flex-col items-center gap-3 p-8 text-center">
          <p className="text-sm text-muted-foreground">Aún no hay documentos base.</p>
        </div>
      ) : (
        <>
          {/* The types as chips; the chosen one on a pale tint of the brand colour. */}
          <nav aria-label="Tipos de documento">
            <ul className="flex flex-wrap gap-2">
              {[{ category: ALL, label: "Todos", count: total }, ...groups.map((g) => ({ category: g.category, label: g.label, count: g.items.length }))].map((c) => {
                const selected = c.category === current;
                return (
                  <li key={c.category}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setCategory(c.category)}
                      className={cn(
                        "flex h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9",
                        selected ? "border-primary/40 bg-primary/12 font-semibold text-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {c.label}
                      <span className="num text-xs opacity-70">{c.count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {shown.length === 0 ? (
            <p className="panel p-6 text-center text-sm text-muted-foreground">Ningún documento base coincide con la búsqueda.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
              {shown.map((t) => (
                <li key={t.id} className="group min-w-0 rounded-2xl bg-muted/60 p-2.5 transition-colors duration-200 hover:bg-primary/10 sm:p-3">
                  {/* The heading of the box: a seal of the kind of document and its title (two lines at most, the same height on every box). */}
                  <div className="mb-2 flex min-h-8 items-center gap-2">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-transform duration-200 group-hover:scale-105">
                      {specialDocFor(t) ? <ClipboardList className="size-3.5" aria-hidden /> : <FileText className="size-3.5" aria-hidden />}
                    </span>
                    <p className="line-clamp-2 min-w-0 text-[13px] leading-tight font-semibold" title={t.name}>
                      {t.name}
                    </p>
                  </div>
                  <div className="relative">
                    {/* The sheet: a thumbnail of the real document; a click opens it whole. */}
                    <button
                      type="button"
                      onClick={() => setPreviewing(t)}
                      aria-label={`Ver ${t.name}`}
                      className="block w-full cursor-pointer rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <SheetThumb template={t} logo={logoOf(t)} companies={companies} />
                    </button>
                    {/* Quick actions float over the sheet on hover (always shown on touch screens). */}
                    <div className="pointer-events-none absolute inset-x-2 top-2 flex justify-end opacity-0 transition-opacity duration-150 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100">
                      <div className="rounded-lg bg-popover shadow-soft">{menuFor(t)}</div>
                    </div>
                    <div className="pointer-events-none absolute inset-x-4 bottom-4 flex translate-y-1 justify-center opacity-0 transition-[opacity,transform] duration-150 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 sm:inset-x-6 sm:bottom-6 [@media(hover:none)]:hidden">
                      <Button type="button" className="h-10 w-full shadow-soft" onClick={() => onUse(t)}>
                        Usar
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <TemplatePreviewDialog
        template={previewing}
        logo={previewing ? logoOf(previewing) : null}
        meta={previewing ? [categoryLabel(previewing.category), companyName(previewing.companyId)].join(" · ") : ""}
        companies={companies}
        onClose={() => setPreviewing(null)}
        onUse={(t) => {
          setPreviewing(null);
          onUse(t);
        }}
        onEdit={(t) => {
          setPreviewing(null);
          setEditing(t);
        }}
        onDelete={(t) => {
          setPreviewing(null);
          setDeleting(t);
        }}
      />
      <SlideOver open={creating} onOpenChange={setCreating} title="Nueva plantilla" wide>
        <TemplateForm
          companies={companies}
          onDone={(message) => {
            setCreating(false);
            onDone(message);
          }}
          onCancel={() => setCreating(false)}
        />
      </SlideOver>
      <SlideOver open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} title="Editar documento base" description={editing?.name} wide>
        {editing && (
          <TemplateForm
            template={editing}
            companies={companies}
            onDone={(message) => {
              setEditing(null);
              onDone(message);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </SlideOver>
      <ConfirmDeleteDialog
        open={deleting !== null}
        title="Eliminar documento base"
        description={deleting?.name}
        warning="Se borra el documento base. Los PDF ya generados y su historial no se modifican."
        action={() => deleteTemplateAction(deleting!.id)}
        onClose={() => setDeleting(null)}
        onDone={(message) => {
          if (deleting) onDeleted(deleting.id);
          onDone(message);
        }}
      />
    </div>
  );
}

/** The width a special document is drawn at before it is shrunk into its thumbnail (its widest one, the payroll, needs ~50rem). */
const SHEET_WIDTH = 880;

/** The scale that fits content `width` pixels wide into the measured element, kept up to date as it resizes. */
function useFitScale(width: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [width]);
  return { ref, scale };
}

/** A miniature of the document as a sheet of paper: its company logo and the first lines of its text. */
function SheetThumb({ template, logo, companies }: { template: TemplateView; logo: string | null; companies: readonly DocumentCompany[] }) {
  const ui = specialDocFor(template);
  const text = ui ? "" : draftTemplate(template.body).slice(0, 700);
  const { ref: sheetRef, scale } = useFitScale(SHEET_WIDTH);
  return (
    <div
      aria-hidden
      className="relative mx-auto aspect-[3/4] w-full overflow-hidden rounded-sm bg-card p-[9%] text-left shadow-sm ring-1 ring-border/70 transition-transform duration-200 group-hover:-translate-y-0.5"
    >
      {logo && !ui && (
        // eslint-disable-next-line @next/next/no-img-element -- guarded API route, not a static asset
        <img src={logo} alt="" className="mb-[8%] h-[9%] max-w-[55%] object-contain object-left" />
      )}
      {ui ? (
        // The real document drawn at full size for a blank employee, shrunk to the width of the sheet.
        <div ref={sheetRef} className="pointer-events-none absolute inset-0">
          <div className="absolute top-0 left-0 origin-top-left p-10 text-sm leading-relaxed" style={{ width: SHEET_WIDTH, transform: `scale(${scale})` }}>
            <ui.Preview
              input={sampleInput(
                ui.spec,
                companies,
                companies.find((c) => c.id === template.companyId),
              )}
              logo={logo}
            />
          </div>
        </div>
      ) : text ? (
        <p className="text-[6px] leading-[1.55] whitespace-pre-line text-foreground/70 sm:text-[6.5px]">{text}</p>
      ) : (
        <div className="space-y-[5%] pt-[4%]">
          {[100, 92, 96, 70, 88, 94, 60].map((w, i) => (
            <div key={i} className="h-[3px] rounded-full bg-muted" style={{ width: `${w}%` }} />
          ))}
        </div>
      )}
    </div>
  );
}

/** The whole document in a centred popup, with its actions. */
function TemplatePreviewDialog({
  template,
  logo,
  meta,
  onClose,
  onUse,
  onEdit,
  onDelete,
  companies,
}: {
  template: TemplateView | null;
  logo: string | null;
  meta: string;
  onClose: () => void;
  onUse: (t: TemplateView) => void;
  onEdit: (t: TemplateView) => void;
  onDelete: (t: TemplateView) => void;
  companies: readonly DocumentCompany[];
}) {
  const ui = template ? specialDocFor(template) : undefined;
  const special = Boolean(ui);
  const text = template && !special ? draftTemplate(template.body) : "";
  return (
    <Dialog.Root open={template !== null} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-foreground/35 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        {/* As tall as the document; a document taller than the screen scrolls inside, between a fixed title and actions. */}
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[92dvh] w-[min(64rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-soft outline-none transition-[opacity,scale] duration-200 ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none">
          {template && (
            <>
              <header className="flex shrink-0 items-start justify-between gap-3 border-b px-5 py-4">
                <div className="min-w-0">
                  <Dialog.Title className="text-base leading-snug font-semibold tracking-tight">{template.name}</Dialog.Title>
                  <Dialog.Description className="mt-0.5 text-sm text-muted-foreground">{meta}</Dialog.Description>
                </div>
                <Dialog.Close
                  aria-label="Cerrar"
                  className="-mt-1.5 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <X className="size-5" aria-hidden />
                </Dialog.Close>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-muted/60 p-3 sm:p-6">
                <article className="mx-auto max-w-[60rem] rounded-sm bg-card p-6 text-sm leading-relaxed shadow-sm ring-1 ring-border/70 sm:p-10">
                  {logo && !ui && (
                    // eslint-disable-next-line @next/next/no-img-element -- guarded API route, not a static asset
                    <img src={logo} alt="Logo de la empresa" className="mb-6 h-14 object-contain" />
                  )}
                  {ui ? (
                    <>
                      <p className="mb-6 flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                        <ClipboardList className="size-4 shrink-0" aria-hidden /> Al usarlo eliges el empleado y completas los datos en un formulario.
                      </p>
                      <ui.Preview
                        input={sampleInput(
                          ui.spec,
                          companies,
                          companies.find((c) => c.id === template.companyId),
                        )}
                        logo={logo}
                      />
                    </>
                  ) : text ? (
                    <p className="whitespace-pre-line">{text}</p>
                  ) : (
                    <p className="py-16 text-center text-muted-foreground">Este documento base no tiene texto.</p>
                  )}
                </article>
              </div>
              <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t px-5 py-3">
                <Button type="button" variant="ghost" className="h-11 gap-1.5 px-3 text-destructive hover:bg-destructive-faint hover:text-destructive md:h-10" onClick={() => onDelete(template)}>
                  <Trash2 aria-hidden /> Eliminar
                </Button>
                <div className="ml-auto flex gap-2">
                  {!special && (
                    <Button type="button" variant="outline" className="h-11 gap-1.5 px-4 md:h-10" onClick={() => onEdit(template)}>
                      <Pencil aria-hidden /> Editar
                    </Button>
                  )}
                  <Button type="button" className="h-11 px-6 md:h-10" onClick={() => onUse(template)}>
                    Usar
                  </Button>
                </div>
              </footer>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
