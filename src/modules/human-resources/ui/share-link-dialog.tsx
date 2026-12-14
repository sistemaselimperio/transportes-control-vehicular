"use client";

import { Copy, MessageCircle } from "lucide-react";
import { SlideOver } from "@/components/app/slide-over";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ShareLink } from "./use-document-generator";

const whatsappHref = (url: string, name: string, label: string) => `https://wa.me/?text=${encodeURIComponent(`Hola ${name}, aquí puedes revisar y firmar tu ${label}: ${url}`)}`;

/** The link a worker opens to sign; copy it or send it by WhatsApp. */
export function ShareLinkDialog({ link, onClose, onCopy }: { link: ShareLink | null; onClose: () => void; onCopy: (url: string) => void }) {
  return (
    <SlideOver open={!!link} onOpenChange={(o) => !o && onClose()} title="Link para firmar" description={link ? `Envía este link al trabajador. Solo verá su ${link.label} y podrá firmarla.` : undefined}>
      {link && (
        <div className="space-y-4">
          <Input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} aria-label="Link para firmar" className="h-10 md:h-9" />
          <p className="text-xs text-muted-foreground">El enlace vence en 1 hora.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="h-11 gap-2 px-4 md:h-9" onClick={() => onCopy(link.url)}>
              <Copy aria-hidden /> Copiar link
            </Button>
            <a href={whatsappHref(link.url, link.name, link.label)} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants(), "h-11 gap-2 px-4 md:h-9")}>
              <MessageCircle aria-hidden /> Enviar por WhatsApp
            </a>
          </div>
        </div>
      )}
    </SlideOver>
  );
}
