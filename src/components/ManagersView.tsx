import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, CheckCircle2, Loader2, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { reviewMarketing } from '@/lib/marketing.functions';
import { daysRemaining } from '@/lib/marketing-rules';

/** The submission fields this view needs (rows come from listMarketing). */
type Row = {
  id: string; title: string; status: string; submitted_by: string; sender_email: string; sender_name?: string;
  version_number: number; submitted_at: string; approved_at: string | null; delete_at: string | null; url: string | null;
};

type Manager = { id: string; email: string; name: string; rows: Row[]; approved: number; inReview: number; needsChanges: number; latest: string };

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * Marketing's per-manager view: every manager who has submitted designs, and for each one
 * exactly what is in their Approved Inbox (plus anything still in review).
 */
export function ManagersView({ submissions }: { submissions: Row[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const managers = useMemo<Manager[]>(() => {
    const byId = new Map<string, Manager>();
    for (const row of submissions) {
      const m = byId.get(row.submitted_by) ?? { id: row.submitted_by, email: '', name: '', rows: [], approved: 0, inReview: 0, needsChanges: 0, latest: row.submitted_at };
      m.rows.push(row);
      if (!m.email && row.sender_email) m.email = row.sender_email;
      if (!m.name && row.sender_name) m.name = row.sender_name;
      if (row.status === 'approved') m.approved++;
      else if (row.status === 'needs_changes') m.needsChanges++;
      else if (row.status === 'inbox') m.inReview++;
      if (row.submitted_at > m.latest) m.latest = row.submitted_at;
      byId.set(row.submitted_by, m);
    }
    return [...byId.values()].sort((a, b) => b.latest.localeCompare(a.latest));
  }, [submissions]);

  const current = managers.find((m) => m.id === selected);
  if (current) return <ManagerDetail manager={current} onBack={() => setSelected(null)} />;

  const shown = managers.filter((m) => `${m.name} ${m.email || 'unknown'}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="flex-1 overflow-y-auto p-4 md:p-7">
    <h1 className="flex items-center gap-3 text-3xl text-primary"><Users /> Managers</h1>
    <p className="mt-1 text-xs text-muted-foreground">{managers.length} managers · see each manager’s Approved Inbox exactly as they do</p>
    <div className="relative mt-5 max-w-md">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or email" className="pl-9" />
    </div>
    {shown.length === 0
      ? <p className="mt-10 text-center text-muted-foreground">{managers.length ? 'No managers match your search.' : 'No managers have submitted designs yet.'}</p>
      : <div className="mt-5 overflow-x-auto rounded-lg border bg-card"><table className="w-full min-w-[560px] text-left text-xs">
          <thead className="bg-background text-[10px] text-muted-foreground"><tr>
            <th className="p-3 font-medium">MANAGER</th><th className="p-3 font-medium">APPROVED</th><th className="p-3 font-medium">IN REVIEW</th><th className="p-3 font-medium">NEEDS CHANGES</th><th className="p-3 font-medium">LAST SUBMITTED</th>
          </tr></thead>
          <tbody>{shown.map((m) => <tr key={m.id} className="cursor-pointer border-t hover:bg-muted/50" onClick={() => setSelected(m.id)}>
            <td className="p-3"><div className="font-semibold">{m.name || m.email || 'Unknown manager'}</div>{m.name && m.email && <div className="text-[11px] text-muted-foreground">{m.email}</div>}</td>
            <td className="p-3">{m.approved}</td><td className="p-3">{m.inReview}</td><td className="p-3">{m.needsChanges}</td>
            <td className="p-3">{fmt(m.latest)}</td>
          </tr>)}</tbody>
        </table></div>}
  </section>;
}

function ManagerDetail({ manager, onBack }: { manager: Manager; onBack: () => void }) {
  const approved = manager.rows.filter((r) => r.status === 'approved').sort((a, b) => (b.approved_at ?? '').localeCompare(a.approved_at ?? ''));
  const other = manager.rows.filter((r) => r.status !== 'approved' && r.status !== 'archived');
  return <section className="flex-1 overflow-y-auto p-4 md:p-7">
    <button onClick={onBack} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> All managers</button>
    <h1 className="mt-3 text-3xl text-primary">{manager.name || manager.email || 'Unknown manager'}</h1>
    {manager.name && manager.email && <p className="text-sm text-muted-foreground">{manager.email}</p>}
    <p className="mt-1 text-xs text-muted-foreground">{manager.approved} approved · {manager.inReview} in review · {manager.needsChanges} needs changes</p>

    <h2 className="mt-6 flex items-center gap-2 text-xl text-primary"><CheckCircle2 className="size-5" /> Their Approved Inbox</h2>
    {approved.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Nothing approved for this manager.</p> : <Cards rows={approved} />}

    {other.length > 0 && <>
      <h2 className="mt-8 text-xl text-primary">Still in review</h2>
      <Cards rows={other} />
    </>}
  </section>;
}

function Cards({ rows }: { rows: Row[] }) {
  const reviewFn = useServerFn(reviewMarketing);
  const qc = useQueryClient();
  const [toDelete, setToDelete] = useState<Row | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => reviewFn({ data: { ids: [id], action: 'delete' } }),
    onSuccess: () => {
      toast.success('Design deleted.');
      setToDelete(null);
      qc.invalidateQueries({ queryKey: ['marketing'] });
      qc.invalidateQueries({ queryKey: ['manager-inbox'] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Delete failed.'),
  });

  return <>
    <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{rows.map((row) =>
      <article key={row.id} className="overflow-hidden rounded-lg border bg-card transition-colors hover:border-primary">
        <Link to="/marketing/$submissionId" params={{ submissionId: row.id }} className="block">
          <div className="flex h-44 justify-center bg-muted p-2">{row.url && <img src={row.url} alt={row.title} className="h-full max-w-full object-contain" />}</div>
          <div className="p-3">
            <p className="truncate text-sm font-semibold">{row.title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {row.status === 'approved' && row.approved_at
                ? `Approved ${fmt(row.approved_at)}${row.delete_at ? ` · Deletes in ${daysRemaining(row.delete_at)} days` : ''}`
                : `Sent ${fmt(row.submitted_at)} · ${row.status === 'needs_changes' ? 'Needs changes' : 'In review'}`}
            </p>
          </div>
        </Link>
        <div className="border-t p-2">
          <Button size="sm" variant="outline" className="w-full text-destructive hover:text-destructive" onClick={() => setToDelete(row)}><Trash2 /> Delete</Button>
        </div>
      </article>)}</div>

    <Dialog open={toDelete !== null} onOpenChange={(open) => !open && !remove.isPending && setToDelete(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle className="text-2xl text-primary">Delete this design?</DialogTitle></DialogHeader>
        <p className="text-sm">“{toDelete?.title}” will be permanently removed from Marketing Review and from the manager’s Approved Inbox. This can’t be undone. The manager’s original design in Brand Studio is kept.</p>
        <DialogFooter>
          <Button variant="outline" disabled={remove.isPending} onClick={() => setToDelete(null)}>Cancel</Button>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => toDelete && remove.mutate(toDelete.id)}>{remove.isPending && <Loader2 className="animate-spin" />} Delete</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
