"use client";

import { Check, CheckCircle2, Copy, MapPin, MessageCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useFlashMessage } from "@/components/app/flash-message";
import { StatusMark } from "@/components/app/status-mark";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatNit } from "@/modules/petty-cash/domain/nit";
import { ConfirmDeleteDialog } from "@/modules/petty-cash/ui/confirm-delete-dialog";
import { deleteLocationAction, updateClientAction } from "../application/client-actions";
import type { ClientLocationRow } from "../domain/client-location";
import { missingLocationCount, type ClientRow } from "../domain/client-row";
import { buildDirectionsLink, buildMapsLink, buildWhatsAppShareUrl } from "../domain/maps-link";
import { ClientFields } from "./client-fields";
import { InlineForm } from "./inline-form";
import { LocationForm } from "./location-form";

/** Moves focus back to `target` when an editor that was open closes. */
function useReturnFocus(open: boolean, target: RefObject<HTMLElement | null>) {
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) target.current?.focus();
    wasOpen.current = open;
  }, [open, target]);
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0 border-b py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={value ? "mt-0.5 text-sm font-medium break-words" : "mt-0.5 text-sm text-muted-foreground"}>
        {value ?? "—"}
      </dd>
    </div>
  );
}

/** The client's data: read view, swapped in place for the form while editing. */
function DataSection({
  client,
  canManage,
  startEditing,
  onSaved,
}: {
  client: ClientRow;
  canManage: boolean;
  startEditing: boolean;
  onSaved: (message: string) => void;
}) {
  const [editing, setEditing] = useState(startEditing && canManage);
  const editRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useReturnFocus(editing, editRef);

  // Wait a frame so the sheet's own focus handling does not take focus back.
  useEffect(() => {
    if (!editing) return;
    const frame = requestAnimationFrame(() => nameRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [editing]);

  return (
    <section aria-labelledby={`client-${client.id}-data`} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id={`client-${client.id}-data`} className="text-base font-semibold">
          Datos del cliente
        </h3>
        {canManage && !editing && (
          <Button ref={editRef} variant="outline" className="h-11 px-4 md:h-9" onClick={() => setEditing(true)}>
            <Pencil aria-hidden />
            Editar
          </Button>
        )}
      </div>
      {editing ? (
        <InlineForm
          action={(fd) => updateClientAction(client.id, fd)}
          submitLabel="Guardar cambios"
          onCancel={() => setEditing(false)}
          onDone={(message) => {
            onSaved(message);
            setEditing(false);
          }}
        >
          <ClientFields client={client} firstFieldRef={nameRef} />
        </InlineForm>
      ) : (
        <dl>
          <Detail label="NIT" value={client.nit ? formatNit(client.nit) : null} />
          <Detail label="Teléfono" value={client.phone} />
          <Detail label="Notas" value={client.notes} />
          <Detail label="Llegadas registradas" value={String(client.arrivalCount)} />
        </dl>
      )}
    </section>
  );
}

/** One finca: name, address, status and, when ready, the short bar to hand it to a driver. */
function LocationItem({
  client,
  location,
  canManage,
  editing,
  onEdit,
  onCloseEditor,
  onDelete,
  onSaved,
}: {
  client: ClientRow;
  location: ClientLocationRow;
  canManage: boolean;
  editing: boolean;
  onEdit: () => void;
  onCloseEditor: () => void;
  onDelete: () => void;
  onSaved: (message: string) => void;
}) {
  const [copied, setCopied] = useState<"done" | "failed" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const editRef = useRef<HTMLButtonElement>(null);
  const link = buildMapsLink(location);
  // What the driver gets (WhatsApp or a copied link): the route from wherever the phone is.
  const routeLink = buildDirectionsLink(location);
  useReturnFocus(editing, editRef);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copyLink() {
    if (!routeLink) return;
    let result: "done" | "failed" = "done";
    try {
      await navigator.clipboard.writeText(routeLink);
    } catch {
      result = "failed";
    }
    setCopied(result);
    clearTimeout(timer.current);
    // A failure stays longer: the link is shown so it can be copied by hand.
    timer.current = setTimeout(() => setCopied(null), result === "failed" ? 4000 : 2000);
  }

  if (editing) {
    return (
      <li className="space-y-3 rounded-xl border bg-card p-3">
        <p className="text-[15px] font-semibold break-words">Editar finca {location.name}</p>
        <LocationForm
          clientId={client.id}
          location={location}
          onCancel={onCloseEditor}
          onDone={(message) => {
            onSaved(message);
            onCloseEditor();
          }}
        />
      </li>
    );
  }

  const action = "h-11 justify-center px-2 md:h-9";
  return (
    <li className="rounded-xl border bg-card">
      <div className="flex items-start gap-2 p-3 pb-0">
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-[15px] leading-snug font-semibold break-words">{location.name}</p>
          <p className={cn("text-sm break-words", location.address ? "text-foreground/80" : "text-muted-foreground")}>
            {location.address ?? "Sin dirección"}
          </p>
          <StatusMark status={link ? "ok" : "warning"} className="pt-1">
            {link ? "Lista para enviar" : "Sin ubicación"}
          </StatusMark>
        </div>
        {canManage && (
          <div className="-mt-1.5 -mr-1.5 flex shrink-0 items-center">
            <Button
              ref={editRef}
              variant="ghost"
              size="icon"
              className="size-11 md:size-9"
              aria-label={`Editar finca ${location.name}`}
              title="Editar"
              onClick={onEdit}
            >
              <Pencil aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-11 text-destructive md:size-9"
              aria-label={`Eliminar finca ${location.name}`}
              title="Eliminar"
              onClick={onDelete}
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
        )}
      </div>

      <div className="p-3">
        {link ? (
          // Three equal actions: the row ends on both edges of the card at every width.
          <div className="grid grid-cols-3 gap-2">
            <a
              href={buildWhatsAppShareUrl({
                clientName: client.name,
                locationName: location.name,
                address: location.address,
                link: routeLink,
              })}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Enviar la ruta a la finca ${location.name} por WhatsApp`}
              className={buttonVariants({ className: action })}
            >
              <MessageCircle aria-hidden />
              WhatsApp
            </a>
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Abrir finca ${location.name} en Maps (pestaña nueva)`}
              className={buttonVariants({ variant: "outline", className: action })}
            >
              <MapPin aria-hidden />
              Maps
            </a>
            <Button
              variant="outline"
              className={cn(action, copied === "done" && "border-ok bg-ok text-ok-foreground hover:bg-ok hover:text-ok-foreground")}
              aria-label={`Copiar la ruta a la finca ${location.name}`}
              onClick={copyLink}
            >
              {copied === "done" ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied === "done" ? "¡Copiado!" : "Copiar"}
            </Button>
          </div>
        ) : canManage ? (
          <Button variant="outline" className="h-11 w-full md:h-9" onClick={onEdit}>
            <MapPin aria-hidden />
            Agregar ubicación
            <span className="sr-only"> a la finca {location.name}</span>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">Falta la ubicación para enviarla al conductor.</p>
        )}
      </div>

      {/* The button itself shows a successful copy; this line only announces it to screen readers. */}
      <p role="status" aria-live="polite" className={cn("px-3 pb-3 text-sm text-muted-foreground empty:hidden", copied === "done" && "sr-only")}>
        {copied === "done" && "Link copiado."}
        {copied === "failed" && "No se pudo copiar. Mantén presionado el link para copiarlo."}
      </p>
      {copied === "failed" && routeLink && <p className="-mt-2 px-3 pb-3 text-xs break-all text-muted-foreground">{routeLink}</p>}
    </li>
  );
}

/** The fincas of the client: compact rows, one editor open at a time. */
function LocationsSection({
  client,
  canManage,
  onSaved,
}: {
  client: ClientRow;
  canManage: boolean;
  onSaved: (message: string) => void;
}) {
  // "new" is the add form; a number is the id of the finca being edited.
  const [editor, setEditor] = useState<"new" | number | null>(null);
  const [deleting, setDeleting] = useState<ClientLocationRow | undefined>();
  const addRef = useRef<HTMLButtonElement>(null);
  useReturnFocus(editor === "new", addRef);
  const missing = missingLocationCount(client);

  return (
    <section aria-labelledby={`client-${client.id}-locations`} className="space-y-3 border-t pt-6">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 id={`client-${client.id}-locations`} className="flex items-baseline gap-2 text-base font-semibold">
            Fincas
            <span className="num text-sm font-normal text-muted-foreground">{client.locations.length}</span>
          </h3>
          {missing > 0 && <p className="text-sm font-medium text-warn-foreground">{missing} sin ubicación</p>}
        </div>
        {canManage && (
          <Button
            ref={addRef}
            variant="outline"
            className="h-11 px-4 md:h-9"
            disabled={editor === "new"}
            onClick={() => setEditor("new")}
          >
            <Plus aria-hidden />
            Agregar finca
          </Button>
        )}
      </div>

      {client.locations.length === 0 && editor !== "new" ? (
        <p className="text-sm text-muted-foreground">Este cliente no tiene fincas registradas.</p>
      ) : (
        <ul className="space-y-3">
          {editor === "new" && (
            <li className="space-y-3 rounded-xl border bg-card p-3">
              <p className="text-[15px] font-semibold">Nueva finca</p>
              <LocationForm
                clientId={client.id}
                onCancel={() => setEditor(null)}
                onDone={(message) => {
                  onSaved(message);
                  setEditor(null);
                }}
              />
            </li>
          )}
          {client.locations.map((location) => (
            <LocationItem
              key={location.id}
              client={client}
              location={location}
              canManage={canManage}
              editing={editor === location.id}
              onEdit={() => setEditor(location.id)}
              onCloseEditor={() => setEditor(null)}
              onDelete={() => setDeleting(location)}
              onSaved={onSaved}
            />
          ))}
        </ul>
      )}

      {/* Rendered inside the sheet's dialog, so base-ui stacks it as a nested dialog and the sheet stays open. */}
      <ConfirmDeleteDialog
        open={deleting !== undefined}
        title="Eliminar finca"
        description={deleting && `${client.name} · ${deleting.name}`}
        warning={`Se eliminará la finca ${deleting?.name ?? ""}. Solo se puede eliminar si no tiene enturnamientos.`}
        action={() => (deleting ? deleteLocationAction(deleting.id) : Promise.resolve({ ok: false as const, error: "Sin finca." }))}
        onClose={() => setDeleting(undefined)}
        onDone={onSaved}
      />
    </section>
  );
}

/** The client sheet: its data and its fincas, both editable in place. */
export function ClientDetail({
  client,
  canManage,
  startEditing,
}: {
  client: ClientRow;
  canManage: boolean;
  /** Opens the data section already in edit mode. */
  startEditing: boolean;
}) {
  // The page toast sits under the sheet's backdrop, so saves are confirmed inside the sheet.
  const { message, flash } = useFlashMessage(5000);

  return (
    <div className="space-y-6">
      <p
        role="status"
        className="flex items-center gap-2 rounded-xl border border-ok-foreground/20 bg-ok px-3 py-2 text-sm text-ok-foreground empty:hidden"
      >
        {message && (
          <>
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            {message}
          </>
        )}
      </p>
      <DataSection client={client} canManage={canManage} startEditing={startEditing} onSaved={flash} />
      <LocationsSection client={client} canManage={canManage} onSaved={flash} />
    </div>
  );
}
