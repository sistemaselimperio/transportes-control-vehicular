import type { Metadata } from "next";
import { HrToaster } from "@/modules/human-resources/ui/hr-toaster";

export const metadata: Metadata = {
  title: { default: "Gestión de Personal", template: "%s · Gestión de Personal · Grupo Imperio" },
  description: "Gestión de personal de Grupo Imperio",
};

/** Sets the browser-tab title of the human-resources screens and mounts their toaster; the app shell comes from the parent layout. */
export default function HumanResourcesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <HrToaster />
    </>
  );
}
