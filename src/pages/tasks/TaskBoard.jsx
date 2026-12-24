// Nástěnka: sloupce podle zvoleného seskupení. Karta jde přetáhnout myší i prstem (po krátkém podržení).
import { useState } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { CardBody } from "./TaskItem.jsx";
import { GroupIcon } from "./TaskGroups.jsx";

const STEP = 40;

function Draggable({ task, ctx }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: task.id, disabled: !ctx.can || !!ctx.selection });
  return (
    <div ref={setNodeRef} {...listeners} className="mu-item mu-drag" data-task={task.id} data-focused={ctx.focused === task.id || undefined} data-dragging={isDragging || undefined}>
      <CardBody task={task} ctx={ctx} />
    </div>
  );
}
function Column({ group, ctx }) {
  const locked = ctx.by === "when" && group.key === "late";
  const { setNodeRef, isOver } = useDroppable({ id: group.key, disabled: locked });
  const [shown, setShown] = useState(STEP);
  return (
    <section ref={setNodeRef} className="mu-column" data-column={group.key} data-over={isOver || undefined} aria-label={group.label}>
      <div className="mu-group-head">
        <span><GroupIcon by={ctx.by} group={group} projects={ctx.projects} /><span>{group.label}</span><small className="mu-count">{group.items.length}</small></span>
        {group.minutes > 0 && <small>{formatEstimate(group.minutes)}</small>}
      </div>
      <div className="mu-stack">
        {group.items.slice(0, shown).map((t) => <Draggable key={t.id} task={t} ctx={ctx} />)}
        {group.items.length > shown && <button type="button" className="mu-add" onClick={() => setShown(shown + STEP)}>Zobrazit další {group.items.length - shown}</button>}
        {!group.items.length && <p className="mu-nothing">Prázdné</p>}
      </div>
    </section>
  );
}
export function TaskBoard({ groups, ctx, onDrop }) {
  const [active, setActive] = useState(null);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 8 } }), useSensor(TouchSensor, { activationConstraint: { delay: 260, tolerance: 8 } }));
  const task = active && groups.flatMap((g) => g.items).find((t) => t.id === active);
  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin}
      onDragStart={({ active: a }) => { navigator.vibrate?.(15); setActive(a.id); }} onDragCancel={() => setActive(null)}
      onDragEnd={({ active: a, over }) => {
        setActive(null);
        const from = groups.find((g) => g.items.some((t) => t.id === a.id));
        if (over && from && over.id !== from.key) onDrop(from.items.find((t) => t.id === a.id), over.id);
      }}>
      <div className="mu-board" data-dragging={active || undefined}>{groups.map((g) => <Column key={g.key} group={g} ctx={ctx} />)}</div>
      <DragOverlay dropAnimation={null}>{task && <div className="mu-item mu-lift"><CardBody task={task} ctx={ctx} /></div>}</DragOverlay>
    </DndContext>
  );
}
