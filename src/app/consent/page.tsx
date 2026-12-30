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
import { consentSummary, joinSpanish } from "@/modules/mcp/application/mcp-consent";
import { loadMcpUser } from "@/modules/mcp/infrastructure/mcp-repository";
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
  // The same rules that list the tools: a user is only told about what her own permissions allow.
  const mcpUser = await loadMcpUser(session.user.id);
  const { reads, writes } = mcpUser ? consentSummary({ ...mcpUser, canWriteTurns: requestsTurnWrite(scope) }) : { reads: [], writes: [] };

  return (
    <div className="flex max-w-sm flex-col items-center gap-4 text-center">
      <ShieldCheck aria-hidden className="size-10 text-muted-foreground" />
      <h1 className="text-xl font-semibold">¿Permitir el acceso a {client.client_name || "esta aplicación"}?</h1>
      <p className="text-sm text-muted-foreground">
        {reads.length > 0 ? `Podrá ver tus datos (${session.user.name}) de ${joinSpanish(reads)}.` : "Tu usuario no tiene datos disponibles para esta aplicación."}
        {writes.length > 0 ? null : " No podrá cambiar nada."}
      </p>
      {writes.length > 0 ? (
        <p className="text-sm font-medium">
          También podrá <strong>MODIFICAR enturnamientos</strong> en tu nombre: {joinSpanish(writes)}. Nunca podrá crear ni borrar solicitudes.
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
