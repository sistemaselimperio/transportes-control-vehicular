"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { consentErrorMessage } from "@/lib/consent-error";

export function ConsentForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answer(accept: boolean) {
    setPending(true);
    setError(null);
    // The signed query of this page travels with the request (oauthProviderClient); on success the
    // client follows the returned redirect back to the app.
    const { error } = await authClient.oauth2.consent({ accept });
    if (error) {
      setPending(false);
      setError(consentErrorMessage(error));
    }
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex gap-3">
        <Button variant="outline" onClick={() => answer(false)} disabled={pending}>
          Denegar
        </Button>
        <Button onClick={() => answer(true)} disabled={pending}>
          Permitir
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
