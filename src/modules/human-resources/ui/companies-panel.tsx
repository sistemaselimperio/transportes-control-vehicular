"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ActionForm, Field } from "@/components/app/action-form";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDeleteDialog } from "@/modules/petty-cash/ui/confirm-delete-dialog";
import {
  createCompanyAction,
  deleteCompanyAction,
  removeCompanyLogoAction,
  removeIsleroLogoAction,
  setCompanyLogoAction,
  setIsleroLogoAction,
  updateCompanyAction,
} from "../application/settings-actions";
import type { SettingsView } from "../application/settings-queries";
import type { CompanyOverview } from "../infrastructure/settings-repository";
import { LogoCard } from "./logo-card";

type Company = CompanyOverview;

function CompanyForm({ company, onDone, onCancel }: { company?: Company; onDone: (message: string) => void; onCancel: () => void }) {
  return (
    <ActionForm
      action={(fd) => (company ? updateCompanyAction(company.id, fd) : createCompanyAction(fd))}
      submitLabel={company ? "Guardar cambios" : "Crear empresa"}
      onDone={onDone}
      onCancel={onCancel}
    >
      <Field label="Nombre" htmlFor="company-name" required>
        <Input id="company-name" name="name" defaultValue={company?.name ?? ""} maxLength={120} required className="h-10 md:h-9" />
      </Field>
      <Field label="NIT" htmlFor="company-nit" hint="Ej: 900.123.456-7. Sin NIT, los documentos de la empresa saldrán con «—».">
        <Input id="company-nit" name="nit" defaultValue={company?.nit ?? ""} inputMode="numeric" placeholder="900.123.456-7" className="h-10 md:h-9" />
      </Field>
      <Field label="Representante legal" htmlFor="company-legal-representative" hint="Aparece como destinatario en las cartas de descuento.">
        <Input id="company-legal-representative" name="legalRepresentative" defaultValue={company?.legalRepresentative ?? ""} maxLength={200} className="h-10 md:h-9" />
      </Field>
      <Field label="Dirección" htmlFor="company-address">
        <Input id="company-address" name="address" defaultValue={company?.address ?? ""} maxLength={200} className="h-10 md:h-9" />
      </Field>
      <Field label="Ciudad" htmlFor="company-city" hint="Va antes de la fecha en las cartas de descuento.">
        <Input id="company-city" name="city" defaultValue={company?.city ?? ""} maxLength={200} className="h-10 md:h-9" />
      </Field>
    </ActionForm>
  );
}

function CompanyCard({ company, onDone }: { company: Company; onDone: (message: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const done = (message: string) => {
    setEditing(false);
    onDone(message);
  };

  return (
    <div className="panel space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold">{company.name}</h3>
          <p className="text-sm text-muted-foreground">
            NIT: {company.nit ?? "—"} · {company.active} activos · {company.retired} retirados
          </p>
          {company.legalRepresentative && <p className="text-sm text-muted-foreground">Representante legal: {company.legalRepresentative}</p>}
          {(company.address || company.city) && (
            <p className="text-sm text-muted-foreground">{[company.address, company.city].filter(Boolean).join(" · ")}</p>
          )}
          {!company.nit && <p className="text-xs text-warn-foreground">Sin NIT, los documentos de esta empresa saldrán con «—» en el NIT.</p>}
        </div>
        <div className="flex gap-1">
          <Button type="button" variant="outline" size="sm" className="h-9 gap-1 px-3 md:h-8" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" aria-hidden />
            Editar
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 px-3 text-destructive md:h-8" onClick={() => setDeleting(true)}>
            <Trash2 className="size-3.5" aria-hidden />
            Eliminar
          </Button>
        </div>
      </div>

      <LogoCard
        title={`Logo — ${company.name}`}
        imageSrc={`/api/recursos-humanos/empresas/${company.id}/logo`}
        logoName={company.hasLogo ? (company.logoName ?? "Logo") : null}
        isPdf={company.logoIsPdf}
        emptyHint="Los documentos de esta empresa se generarán sin logo."
        upload={(fd) => setCompanyLogoAction(company.id, fd)}
        remove={() => removeCompanyLogoAction(company.id)}
        onDone={onDone}
      />

      <SlideOver open={editing} onOpenChange={setEditing} title="Editar empresa" description={company.name}>
        <CompanyForm company={company} onDone={done} onCancel={() => setEditing(false)} />
      </SlideOver>
      <ConfirmDeleteDialog
        open={deleting}
        title="Eliminar empresa"
        description={company.name}
        warning="Se elimina la empresa y su logo. Solo es posible si no tiene empleados ni documentos base."
        action={() => deleteCompanyAction(company.id)}
        onClose={() => setDeleting(false)}
        onDone={onDone}
      />
    </div>
  );
}

/** Companies of the group (name, NIT, logo) and the single islero logo. */
export function CompaniesPanel({ companies, isleroLogo, onDone }: { companies: readonly Company[]; isleroLogo: SettingsView["isleroLogo"]; onDone: (message: string) => void }) {
  const [creating, setCreating] = useState(false);

  return (
    <section className="space-y-3" aria-labelledby="companies-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="companies-title" className="text-lg font-semibold">
            Empresas del grupo
          </h2>
          <p className="text-sm text-muted-foreground">Nombre, NIT, logo y datos del empleador se usan en los documentos generados.</p>
        </div>
        <Button type="button" className="h-11 px-4 md:h-10" onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          Nueva empresa
        </Button>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {companies.map((c) => (
          <CompanyCard key={c.id} company={c} onDone={onDone} />
        ))}
        <div className="panel p-4">
          <LogoCard
            title="Logo islero estación de servicio"
            imageSrc="/api/recursos-humanos/configuracion/logo-islero"
            logoName={isleroLogo?.name ?? null}
            isPdf={isleroLogo?.isPdf ?? false}
            emptyHint="Sin este logo, los documentos de isleros usarán el logo de la empresa."
            upload={setIsleroLogoAction}
            remove={removeIsleroLogoAction}
            onDone={onDone}
          />
          <p className="mt-3 text-xs text-muted-foreground">Único para todas las empresas; se usa solo en documentos de isleros.</p>
        </div>
      </div>
      {companies.length === 0 && <p className="text-sm text-muted-foreground">Aún no hay empresas.</p>}

      <SlideOver open={creating} onOpenChange={setCreating} title="Nueva empresa">
        <CompanyForm
          onDone={(message) => {
            setCreating(false);
            onDone(message);
          }}
          onCancel={() => setCreating(false)}
        />
      </SlideOver>
    </section>
  );
}
