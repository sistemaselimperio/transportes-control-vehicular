import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BTN } from "./turn-styles";

/** In-page confirmation before deleting or cancelling a trip. */
export function ScheduleConfirm({ label, question, pending, onConfirm, onCancel }: { label: string; question: string; pending: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div role="alertdialog" aria-label={label} className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-destructive-soft p-3 text-sm">
      <p className="mr-auto text-destructive">{question}</p>
      <Button variant="destructive" className={BTN} disabled={pending} onClick={onConfirm}>
        {pending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
        Confirmar
      </Button>
      <Button variant="outline" className={BTN} disabled={pending} onClick={onCancel}>
        No
      </Button>
    </div>
  );
}
