import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Avatar, Page } from "../components/ui";
import { addMember, db, memberInUse } from "../lib/db";
import type { TripData } from "../lib/hooks";
import type { Member } from "../lib/types";

export default function People({ data }: { data: TripData }) {
  const [params] = useSearchParams();
  const setup = params.get("setup") === "1";
  const nav = useNavigate();
  const { trip, payers, members } = data;
  const others = members.filter((m) => !m.isPayer);
  if (!trip) return null;

  return (
    <Page title={setup ? "Set up your group" : "People"}>
      <section className="space-y-2">
        <h2 className="text-base font-bold">{setup && <span className="text-brand">1. </span>}Who's paying?</h2>
        <p className="text-sm text-stone-500">Payer profiles are the people who pay for group meals. They're in the group too.</p>
        <MemberList list={payers} />
        <AddRow tripId={trip.id} isPayer placeholder="Payer name" />
      </section>

      <section className="space-y-2 pt-2">
        <h2 className="text-base font-bold">{setup && <span className="text-brand">2. </span>}Who else is in the group?</h2>
        <p className="text-sm text-stone-500">
          {members.length} {members.length === 1 ? "person" : "people"} in the group so far.
        </p>
        <MemberList list={others} />
        <AddRow tripId={trip.id} isPayer={false} placeholder="Name" />
      </section>

      {setup && (
        <button className="btn-primary w-full" disabled={payers.length === 0} onClick={() => nav("/", { replace: true })}>
          {payers.length === 0 ? "Add at least one payer" : "Done"}
        </button>
      )}
    </Page>
  );
}

function MemberList({ list }: { list: Member[] }) {
  if (list.length === 0) return null;
  return (
    <ul className="card divide-y divide-stone-100 p-0 dark:divide-stone-800">
      {list.map((m) => (
        <MemberRow key={m.id} m={m} />
      ))}
    </ul>
  );
}

function MemberRow({ m }: { m: Member }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(m.name);

  async function save() {
    if (name.trim()) await db.members.update(m.id, { name: name.trim() });
    setEditing(false);
  }
  async function togglePayer() {
    if (m.isPayer && (await db.receipts.where("payerId").equals(m.id).count()) > 0) {
      alert(`${m.name} already paid for receipts, so they stay a payer.`);
      return;
    }
    await db.members.update(m.id, { isPayer: !m.isPayer });
  }
  async function remove() {
    if (await memberInUse(m.id)) {
      alert(`${m.name} is on receipts already, so they can only be renamed.`);
      return;
    }
    if (confirm(`Remove ${m.name}?`)) await db.members.delete(m.id);
  }

  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <Avatar member={m} />
      {editing ? (
        <input
          autoFocus
          className="input flex-1 py-1.5"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
      ) : (
        <button className="flex-1 text-left font-medium" onClick={() => setEditing(true)}>
          {m.name}
        </button>
      )}
      <button className="rounded-lg px-2 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800" onClick={togglePayer}>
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
