"use client";

import { Toaster } from "sonner";

/** Toasts of the enturnamientos: colored by kind, with icons, above the side panel and dialogs. */
export function TurnToaster() {
  return <Toaster richColors closeButton position="top-center" duration={6000} toastOptions={{ className: "font-sans" }} />;
}
