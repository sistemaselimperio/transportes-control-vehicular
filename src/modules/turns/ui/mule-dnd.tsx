"use client";

import {
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Active,
  type Announcements,
  type Over,
} from "@dnd-kit/core";
import { ArrowRightLeft, Copy, Plus, Trash2, Users, type LucideIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { PlateText } from "@/components/app/plate-text";
import { cn } from "@/lib/utils";
import { formatShortDate } from "@/modules/shared/domain/dates";
import { groupName, planDrop, type DropIntent, type DropSource, type DropTarget } from "../domain/mule-allotment";

type Entries = Parameters<typeof planDrop>[2];

const INTENT_LABELS: Record<DropIntent["kind"], { label: string; icon: LucideIcon; tone: string }> = {
  assign: { label: "Asignar", icon: Plus, tone: "bg-ok text-ok-foreground" },
  copy: { label: "Copiar", icon: Copy, tone: "bg-secondary text-secondary-foreground" },
  move: { label: "Mover", icon: ArrowRightLeft, tone: "bg-primary text-primary-foreground" },
  clash: { label: "Elegir grupo", icon: Users, tone: "bg-warn text-warn-foreground" },
  remove: { label: "Quitar", icon: Trash2, tone: "bg-danger text-danger-foreground" },
};

const sourceOf = (active: Active) => active.data.current as DropSource;
const targetOf = (over: Over) => over.data.current as DropTarget;

const placeText = (target: DropTarget) => (target.kind === "libres" ? "Libres" : `${groupName(target.group)}, ${formatShortDate(target.date)}`);

function announcements(intentOf: (active: Active, over: Over | null) => DropIntent | null): Announcements {
  const describe = (active: Active, over: Over) => {
    const intent = intentOf(active, over);
    return `${intent ? INTENT_LABELS[intent.kind].label : "Sin cambios"}: ${sourceOf(active).plate} en ${placeText(targetOf(over))}.`;
  };
  return {
    onDragStart: ({ active }) => `Tomaste la placa ${sourceOf(active).plate}.`,
    onDragOver: ({ active, over }) => (over ? describe(active, over) : undefined),
    onDragEnd: ({ active, over }) => (over ? describe(active, over) : `Soltaste la placa ${sourceOf(active).plate} fuera de la tabla.`),
    onDragCancel: ({ active }) => `Se canceló el movimiento de la placa ${sourceOf(active).plate}.`,
  };
}

/** Drag and drop of the plates with the mouse. Keyboard and touch keep the buttons, so there is no other sensor. */
export function MuleDnd({ entries, onDrop, children }: { entries: Entries; onDrop: (intent: DropIntent) => void; children: ReactNode }) {
  const contextId = useId();
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
  const [drag, setDrag] = useState<{ source: DropSource; target: DropTarget | null } | null>(null);
  const intentOf = (active: Active, over: Over | null) => (over ? planDrop(sourceOf(active), targetOf(over), entries) : null);
  const hovering = drag?.target ? planDrop(drag.source, drag.target, entries) : null;
  const badge = hovering ? INTENT_LABELS[hovering.kind] : null;

  return (
    <DndContext
      id={contextId}
      sensors={sensors}
      collisionDetection={pointerWithin}
      accessibility={{
        announcements: announcements(intentOf),
        screenReaderInstructions: { draggable: "Con el ratón puedes arrastrar la placa. Con el teclado usa los botones de la tabla." },
      }}
      onDragStart={({ active }) => setDrag({ source: sourceOf(active), target: null })}
      onDragOver={({ active, over }) => setDrag({ source: sourceOf(active), target: over ? targetOf(over) : null })}
      onDragCancel={() => setDrag(null)}
      onDragEnd={({ active, over }) => {
        setDrag(null);
        const intent = intentOf(active, over);
        if (intent) onDrop(intent);
      }}
    >
      {children}
      {/* No drop animation: the plate must not fly back while the change is saved. */}
      <DragOverlay dropAnimation={null}>
        {drag && (
          <div className="flex w-max cursor-grabbing items-center gap-2 rounded-lg border bg-card px-2 py-1.5 text-sm font-semibold shadow-soft">
            <span className="num">
              <PlateText plate={drag.source.plate} />
            </span>
            {badge && (
              <span className={cn("inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-xs font-medium", badge.tone)}>
                <badge.icon className="size-3.5" aria-hidden />
                {badge.label}
              </span>
            )}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

/**
 * Makes its content draggable. Only the wrapper listens to the mouse: the button inside keeps its click and
 * its keyboard use (dnd-kit's focus attributes are left out on purpose).
 */
export function Draggable({ id, source, disabled, children }: { id: string; source: DropSource; disabled: boolean; children: ReactNode }) {
  const { listeners, setNodeRef, isDragging } = useDraggable({ id, data: source, disabled });
  return (
    <div ref={setNodeRef} {...listeners} className={cn("select-none", !disabled && "cursor-grab [&_button]:cursor-grab", isDragging && "opacity-40")}>
      {children}
    </div>
  );
}

/** Table cells that take plates; highlighted while dropping there would change something. */
export function DropCell({ target, entries, colSpan, className, children }: { target: DropTarget; entries: Entries; colSpan?: number; className?: string; children: ReactNode }) {
  const id = target.kind === "cell" ? `${target.group}|${target.date}` : "libres";
  const { setNodeRef, isOver, active } = useDroppable({ id, data: target });
  const valid = isOver && active !== null && planDrop(sourceOf(active), target, entries) !== null;
  return (
    <td ref={setNodeRef} colSpan={colSpan} className={cn(className, "transition-colors motion-reduce:transition-none", valid && "bg-accent ring-2 ring-brand ring-inset")}>
      {children}
    </td>
  );
}
