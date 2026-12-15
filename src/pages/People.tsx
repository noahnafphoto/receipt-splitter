import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Avatar, Page } from "../components/ui";
import { addMember, db, memberInUse } from "../lib/db";
import type { TripData } from "../lib/hooks";
import type { Member } from "../lib/types";

async function setPayer(m: Member, isPayer: boolean) {
  if (m.isPayer === isPayer) return;
  if (!isPayer && (await db.receipts.where("payerId").equals(m.id).count()) > 0) {
    alert(`${m.name} already paid for a receipt, so they stay a payer.`);
    return;
  }
  await db.members.update(m.id, { isPayer });
}

export default function People({ data }: { data: TripData }) {
  const [params] = useSearchParams();
  const setup = params.get("setup") === "1";
  const nav = useNavigate();
  const { trip, payers, members } = data;
  const others = members.filter((m) => !m.isPayer);
  const [dragging, setDragging] = useState<Member | null>(null);

  // Hold briefly to pick up on touch screens, so normal scrolling still works.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  if (!trip) return null;

  function onStart(e: DragStartEvent) {
    setDragging(members.find((m) => m.id === e.active.id) ?? null);
    navigator.vibrate?.(10);
  }
  function onEnd(e: DragEndEvent) {
    setDragging(null);
    const m = members.find((x) => x.id === e.active.id);
    if (!m || !e.over) return;
    setPayer(m, e.over.id === "payers");
  }

  return (
    <Page title={setup ? "Set up your group" : "People"}>
      <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setDragging(null)}>
        <section className="space-y-2">
          <h2 className="text-base font-bold">{setup && <span className="text-brand">1. </span>}Who's paying?</h2>
          <p className="text-sm text-stone-500">Payers are the people who pay for group meals. They're in the group too.</p>
          <DropZone id="payers" list={payers} dragging={dragging} emptyText="Drag a name here to make them a payer" />
          <AddRow tripId={trip.id} isPayer placeholder="Payer name" />
        </section>

        <section className="space-y-2 pt-2">
          <h2 className="text-base font-bold">{setup && <span className="text-brand">2. </span>}Who else is in the group?</h2>
          <p className="text-sm text-stone-500">
            {members.length} {members.length === 1 ? "person" : "people"} in the group. Press and hold a name to drag it between lists.
          </p>
          <DropZone id="group" list={others} dragging={dragging} emptyText="Drag a payer here if they won't pay for meals" />
          <AddRow tripId={trip.id} isPayer={false} placeholder="Name" />
        </section>

        <DragOverlay dropAnimation={null}>
          {dragging && (
            <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-2.5 shadow-xl ring-2 ring-brand dark:bg-stone-900">
              <Avatar member={dragging} />
              <span className="font-medium">{dragging.name}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {setup && (
        <button className="btn-primary w-full" disabled={payers.length === 0} onClick={() => nav("/", { replace: true })}>
          {payers.length === 0 ? "Add at least one payer" : "Done"}
        </button>
      )}
    </Page>
  );
}

function DropZone({ id, list, dragging, emptyText }: { id: string; list: Member[]; dragging: Member | null; emptyText: string }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const fromOtherList = dragging && (id === "payers") !== dragging.isPayer;
  const highlight = isOver && fromOtherList;

  return (
    <div ref={setNodeRef} data-drop={id} className={`rounded-2xl transition ${highlight ? "bg-brand/10 ring-2 ring-brand" : fromOtherList ? "outline-2 outline-dashed outline-brand/50" : ""}`}>
      {list.length === 0 ? (
        dragging || id === "payers" ? (
          <div className="rounded-2xl border-2 border-dashed border-stone-300 px-4 py-5 text-center text-sm text-stone-500 dark:border-stone-700">{emptyText}</div>
        ) : null
      ) : (
        <ul className="card divide-y divide-stone-100 p-0 dark:divide-stone-800">
          {list.map((m) => (
            <MemberRow key={m.id} m={m} dimmed={dragging?.id === m.id} />
          ))}
        </ul>
      )}
    </div>
  );
}

function DragHandle({ id, children }: { id: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className="flex min-w-0 flex-1 cursor-grab touch-manipulation items-center gap-3 select-none [-webkit-touch-callout:none]" aria-label="Drag to move">
      {children}
    </div>
  );
}

function MemberRow({ m, dimmed }: { m: Member; dimmed: boolean }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(m.name);

  async function save() {
    if (name.trim()) await db.members.update(m.id, { name: name.trim() });
    setEditing(false);
  }
  async function remove() {
    if (await memberInUse(m.id)) {
      alert(`${m.name} is on receipts already, so they can only be renamed.`);
      return;
    }
    if (confirm(`Remove ${m.name}?`)) await db.members.delete(m.id);
  }

  return (
    <li data-member={m.name} className={`flex items-center gap-3 px-4 py-2.5 transition ${dimmed ? "opacity-30" : ""}`}>
      {editing ? (
        <>
          <Avatar member={m} />
          <input
            autoFocus
            className="input flex-1 py-1.5"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => e.key === "Enter" && save()}
          />
        </>
      ) : (
        <DragHandle id={m.id}>
          <span className="text-stone-300 dark:text-stone-600">⠿</span>
          <Avatar member={m} />
          <button className="flex-1 truncate text-left font-medium" onClick={() => setEditing(true)}>
            {m.name}
          </button>
        </DragHandle>
      )}
      <button
        className="rounded-lg px-2 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
        onClick={() => setPayer(m, !m.isPayer)}
      >
        {m.isPayer ? "Not a payer" : "Make payer"}
      </button>
      <button aria-label={`Remove ${m.name}`} className="rounded-lg px-2 py-1 text-stone-400 hover:bg-stone-100 hover:text-rose-600 dark:hover:bg-stone-800" onClick={remove}>
        ✕
      </button>
    </li>
  );
}

function AddRow({ tripId, isPayer, placeholder }: { tripId: string; isPayer: boolean; placeholder: string }) {
  const [name, setName] = useState("");
  async function add() {
    const n = name.trim();
    if (!n) return;
    setName("");
    await addMember(tripId, n, isPayer);
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <input className="input flex-1" placeholder={placeholder} value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="next" />
      <button className="btn-secondary px-5" type="submit" disabled={!name.trim()}>
        Add
      </button>
    </form>
  );
}
