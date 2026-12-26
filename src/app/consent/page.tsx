/** OAuth consent: the signed-in user allows or refuses an app (an MCP client) that asks to read her data, and maybe change turns. */
import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/lib/auth";
import { requestsTurnWrite } from "@/lib/mcp-config";
import { redirectDestination } from "@/lib/redirect-destination";
import { getRequestSession } from "@/lib/session";
import { ConsentForm } from "./consent-form";

export const metadata: Metadata = {
  title: "Autorizar aplicación",
};

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function ConsentPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="grid min-h-dvh flex-1 place-items-center px-5">
      <Suspense fallback={null}>
        <ConsentRequest searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ConsentRequest({ searchParams }: { searchParams: SearchParams }) {
  const session = await getRequestSession();
  if (!session) redirect("/login");
  const { client_id: clientId, redirect_uri: redirectUri, scope } = await searchParams;
  const client =
    typeof clientId === "string"
      ? await auth.api.getOAuthClientPublic({ query: { client_id: clientId }, headers: await headers() }).catch(() => null)
      : null;

  if (!client) {
    return <p className="text-sm text-muted-foreground">La solicitud de autorización no es válida. Vuelve a conectar la aplicación.</p>;
  }
  // The name is whatever the app registered; where it sends the user back cannot be faked.
  const destination = redirectDestination(redirectUri);
  const modifies = requestsTurnWrite(scope);

  return (
    <div className="flex max-w-sm flex-col items-center gap-4 text-center">
      <ShieldCheck aria-hidden className="size-10 text-muted-foreground" />
      <h1 className="text-xl font-semibold">¿Permitir el acceso a {client.client_name || "esta aplicación"}?</h1>
      <p className="text-sm text-muted-foreground">
        Podrá consultar los datos que tu usuario puede ver ({session.user.name}), como el resumen del día, enturnamientos, flota, mantenimiento, pagos a coteros, preoperacionales, conductores, pedidos, cargues, clientes, caja, bitácora y recursos humanos (datos básicos).{modifies ? null : " No podrá crear ni cambiar nada."}
      </p>
      {modifies ? (
        <p className="text-sm font-medium">
          También pide <strong>MODIFICAR enturnamientos</strong> en tu nombre, solo en lo que tu usuario puede hacer: asignar o quitar vehículos, marcar salidas, llegadas y no cumplidos, cancelar
          solicitudes o paradas, cambiar la fecha y abrir o cerrar la recepción de pedidos. No podrá crear ni borrar solicitudes, ni cambiar nada más.
        </p>
      ) : null}
      {destination ? (
        <p className="text-sm text-muted-foreground">
          Volverás a <strong className="font-semibold break-all text-foreground">{destination}</strong>.
        </p>
      ) : null}
      <ConsentForm />
    </div>
  );
}
