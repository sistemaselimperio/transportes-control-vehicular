import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BTN } from "./turn-styles";

/** Confirmation before deleting a request for good (Cancelar, instead, leaves a record). */
export function DeleteConfirm({ label, pending, onConfirm, onCancel }: { label: string; pending: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div role="alertdialog" aria-label={`Confirmar el borrado de la solicitud ${label}`} className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-destructive-soft p-3 text-sm">
      <p className="mr-auto text-destructive">¿Borrar definitivamente? No deja rastro; Cancelar sí deja registro.</p>
      <Button variant="destructive" className={BTN} disabled={pending} onClick={onConfirm}>
        {pending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Trash2 aria-hidden />}
        Confirmar
      </Button>
      <Button variant="outline" className={BTN} disabled={pending} onClick={onCancel}>
        No
      </Button>
    </div>
  );
}
