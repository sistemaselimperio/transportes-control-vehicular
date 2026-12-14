import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Gestión de Personal", template: "%s · Gestión de Personal" },
  description: "Gestión de personal de Grupo Imperio",
};

/** Only sets the browser-tab title of the human-resources screens; the app shell comes from the parent layout. */
export default function HumanResourcesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
