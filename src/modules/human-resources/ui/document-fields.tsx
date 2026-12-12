"use client";

import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import type { DocumentCompany } from "../domain/document-types";

/** Only digits; blank = 0. */
export function parseNum(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  return digits ? Number(digits) : 0;
}

/** Small uppercase heading that splits the form of a special document. */
export function FormSection({ children }: { children: ReactNode }) {
  return <p className="pt-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{children}</p>;
}

export function TextField({ id, label, value, onChange, type = "text", hint }: { id: string; label: string; value: string; onChange: (next: string) => void; type?: string; hint?: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 md:h-8" />
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function NumberField({ id, label, value, onChange, required = false }: { id: string; label: string; value: number; onChange: (next: number) => void; required?: boolean }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
        {required && (
          <span aria-hidden className="text-destructive">
            {" "}
            *
          </span>
        )}
      </Label>
      <Input id={id} inputMode="numeric" value={value ? String(value) : ""} placeholder="0" onChange={(e) => onChange(parseNum(e.target.value))} className="h-10 md:h-8" />
    </div>
  );
}

const NO_LOGO = "none";

/** The company whose logo heads the document ("Sin logo" = none). */
export function CompanyLogoSelect({ id, value, onChange, companies }: { id: string; value: string | null; onChange: (next: string | null) => void; companies: readonly DocumentCompany[] }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        Logo (empresa)
      </Label>
      <NativeSelect id={id} value={value ?? NO_LOGO} onChange={(e) => onChange(e.target.value === NO_LOGO ? null : e.target.value)}>
        {companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
            {!c.logoPath && " (sin logo)"}
          </option>
        ))}
        <option value={NO_LOGO}>Sin logo</option>
      </NativeSelect>
    </div>
  );
}
