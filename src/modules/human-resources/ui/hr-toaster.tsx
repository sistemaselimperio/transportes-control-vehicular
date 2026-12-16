"use client";

import { Toaster } from "sonner";

/** Toasts of the human-resources screens: colored by kind, with icons, above the side panel and dialogs (sonner's own z-index is above them). */
export function HrToaster() {
  return <Toaster richColors closeButton position="top-center" duration={6000} toastOptions={{ className: "font-sans" }} />;
}
