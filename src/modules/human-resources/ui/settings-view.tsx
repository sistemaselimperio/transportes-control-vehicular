"use client";

import { FlashMessage, useFlashMessage } from "@/components/app/flash-message";
import { PageHeader } from "@/components/app/page-header";
import type { SettingsView as SettingsData } from "../application/settings-queries";
import { CONTRACT_ALERT_DAYS, EXIT_ALERT_DAYS } from "../domain/contract";
import { MAX_VACATION_LEAVE_DAYS, VACATION_MIN_RESERVE } from "../domain/novelty";
import { CompaniesPanel } from "./companies-panel";
import { HolidaysPanel } from "./holidays-panel";
import { HrSectionNav } from "./hr-section-nav";

/** The automatic rules of the section, as the legacy settings page listed them (read only: they live in the code). */
const RULES = [
  { rule: "Alerta de vencimiento de contrato", value: `${CONTRACT_ALERT_DAYS} días antes` },
  { rule: "Alerta de salida próxima", value: `${EXIT_ALERT_DAYS} días antes` },
  { rule: "Máximo de permiso con descuento de vacaciones", value: `${MAX_VACATION_LEAVE_DAYS} días` },
  { rule: "Días de vacaciones que deben reservarse", value: `${VACATION_MIN_RESERVE} días` },
  { rule: "Días base por quincena", value: "15 días (ajustables por empleado)" },
  { rule: "Días excluidos del cálculo de novedades", value: "Domingos y festivos colombianos (automáticos)" },
] as const;

/** Configuración: companies with their logos, the islero logo, the holidays and the automatic rules. */
export function SettingsView({ view }: { view: SettingsData }) {
  const { message, flash } = useFlashMessage();

  return (
    <section className="space-y-6">
      <HrSectionNav current="/recursos-humanos/configuracion" />
      <PageHeader title="Configuración" description="Empresas, logos, festivos y reglas automáticas de recursos humanos." />

      <CompaniesPanel companies={view.companies} isleroLogo={view.isleroLogo} onDone={flash} />
      <HolidaysPanel holidays={view.holidays} year={view.year} years={view.years} onDone={flash} />

      <section className="space-y-3" aria-labelledby="rules-title">
        <h2 id="rules-title" className="text-lg font-semibold">
          Reglas automáticas
        </h2>
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-4 py-2 font-medium">
                  Regla
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Valor
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {RULES.map((r) => (
                <tr key={r.rule}>
                  <td className="px-4 py-2">{r.rule}</td>
                  <td className="px-4 py-2 font-medium">{r.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <FlashMessage message={message} />
    </section>
  );
}
