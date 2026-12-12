import { LockKeyhole } from "lucide-react";
import type { Metadata } from "next";
import { SignOutButton } from "./sign-out-button";

export const metadata: Metadata = {
  title: "Sin acceso · Control de Flota",
};

/**
 * Landing for a signed-in user whose role and flags open no section. It lives outside the guarded
 * (app) layout on purpose: any section page would send such a user back to their home and loop.
 */
export default function NoAccessPage() {
  return (
    <main className="grid min-h-dvh flex-1 place-items-center px-5">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">
        <LockKeyhole aria-hidden className="size-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold">Tu usuario no tiene secciones asignadas</h1>
        <p className="text-sm text-muted-foreground">
          Pide a un administrador que te habilite el acceso y vuelve a iniciar sesión.
        </p>
        <SignOutButton />
      </div>
    </main>
  );
}
