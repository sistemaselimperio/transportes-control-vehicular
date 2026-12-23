"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ContractNoticeInput } from "../domain/contract-notice";
import { MONTHS_LONG, calendarDaysInclusive } from "../domain/document-dates";
import type { DocumentCompany } from "../domain/document-types";
import { DOTACION_SECCIONES, dotacionFilas, type DotacionInput } from "../domain/equipment-delivery";
import { EMPLOYER_DATA_NOTICE, employerDataMissing } from "../domain/employer-data";
import { calcLiquidacion, fmtCOP, selectDependencia, type LiquidacionInput } from "../domain/liquidation";
import type { NominaInput } from "../domain/payroll-slip";
import { validateDriverContract, type DriverContractInput } from "../domain/driver-contract";
import type { EmploymentCertificateInput } from "../domain/employment-certificate";
import { NOTICE_DAYS, shortNoticeDays } from "../domain/termination-notice";
import { DNL_MESES, quincenaDe, type DiasNoLaboradosInput, type Quincena } from "../domain/unworked-days";
import type { DescuentoVacacionesInput } from "../domain/vacation-discount";
import { CompanyLogoSelect, FormSection, NumberField, TextField, parseNum } from "./document-fields";

export interface FormProps<I> {
  value: I;
  onChange: (next: I) => void;
  companies: readonly DocumentCompany[];
}

/* ----------------------------------------------------------- liquidación */

type LiquidacionNumKey =
  | "diasServicio"
  | "salario"
  | "auxilio"
  | "diasCesantias"
  | "diasIntereses"
  | "diasPrima"
  | "diasVacaciones"
  | "divCesantias"
  | "divIntereses"
  | "divPrima"
  | "divVacaciones";

