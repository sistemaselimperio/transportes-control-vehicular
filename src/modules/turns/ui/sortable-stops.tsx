"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type ScreenReaderInstructions,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const INSTRUCTIONS: ScreenReaderInstructions = {
  draggable:
    "Para mover la parada, presiona espacio o Enter, usa las flechas arriba y abajo y vuelve a presionar espacio o Enter para soltarla. Escape cancela.",
};

/** Stops are announced by their position in the list; the keys only identify them. */
function announcements(keys: readonly string[]): Announcements {
  const place = (id: string | number) => keys.indexOf(String(id)) + 1;
  return {
    onDragStart: ({ active }) => `Tomaste la parada ${place(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `La parada ${place(active.id)} está sobre la posición ${place(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `Soltaste la parada ${place(active.id)} en la posición ${place(over.id)}.` : `Soltaste la parada ${place(active.id)} sin moverla.`),
    onDragCancel: ({ active }) => `Se canceló el movimiento de la parada ${place(active.id)}.`,
  };
}

/** One row of the list: the drag handle (⋮⋮) at the start and the content beside it. */
function SortableRow({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex items-stretch gap-1 rounded-lg border bg-card", isDragging && "relative z-10 shadow-soft")}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={`Mover la parada ${label}`}
        className="flex w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-l-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-5" aria-hidden />
      </button>
      <div className="min-w-0 flex-1 py-1.5 pr-2">{children}</div>
    </li>
  );
}

/**
 * Reorderable list of the stops. Reorders with the mouse, a finger (a short press on the handle) or the keyboard
 * (space, arrows, space). The rows are the children, one per item, in the order of `items`.
 */
export function SortableStops<T extends { key: string }>({
  items,
  label,
  onReorder,
  renderItem,
}: {
  items: readonly T[];
  /** Accessible name of each item, e.g. its place. */
  label: (item: T) => string;
  onReorder: (activeKey: string, overKey: string) => void;
  renderItem: (item: T, index: number) => ReactNode;
}) {
  const contextId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const keys = items.map((i) => i.key);

  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) onReorder(String(active.id), String(over.id));
  }

  return (
    <DndContext id={contextId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ announcements: announcements(keys), screenReaderInstructions: INSTRUCTIONS }}>
      <SortableContext items={[...keys]} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2">
          {items.map((item, index) => (
            <SortableRow key={item.key} id={item.key} label={label(item)}>
              {renderItem(item, index)}
            </SortableRow>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}
