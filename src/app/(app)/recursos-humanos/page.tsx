import { redirect } from "next/navigation";
import { requireHumanResourcesAccess } from "@/lib/session";

/** The section opens on the employees list. */
export default async function Page() {
  await requireHumanResourcesAccess();
  redirect("/recursos-humanos/empleados");
}