export function LiquidacionForm({ value, onChange, companies }: FormProps<LiquidacionInput>) {
  const set = <K extends keyof LiquidacionInput>(key: K, v: LiquidacionInput[K]) => {
    // The service days are copied to the days of every concept (they can be adjusted afterwards).
    if (key === "diasServicio") {
      const dias = v as number;
      onChange({ ...value, diasServicio: dias, diasCesantias: dias, diasIntereses: dias, diasPrima: dias, diasVacaciones: dias });
      return;
    }
    onChange({ ...value, [key]: v });
  };

  // Changing the dates recalculates the service days and copies them to every concept.
  const setDates = (patch: Partial<Pick<LiquidacionInput, "fechaIngreso" | "fechaHasta">>) => {
    const next = { ...value, ...patch };
    const dias = next.fechaIngreso && next.fechaHasta ? calendarDaysInclusive(next.fechaIngreso, next.fechaHasta) : 0;
    onChange({ ...next, diasServicio: dias, diasCesantias: dias, diasIntereses: dias, diasPrima: dias, diasVacaciones: dias });
  };

  const text = (id: string, label: string, key: "ciudad" | "nombre" | "cedula" | "cargo" | "dependencia") => (
    <TextField id={id} label={label} value={value[key]} onChange={(v) => set(key, v)} />
  );
  const num = (id: string, label: string, key: LiquidacionNumKey, required = false) => (
    <NumberField id={id} label={label} value={value[key]} required={required} onChange={(v) => set(key, v)} />
  );

  return (
    <div className="space-y-3">
      <FormSection>Datos de la liquidación</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {text("liq-ciudad", "Ciudad", "ciudad")}
        <TextField id="liq-fecha" label="Fecha del documento" type="date" value={value.fecha} onChange={(v) => set("fecha", v)} />
      </div>
      {text("liq-nombre", "Nombre del trabajador", "nombre")}
      <div className="grid grid-cols-2 gap-3">
        {text("liq-cedula", "Cédula", "cedula")}
        {text("liq-cargo", "Cargo", "cargo")}
      </div>
      <div className="space-y-1">
        <Label htmlFor="liq-dep-key" className="text-xs">
          Dependencia
        </Label>
        <NativeSelect id="liq-dep-key" value={value.empresaId ?? ""} onChange={(e) => onChange(selectDependencia(value, e.target.value || null, companies))}>
          <option value="">Sin empresa</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      {text("liq-dep", "Nombre de la dependencia en el documento", "dependencia")}
      <div className="grid grid-cols-2 gap-3">
        <TextField id="liq-ingreso" label="Fecha de ingreso" type="date" value={value.fechaIngreso} onChange={(v) => setDates({ fechaIngreso: v })} />
        <TextField id="liq-hasta" label="Hasta" type="date" value={value.fechaHasta} onChange={(v) => setDates({ fechaHasta: v })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {num("liq-dias", "Días de servicio", "diasServicio")}
        {num("liq-salario", "Salario básico mensual", "salario", true)}
      </div>
      {num("liq-auxilio", "Auxilio de transporte", "auxilio")}

      <FormSection>Días trabajados / divisor por concepto</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {num("liq-d-ces", "Cesantías: días", "diasCesantias")}
        {num("liq-v-ces", "Cesantías: divisor", "divCesantias")}
        {num("liq-d-int", "Intereses: días", "diasIntereses")}
        {num("liq-v-int", "Intereses: divisor", "divIntereses")}
        {num("liq-d-pri", "Prima: días", "diasPrima")}
        {num("liq-v-pri", "Prima: divisor", "divPrima")}
        {num("liq-d-vac", "Vacaciones: días", "diasVacaciones")}
        {num("liq-v-vac", "Vacaciones: divisor", "divVacaciones")}
      </div>

      <FormSection>Intereses de cesantías</FormSection>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="liq-val-ces" className="text-xs">
            Valor cesantías
          </Label>
          <Input
            id="liq-val-ces"
            inputMode="numeric"
            className="h-10 md:h-8"
            value={value.valorCesantias === null ? "" : String(value.valorCesantias)}
            placeholder={fmtCOP(calcLiquidacion(value).cesantias)}
            onChange={(e) => set("valorCesantias", e.target.value.trim() ? parseNum(e.target.value) : null)}
          />
          <p className="text-[10px] text-muted-foreground">Vacío = usa las cesantías calculadas.</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="liq-tasa" className="text-xs">
            Tasa
          </Label>
          <Input id="liq-tasa" type="number" step="0.01" min="0" className="h-10 md:h-8" value={value.tasaIntereses} onChange={(e) => set("tasaIntereses", Number(e.target.value) || 0)} />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="liq-obs" className="text-xs">
          Nota
        </Label>
        <Textarea id="liq-obs" rows={3} value={value.observaciones ?? ""} placeholder="Opcional. Aparece debajo del total de la liquidación." onChange={(e) => set("observaciones", e.target.value)} />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- nómina */

export function NominaForm({ value, onChange }: Omit<FormProps<NominaInput>, "companies"> & { companies?: readonly DocumentCompany[] }) {
  const set = <K extends keyof NominaInput>(key: K, v: NominaInput[K]) => onChange({ ...value, [key]: v });
  const text = (id: string, label: string, key: "nombre" | "cedula" | "expedicion") => <TextField id={id} label={label} value={value[key]} onChange={(v) => set(key, v)} />;
  const num = (id: string, label: string, key: "salario" | "auxilio" | "dias" | "anio" | "otrasDeducciones", required = false) => (
    <NumberField id={id} label={label} value={value[key]} required={required} onChange={(v) => set(key, v)} />
  );
  const pct = (id: string, label: string, key: "tasaSalud" | "tasaPension") => (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input id={id} type="number" step="0.01" min="0" className="h-10 md:h-8" value={value[key]} onChange={(e) => set(key, Number(e.target.value) || 0)} />
    </div>
  );

  return (
    <div className="space-y-3">
      <FormSection>Datos de la nómina</FormSection>
      {text("nom-nombre", "Nombre del trabajador", "nombre")}
      <div className="grid grid-cols-2 gap-3">
        {text("nom-cedula", "Cédula", "cedula")}
        {text("nom-exp", "Expedida en", "expedicion")}
      </div>
      <TextField id="nom-ingreso" label="Fecha de ingreso" type="date" value={value.fechaIngreso} onChange={(v) => set("fechaIngreso", v)} />
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="nom-mes" className="text-xs">
            Mes
          </Label>
          <NativeSelect id="nom-mes" value={String(value.mes)} onChange={(e) => set("mes", Number(e.target.value))}>
            {MONTHS_LONG.map((m, idx) => (
              <option key={m} value={String(idx)}>
                {m}
              </option>
            ))}
          </NativeSelect>
        </div>
        {num("nom-anio", "Año", "anio")}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {num("nom-salario", "Salario mensual", "salario", true)}
        {num("nom-dias", "N° días", "dias", true)}
      </div>
      {num("nom-auxilio", "Auxilio de transporte mensual", "auxilio")}

      <FormSection>Deducciones</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {pct("nom-salud", "Salud (tasa)", "tasaSalud")}
        {pct("nom-pension", "Pensión (tasa)", "tasaPension")}
      </div>
      {num("nom-otras", "Otras deducciones", "otrasDeducciones")}
    </div>
  );
}

/* --------------------------------------------------------------- dotación */

export function DotacionForm({ value, onChange, companies }: FormProps<DotacionInput>) {
  const set = <K extends keyof DotacionInput>(key: K, v: DotacionInput[K]) => onChange({ ...value, [key]: v });
  const toggle = (key: string, on: boolean) => set("entregados", on ? [...value.entregados, key] : value.entregados.filter((k) => k !== key));
  const text = (id: string, label: string, key: "nombre" | "cedula" | "cargo" | "proceso") => <TextField id={id} label={label} value={value[key]} onChange={(v) => set(key, v)} />;

  return (
    <div className="space-y-3">
      <FormSection>Datos del funcionario</FormSection>
      <CompanyLogoSelect id="dot-empresa" value={value.empresaId} onChange={(v) => set("empresaId", v)} companies={companies} />
      <TextField id="dot-fecha" label="Fecha de entrega" type="date" value={value.fecha} onChange={(v) => set("fecha", v)} />
      {text("dot-nombre", "Nombre", "nombre")}
      <div className="grid grid-cols-2 gap-3">
        {text("dot-cedula", "C.C.", "cedula")}
        {text("dot-cargo", "Cargo", "cargo")}
      </div>
      {text("dot-proceso", "Proceso", "proceso")}

      <p className="text-[11px] text-muted-foreground">Marca al menos un elemento en cualquiera de las dos secciones.</p>
      {DOTACION_SECCIONES.map((s) => (
        <div key={s.key} className="space-y-2">
          <FormSection>{s.titulo}</FormSection>
          <div className="grid gap-2 sm:grid-cols-2">
            {dotacionFilas(s.key)
              .flat()
              .map((it) => {
                if (!it) return null;
                const id = `dot-${it.key.replace(":", "-")}`;
                return (
                  <div key={it.key} className="flex items-center gap-2">
                    <input id={id} type="checkbox" className="size-4 accent-primary" checked={value.entregados.includes(it.key)} onChange={(e) => toggle(it.key, e.target.checked)} />
                    <Label htmlFor={id} className="text-xs font-normal">
                      {it.label}
                    </Label>
                  </div>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Shown in the letters' forms when the company of the employee lacks employer data (nothing is blocked). */
function EmployerDataNotice() {
  return (
    <p role="status" className="rounded-lg bg-warn p-2 text-xs text-warn-foreground">
      {EMPLOYER_DATA_NOTICE}
    </p>
  );
}

/* ------------------------------------------------ descuento de vacaciones */

type DvTextKey = Exclude<keyof DescuentoVacacionesInput, "empresaId" | "ciudad">;

export function DescuentoVacacionesForm({ value, onChange, companies }: FormProps<DescuentoVacacionesInput>) {
  const set = <K extends keyof DescuentoVacacionesInput>(key: K, v: DescuentoVacacionesInput[K]) => onChange({ ...value, [key]: v });
  const field = (key: DvTextKey, label: string, type = "text") => <TextField id={`dv-${key}`} label={label} type={type} value={value[key]} onChange={(v) => set(key, v)} />;
  const ciudad = <TextField id="dv-ciudad" label="Ciudad" value={value.ciudad ?? ""} onChange={(v) => set("ciudad", v)} />;

  return (
    <div className="space-y-3">
      <FormSection>Carta</FormSection>
      <CompanyLogoSelect id="dv-empresa" value={value.empresaId} onChange={(v) => set("empresaId", v)} companies={companies} />
      {field("fecha", "Fecha", "date")}

      <FormSection>Empleador (destinatario)</FormSection>
      {employerDataMissing(value) && <EmployerDataNotice />}
      {field("empleador", "Señores")}
      <div className="grid grid-cols-2 gap-3">
        {field("empleadorNit", "NIT")}
        {field("empresaNombre", "Empresa")}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {field("direccion", "Dirección")}
        {ciudad}
      </div>

      <FormSection>Trabajador</FormSection>
      {field("nombre", "Nombre")}
      <div className="grid grid-cols-2 gap-3">
        {field("cedula", "Cédula")}
        {field("cedulaLugar", "Expedida en")}
      </div>

      <FormSection>Días no laborados</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {field("desde", "Del", "date")}
        {field("hasta", "Al", "date")}
      </div>
      {field("dias", "Días de vacaciones a descontar", "number")}
    </div>
  );
}

/* ----------------------------------------------------- días no laborados */

type DnlTextKey = Exclude<keyof DiasNoLaboradosInput, "empresaId" | "quincena" | "quincenaMes" | "direccion" | "ciudad">;

export function DiasNoLaboradosForm({ value, onChange, companies }: FormProps<DiasNoLaboradosInput>) {
  const set = <K extends keyof DiasNoLaboradosInput>(key: K, v: DiasNoLaboradosInput[K]) => onChange({ ...value, [key]: v });

  // Choosing the first day suggests the quincena and the month it falls in.
  const setDesde = (desde: string) => {
    const q = quincenaDe(desde);
    onChange({ ...value, desde, ...(q.quincena ? { quincena: q.quincena, quincenaMes: q.mes } : {}) });
  };

  const field = (key: DnlTextKey, label: string, type = "text") => (
    <TextField id={`dnl-${key}`} label={label} type={type} value={value[key]} onChange={(v) => (key === "desde" ? setDesde(v) : set(key, v))} />
  );
  const optional = (key: "direccion" | "ciudad", label: string) => <TextField id={`dnl-${key}`} label={label} value={value[key] ?? ""} onChange={(v) => set(key, v)} />;

  return (
    <div className="space-y-3">
      <FormSection>Carta</FormSection>
      <CompanyLogoSelect id="dnl-empresa" value={value.empresaId} onChange={(v) => set("empresaId", v)} companies={companies} />
      {field("fecha", "Fecha", "date")}

      <FormSection>Empleador (destinatario)</FormSection>
      {employerDataMissing(value) && <EmployerDataNotice />}
      {field("empleador", "Señores")}
      <div className="grid grid-cols-2 gap-3">
        {field("empleadorNit", "NIT")}
        {field("empresaNombre", "Empresa")}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {optional("direccion", "Dirección")}
        {optional("ciudad", "Ciudad")}
      </div>

      <FormSection>Trabajador</FormSection>
      {field("nombre", "Nombre")}
      <div className="grid grid-cols-2 gap-3">
        {field("cedula", "Cédula")}
        {field("cedulaLugar", "Expedida en")}
      </div>

      <FormSection>Días no laborados</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {field("desde", "Del", "date")}
        {field("hasta", "Al", "date")}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="dnl-quincena" className="text-xs">
            Quincena
          </Label>
          <NativeSelect id="dnl-quincena" value={value.quincena} onChange={(e) => set("quincena", e.target.value as Quincena | "")}>
            <option value="">Elige</option>
            <option value="primera">Primera</option>
            <option value="segunda">Segunda</option>
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="dnl-mes" className="text-xs">
            Del mes de
          </Label>
          <NativeSelect id="dnl-mes" value={value.quincenaMes} onChange={(e) => set("quincenaMes", e.target.value)}>
            <option value="">Elige</option>
            {DNL_MESES.map((m, k) => (
              <option key={m} value={String(k + 1)}>
                {m[0]!.toUpperCase() + m.slice(1)}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
    </div>
  );
}

/** Shown while the employee has no gender registered. */
function GenderNotice() {
  return <p className="text-xs text-muted-foreground">El documento dirá «o/a» porque la ficha del empleado no tiene registrado si es hombre o mujer.</p>;
}

/* ------------------------------------ preavisos de contrato */

export function ContractNoticeForm({ value, onChange, companies }: FormProps<ContractNoticeInput>) {
  const set = <K extends keyof ContractNoticeInput>(key: K, v: ContractNoticeInput[K]) => onChange({ ...value, [key]: v });
  const field = (key: Exclude<keyof ContractNoticeInput, "empresaId" | "genero">, label: string, type = "text") => (
    <TextField id={`pm-${key}`} label={label} type={type} value={value[key]} onChange={(v) => set(key, v)} />
  );

  // Another company brings its own name, NIT and city.
  const setCompany = (empresaId: string | null) => {
    const company = companies.find((c) => c.id === empresaId);
    onChange({ ...value, empresaId, ...(company ? { empresaNombre: company.name, empresaNit: company.nit ?? "", ciudad: company.city || value.ciudad } : {}) });
  };

  return (
    <div className="space-y-3">
      <FormSection>Contrato</FormSection>
      {field("fechaVencimiento", "Fecha en que vence el contrato", "date")}
      {!value.fechaVencimiento && <p className="text-xs text-muted-foreground">El empleado no tiene fecha de fin de contrato registrada. Escríbela aquí.</p>}

      <FormSection>Trabajador</FormSection>
      {field("nombre", "Nombre")}
      {!value.genero && <GenderNotice />}
      {field("cedula", "Cédula")}

      <FormSection>Empresa</FormSection>
      <CompanyLogoSelect id="pm-empresa" value={value.empresaId} onChange={setCompany} companies={companies} />
      <div className="grid grid-cols-2 gap-3">
        {field("empresaNombre", "Empresa")}
        {field("empresaNit", "NIT")}
      </div>

      <FormSection>Carta</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {field("ciudad", "Ciudad")}
        {field("fecha", "Fecha", "date")}
      </div>
    </div>
  );
}

/** The same data; it warns, without blocking, when the notice comes too late. */
export function TerminationForm(props: FormProps<ContractNoticeInput>) {
  const days = shortNoticeDays(props.value);
  return (
    <div className="space-y-3">
      {days !== null && (
        <p role="status" className="rounded-md bg-warn/40 px-2 py-1.5 text-xs text-warn-foreground">
          {days < 0 ? "La fecha de la carta es posterior al vencimiento del contrato." : `Entre la carta y el vencimiento hay ${days} ${days === 1 ? "día" : "días"}.`} El preaviso debe entregarse con al menos {NOTICE_DAYS} días de anticipación; si no, el contrato puede quedar prorrogado.
        </p>
      )}
      <ContractNoticeForm {...props} />
    </div>
  );
}

/* ------------------------------------ contrato de conductores */

export function DriverContractForm({ value, onChange, companies }: FormProps<DriverContractInput>) {
  const set = <K extends keyof DriverContractInput>(key: K, v: DriverContractInput[K]) => onChange({ ...value, [key]: v });
  const field = (key: Exclude<keyof DriverContractInput, "empresaId" | "genero">, label: string, type = "text") => (
    <TextField id={`cc-${key}`} label={label} type={type} value={value[key]} onChange={(v) => set(key, v)} />
  );
  // Another company brings its own name, NIT and city.
  const setCompany = (empresaId: string | null) => {
    const company = companies.find((c) => c.id === empresaId);
    onChange({ ...value, empresaId, ...(company ? { empresaNombre: company.name, empresaNit: company.nit ?? "", ciudad: company.city || value.ciudad } : {}) });
  };
  const missing = validateDriverContract(value);

  return (
    <div className="space-y-3">
      {missing && (
        <p role="status" className="rounded-md bg-warn/40 px-2 py-1.5 text-xs text-warn-foreground">
          Falta un dato: {missing}
        </p>
      )}
      <FormSection>Trabajador</FormSection>
      {field("nombre", "Nombre")}
      {!value.genero && <GenderNotice />}
      <div className="grid grid-cols-2 gap-3">
        {field("cedula", "Cédula")}
        {field("cedulaLugar", "Expedida en")}
      </div>
      {field("direccion", "Dirección")}

      <FormSection>Contrato</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {field("fechaInicio", "Fecha de inicio", "date")}
        {field("cargo", "Cargo")}
      </div>
      {field("salario", "Salario mensual")}
      <div className="grid grid-cols-2 gap-3">
        {field("lugarTrabajo", "Lugar de trabajo")}
        {field("municipio", "Municipio")}
      </div>

      <FormSection>Cuenta donde se paga</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {field("banco", "Banco")}
        {field("tipoCuenta", "Tipo de cuenta")}
      </div>
      {field("cuenta", "Número de cuenta")}

      <FormSection>Empresa</FormSection>
      <CompanyLogoSelect id="cc-empresa" value={value.empresaId} onChange={setCompany} companies={companies} />
      <div className="grid grid-cols-2 gap-3">
        {field("empresaNombre", "Empresa")}
        {field("empresaNit", "NIT")}
      </div>
      {field("ciudad", "Ciudad donde se firma")}
    </div>
  );
}

/* ------------------------------------ certificado laboral */

export function EmploymentCertificateForm({ value, onChange, companies }: FormProps<EmploymentCertificateInput>) {
  const set = <K extends keyof EmploymentCertificateInput>(key: K, v: EmploymentCertificateInput[K]) => onChange({ ...value, [key]: v });
  const field = (key: Exclude<keyof EmploymentCertificateInput, "empresaId" | "genero">, label: string, type = "text") => (
    <TextField id={`cl-${key}`} label={label} type={type} value={value[key]} onChange={(v) => set(key, v)} />
  );
  // Another company brings its own name, NIT, representative and city.
  const setCompany = (empresaId: string | null) => {
    const company = companies.find((c) => c.id === empresaId);
    onChange({
      ...value,
      empresaId,
      ...(company ? { empresaNombre: company.name, empresaNit: company.nit ?? "", representante: company.legalRepresentative ?? "", representanteCedula: "", ciudad: company.city || value.ciudad } : {}),
    });
  };

  return (
    <div className="space-y-3">
      <FormSection>Trabajador</FormSection>
      {field("nombre", "Nombre")}
      {!value.genero && <GenderNotice />}
      <div className="grid grid-cols-2 gap-3">
        {field("cedula", "Número de documento")}
        {field("cedulaLugar", "Expedido en (opcional)")}
      </div>

      <FormSection>Trabajo</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {field("cargo", "Cargo")}
        <div className="space-y-1">
          <Label htmlFor="cl-tipoContrato">Tipo de contrato</Label>
          <NativeSelect id="cl-tipoContrato" value={value.tipoContrato} onChange={(e) => set("tipoContrato", e.target.value)}>
            <option value="">Elegir…</option>
            <option value="fijo">Término fijo</option>
            <option value="indefinido">Término indefinido</option>
          </NativeSelect>
        </div>
        {field("fechaIngreso", "Fecha de ingreso", "date")}
        {field("fechaSalida", "Fecha de salida", "date")}
      </div>
      <p className="text-xs text-muted-foreground">Sin fecha de salida, el certificado dice que el trabajador sigue en la empresa.</p>

      <FormSection>Empresa</FormSection>
      <CompanyLogoSelect id="cl-empresa" value={value.empresaId} onChange={setCompany} companies={companies} />
      <div className="grid grid-cols-2 gap-3">
        {field("empresaNombre", "Empresa")}
        {field("empresaNit", "NIT")}
        {field("representante", "Firma por la empresa")}
        {field("representanteCedula", "Cédula de quien firma (opcional)")}
      </div>

      <FormSection>Certificado</FormSection>
      <div className="grid grid-cols-2 gap-3">
        {field("ciudad", "Ciudad")}
        {field("fecha", "Fecha", "date")}
      </div>
    </div>
  );
}
