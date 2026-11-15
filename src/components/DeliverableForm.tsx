import { useEffect, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FORMATS, FIELDS, OPTIONS, MARKETING_OPTIONS, currentSeason, formatById, type DeliverableInput } from '@/lib/deliverables';

function Dropdown({ id, value, options, onChange, optional = true }: { id: string; value: string; options: string[]; onChange: (value: string) => void; optional?: boolean }) {
  return <Select value={value || '__none'} onValueChange={v => onChange(v === '__none' ? '' : v)}>
    <SelectTrigger id={id} className="bg-card"><SelectValue /></SelectTrigger>
    <SelectContent>{optional && <SelectItem value="__none">Not Included</SelectItem>}{options.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
  </Select>;
}

export function DeliverableForm({ busy, onCreate }: { busy: boolean; onCreate: (input: DeliverableInput) => void }) {
  const [formatId, setFormatId] = useState('store-flyers');
  const [headline, setHeadline] = useState('');
  const [fields, setFields] = useState<Record<string, string | boolean>>({});
  const format = formatById(formatId);
  useEffect(() => { setFields({ season: currentSeason() }); }, []);
  function changeFormat(name: string) {
    const next = FORMATS.find(f => f.name === name);
    if (!next) return;
    setFormatId(next.id);
    setFields(next.fields.includes('season') ? { season: currentSeason() } : {});
  }
  function set(key: string, value: string | boolean) { setFields(old => ({ ...old, [key]: value })); }
  function text(key: string, label: string, type = 'text') {
    return <div className="min-w-0 space-y-2" key={key}><Label htmlFor={key}>{label}</Label><Input id={key} type={type} value={String(fields[key] ?? '')} onChange={e => set(key, e.target.value)} maxLength={1000} /></div>;
  }
  return <form className="w-full max-w-3xl space-y-6" onSubmit={e => {
    e.preventDefault();
    const allowed = Object.fromEntries(Object.entries(fields).filter(([key]) => key !== 'season' || format.fields.includes('season')));
    onCreate({ formatId, headline, fields: allowed });
  }}>
    <fieldset disabled={busy} className="space-y-6">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="format">Format</Label><Dropdown id="format" value={format.name} options={FORMATS.map(f => f.name)} onChange={changeFormat} optional={false} /></div>
        <div className="flex items-end pb-2 text-sm text-muted-foreground">{format.size}</div>
      </div>
      <div className="space-y-2"><Label htmlFor="headline">Headline <span className="text-muted-foreground">(Required)</span></Label><Input id="headline" value={headline} onChange={e => setHeadline(e.target.value)} required maxLength={200} placeholder="Your headline" /></div>
      <div className="border-t pt-5"><h2 className="mb-4 text-2xl text-primary">Optional Fields</h2>
        <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
          {format.fields.map(field => {
            const value = String(fields[field] ?? '');
            const options = field === 'marketingOption' ? MARKETING_OPTIONS.filter(o => o.formats.includes(formatId)).map(o => o.name) : OPTIONS[field as keyof typeof OPTIONS];
            if (field === 'onlineOrdering') return <div key={field} className="flex min-h-9 items-center gap-2"><input id={field} type="checkbox" checked={fields[field] === true} onChange={e => set(field, e.target.checked)} className="h-4 w-4 accent-primary" /><Label htmlFor={field}>{FIELDS[field]}</Label></div>;
            if (!options) return text(field, FIELDS[field]);
            return <div key={field} className="min-w-0 space-y-3"><div className="space-y-2"><Label htmlFor={field}>{FIELDS[field]}</Label><Dropdown id={field} value={value} options={options} onChange={v => set(field, v)} /></div>
              {field === 'dateDuration' && (value === 'Single Date' || value === 'Date Range') && text('startDate', value === 'Single Date' ? 'Date' : 'Start Date', 'date')}
              {field === 'dateDuration' && value === 'Date Range' && text('endDate', 'End Date', 'date')}
              {field === 'time' && value === 'Set Start and End Time' && <>{text('startTime','Start Time','time')}{text('endTime','End Time','time')}</>}
              {field === 'setting' && value === 'Other (type your own)' && text('customSetting','Your Setting')}
              {field === 'location' && value === 'Specific Store' && <>{text('storeName','Store Name')}{text('storeAddress','Store Address')}{text('storePhone','Store Phone','tel')}</>}
            </div>;
          })}
        </div>
      </div>
      <Button type="submit" size="lg" disabled={busy || !headline.trim()} className="w-full sm:w-auto">{busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Generate Design</Button>
    </fieldset>
  </form>;
}