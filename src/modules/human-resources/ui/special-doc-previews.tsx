"use client";

/** Wrappers that compute the derived values the previews need, and the views of a shared (signable) document. */
import { useMemo } from "react";
import { dvCarta, type DescuentoVacacionesInput } from "../domain/vacation-discount";
import { diasNoLaboradosCarta, type DiasNoLaboradosInput } from "../domain/unworked-days";
import type { DotacionInput } from "../domain/equipment-delivery";
import { calcLiquidacion, type LiquidacionCalc, type LiquidacionInput } from "../domain/liquidation";
import { calcNomina, type NominaCalc, type NominaInput } from "../domain/payroll-slip";
import { DotacionPreview } from "./equipment-preview";
import { CartaPreview } from "./letter-preview";
import { LiquidacionPreview } from "./liquidation-preview";
import { NominaPreview } from "./payroll-preview";

export function LiqPreview({ input, logo }: { input: LiquidacionInput; logo: string | null }) {
  const calc = useMemo(() => calcLiquidacion(input), [input]);
  return <LiquidacionPreview input={input} calc={calc} logo={logo} companyName={input.dependencia || undefined} />;
}

export function NomPreview({ input, logo }: { input: NominaInput; logo: string | null }) {
  const calc = useMemo(() => calcNomina(input), [input]);
  return <NominaPreview input={input} calc={calc} logo={logo} />;
}

export function DotPreview({ input, logo }: { input: DotacionInput; logo: string | null }) {
  return <DotacionPreview input={input} logo={logo} />;
}

export function DvPreview({ input, logo }: { input: DescuentoVacacionesInput; logo: string | null }) {
  return <CartaPreview carta={dvCarta(input)} logo={logo} />;
}

export function DnlPreview({ input, logo }: { input: DiasNoLaboradosInput; logo: string | null }) {
  return <CartaPreview carta={diasNoLaboradosCarta(input)} logo={logo} />;
}

/* ------------------------------------------- views of the signing links */

interface SharedViewProps<S> {
  data: S;
  logo: string | null;
  firma: string | null;
}

/** A shared liquidation keeps the calculation it was sent with. */
export function LiqSharedPreview({ data, logo, firma }: SharedViewProps<{ input: LiquidacionInput; calc: LiquidacionCalc }>) {
  return <LiquidacionPreview input={data.input} calc={data.calc} logo={logo} companyName={data.input.dependencia || undefined} firma={firma} />;
}

/** A shared payroll receipt keeps the calculation it was sent with. */
export function NomSharedPreview({ data, logo, firma }: SharedViewProps<{ input: NominaInput; calc: NominaCalc }>) {
  return <NominaPreview input={data.input} calc={data.calc} logo={logo} firma={firma} />;
}

export function DotSharedPreview({ data, logo, firma }: SharedViewProps<{ input: DotacionInput }>) {
  return <DotacionPreview input={data.input} logo={logo} firma={firma} />;
}

export function DvSharedPreview({ data, logo, firma }: SharedViewProps<{ input: DescuentoVacacionesInput }>) {
  return <CartaPreview carta={dvCarta(data.input)} logo={logo} firma={firma} />;
}

export function DnlSharedPreview({ data, logo, firma }: SharedViewProps<{ input: DiasNoLaboradosInput }>) {
  return <CartaPreview carta={diasNoLaboradosCarta(data.input)} logo={logo} firma={firma} />;
}
