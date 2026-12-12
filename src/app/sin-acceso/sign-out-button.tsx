"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await authClient.signOut();
      // A full load, as in the sidebar, so no screen of this session stays in the router's memory.
      window.location.replace("/login");
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <Button onClick={signOut} disabled={signingOut}>
      {signingOut ? "Cerrando sesión…" : "Cerrar sesión"}
    </Button>
  );
}
