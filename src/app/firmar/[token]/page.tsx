import type { Metadata } from "next";
import { getSigningPage } from "@/modules/human-resources/application/signing-queries";
import { SigningPage, Unavailable } from "@/modules/human-resources/ui/signing-page";

export const metadata: Metadata = {
  title: "Firmar documento · Transportes El Imperio",
  // Open to whoever holds the link, but never meant to be found through a search engine.
  robots: { index: false, follow: false },
};

/** Public on purpose (see `src/proxy.ts`): a worker reviews and signs a document shared with them, without an account. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await getSigningPage(token);
  if (page.status === "ok") return <SigningPage token={token} view={page.view} />;
  return <Unavailable limited={page.status === "limited"} />;
}
