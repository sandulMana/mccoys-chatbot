import { useEffect, useState } from 'react';
import { ImageUp, Loader2, Send, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FORMATS, FIELDS, OPTIONS, MARKETING_OPTIONS, DESIGN_STYLES, currentSeason, formatById, type DeliverableInput } from '@/lib/deliverables';

function Dropdown({ id, value, options, onChange, optional = true }: { id: string; value: string; options: string[]; onChange: (value: string) => void; optional?: boolean }) {
  return <Select value={value || '__none'} onValueChange={v => onChange(v === '__none' ? '' : v)}>
    <SelectTrigger id={id} className="bg-card"><SelectValue /></SelectTrigger>
    <SelectContent>{optional && <SelectItem value="__none">Not Included</SelectItem>}{options.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
  </Select>;
}

const PHOTO_MAX_MB = 10;

const STYLE_OPTIONS: { value: (typeof DESIGN_STYLES)[number]; description: string }[] = [
  { value: DESIGN_STYLES[0], description: 'Clean and on-brand: bold headline, simple layout, plenty of breathing room.' },
  { value: DESIGN_STYLES[1], description: 'Eye-catching and energetic: full photo background, big headline, featured product and price.' },
];

/** Grey example text shown in empty text boxes so managers know what to enter. */
const PLACEHOLDERS: Record<string, string> = {
  sponsor: 'Brand partnering on the promotion, e.g. Stihl',
  sku: 'Product number from the catalog, e.g. 104552',
  productName: 'Full product name, e.g. Stihl FS 56 RC-E Gas Trimmer',
  price: 'Sale price, e.g. $199.99',
  customSetting: 'Describe the background scene, e.g. Ranch fence at sunrise',
  storeName: 'e.g. McCoy’s Round Rock',
  storeAddress: 'e.g. 123 Main St, Round Rock, TX',
  storePhone: 'e.g. (512) 555-0123',
};

/** Optional photo the manager wants featured in the design (all formats). */
function PhotoField({ photo, onChange }: { photo: File | null; onChange: (file: File | null) => void }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  function pick(file: File | null) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast.error('Upload a JPG, PNG or WebP photo.'); return; }
    if (file.size > PHOTO_MAX_MB * 1024 * 1024) { toast.error(`Photos must be ${PHOTO_MAX_MB} MB or smaller.`); return; }
    onChange(file);
  }
  useEffect(() => {
    if (!photo) { setPreview(null); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return <div className="space-y-2 sm:col-span-2">
    <Label htmlFor="photo">Photo <span className="text-muted-foreground">(optional)</span></Label>
    <p className="text-xs text-muted-foreground">Add a photo of your store, team, event or product to feature in the design.</p>
    {photo && preview
      ? <div className="flex items-center gap-3 rounded-md border bg-card p-2">
          <img src={preview} alt="Selected photo" className="h-16 w-16 rounded object-cover" />
          <span className="min-w-0 flex-1 truncate text-sm">{photo.name}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)} aria-label="Remove photo"><X /> Remove</Button>
        </div>
      : <label
          htmlFor="photo"
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0] ?? null); }}
          className={`relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors ${dragging ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary hover:bg-accent'}`}
        >
          <ImageUp className="size-8 text-primary" />
          <span className="text-sm font-semibold">Click to upload a photo <span className="font-normal text-muted-foreground">or drag it here</span></span>
          <span className="text-xs text-muted-foreground">JPG, PNG or WebP · up to {PHOTO_MAX_MB} MB</span>
          <input id="photo" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e => { pick(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        </label>}
  </div>;
}

const SOCIAL_MAX_MB = 20;

/** Social Media: no form, just one finished image sent straight to Marketing for review. */
function SocialUpload({ busy, onSubmit }: { busy: boolean; onSubmit: (image: File) => void }) {
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  function pick(file: File | null) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) { toast.error('Upload a PNG or JPG image.'); return; }
    if (file.size > SOCIAL_MAX_MB * 1024 * 1024) { toast.error(`Images must be ${SOCIAL_MAX_MB} MB or smaller.`); return; }
    setImage(file);
  }
  useEffect(() => {
    if (!image) { setPreview(null); return; }
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  return <div className="space-y-4">
    {image && preview
      ? <div className="space-y-3 rounded-lg border bg-card p-3">
          <img src={preview} alt="Selected post" className="mx-auto max-h-96 rounded object-contain" />
          <div className="flex items-center gap-3"><span className="min-w-0 flex-1 truncate text-sm">{image.name}</span>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setImage(null)} aria-label="Remove image"><X /> Remove</Button></div>
        </div>
      : <label htmlFor="social-image"
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0] ?? null); }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-16 text-center transition-colors ${dragging ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary hover:bg-accent'}`}>
          <ImageUp className="size-10 text-primary" />
          <span className="text-base font-semibold">Upload your post <span className="font-normal text-muted-foreground">or drag it here</span></span>
          <span className="text-xs text-muted-foreground">PNG or JPG · up to {SOCIAL_MAX_MB} MB</span>
          <input id="social-image" type="file" accept="image/png,image/jpeg" className="sr-only" disabled={busy} onChange={e => { pick(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        </label>}
    <Button type="button" size="lg" disabled={busy || !image} onClick={() => image && onSubmit(image)} className="w-full sm:w-auto">{busy ? <Loader2 className="animate-spin" /> : <Send />} Send for review</Button>
  </div>;
}

export function DeliverableForm({ busy, onCreate, onSocial }: { busy: boolean; onCreate: (input: DeliverableInput, photo: File | null) => void; onSocial: (image: File) => void }) {
  const [photo, setPhoto] = useState<File | null>(null);
  // Kept outside `fields` so it survives switching formats.
  const [designStyle, setDesignStyle] = useState<string>(DESIGN_STYLES[0]);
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
  const websiteCheckbox = <div className="flex items-center gap-2"><input id="website" type="checkbox" checked={fields['website'] === true} onChange={e => set('website', e.target.checked)} className="h-4 w-4 accent-primary" /><Label htmlFor="website">Include mccoys.com</Label></div>;
  function text(key: string, label: string, type = 'text') {
    return <div className="min-w-0 space-y-2" key={key}><Label htmlFor={key}>{label}</Label><Input id={key} type={type} value={String(fields[key] ?? '')} onChange={e => set(key, e.target.value)} maxLength={1000} placeholder={PLACEHOLDERS[key]} /></div>;
  }
  const formatPicker = <div className="grid gap-5 sm:grid-cols-2">
    <div className="space-y-2"><Label htmlFor="format">Format</Label><Dropdown id="format" value={format.name} options={FORMATS.map(f => f.name)} onChange={changeFormat} optional={false} /></div>
    <div className="flex items-end pb-2 text-sm text-muted-foreground">{format.id === 'social-media' ? 'Upload a finished post for Marketing to review' : format.size}</div>
  </div>;
  if (format.id === 'social-media') return <div className="w-full max-w-3xl space-y-6"><fieldset disabled={busy}>{formatPicker}</fieldset><SocialUpload busy={busy} onSubmit={onSocial} /></div>;
  return <form className="w-full max-w-3xl space-y-6" onSubmit={e => {
    e.preventDefault();
    const allowed = Object.fromEntries(Object.entries(fields).filter(([key]) => key !== 'season' || format.fields.includes('season')));
    onCreate({ formatId, headline, fields: { ...allowed, designStyle } }, photo);
  }}>
    <fieldset disabled={busy} className="space-y-6">
      {formatPicker}
      <div className="space-y-2">
        <Label>Design Style</Label>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Design Style">
          {STYLE_OPTIONS.map(option => {
            const active = designStyle === option.value;
            return <button key={option.value} type="button" role="radio" aria-checked={active} onClick={() => setDesignStyle(option.value)}
              className={`rounded-lg border-2 bg-card p-4 text-left transition-colors ${active ? 'border-primary bg-accent' : 'border-border hover:border-primary/60'}`}>
              <div className="font-semibold">{option.value}</div>
              <div className="mt-1 text-xs text-muted-foreground">{option.description}</div>
            </button>;
          })}
        </div>
      </div>
      <div className="space-y-2"><Label htmlFor="headline">Headline <span className="text-muted-foreground">(Required)</span></Label><Input id="headline" value={headline} onChange={e => setHeadline(e.target.value)} required maxLength={200} placeholder="Your headline" /></div>
      <div className="border-t pt-5"><h2 className="text-2xl text-primary">Information You Want to Include</h2>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">Fill in everything that should appear on your design. Only the details you enter here will be shown, so leave anything you don’t want blank.</p>
        <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
          {format.fields.map(field => {
            const value = String(fields[field] ?? '');
            const options = field === 'marketingOption' ? MARKETING_OPTIONS.filter(o => o.formats.includes(formatId)).map(o => o.name) : OPTIONS[field as keyof typeof OPTIONS];
            if (field === 'onlineOrdering') return <div key={field} className="flex flex-col justify-center gap-3">
              <div className="flex items-center gap-2"><input id={field} type="checkbox" checked={fields[field] === true} onChange={e => set(field, e.target.checked)} className="h-4 w-4 accent-primary" /><Label htmlFor={field}>{FIELDS[field]}</Label></div>
              {websiteCheckbox}
            </div>;
            // Full-width, multi-line box so managers know they can write more here.
            if (field === 'supportingText') return <div key={field} className="min-w-0 space-y-2 sm:col-span-2"><Label htmlFor={field}>{FIELDS[field]}</Label><Textarea id={field} rows={4} value={value} onChange={e => set(field, e.target.value)} maxLength={1000} placeholder="A couple of short sentences that support your headline, e.g. ‘Everything you need for your backyard projects.’" className="bg-card" /></div>;
            if (!options) return text(field, FIELDS[field]);
            return <div key={field} className="min-w-0 space-y-3"><div className="space-y-2"><Label htmlFor={field}>{FIELDS[field]}</Label><Dropdown id={field} value={value} options={options} onChange={v => set(field, v)} /></div>
              {field === 'dateDuration' && (value === 'Single Date' || value === 'Date Range') && text('startDate', value === 'Single Date' ? 'Date' : 'Start Date', 'date')}
              {field === 'dateDuration' && value === 'Date Range' && text('endDate', 'End Date', 'date')}
              {field === 'time' && value === 'Set Start and End Time' && <>{text('startTime','Start Time','time')}{text('endTime','End Time','time')}</>}
              {field === 'setting' && value === 'Other (type your own)' && text('customSetting','Your Setting')}
              {field === 'location' && value === 'Specific Store' && <>{text('storeName','Store Name')}{text('storeAddress','Store Address')}{text('storePhone','Store Phone','tel')}</>}
            </div>;
          })}
          {/* Formats without Online Ordering still get the website checkbox in its own cell. */}
          {!format.fields.includes('onlineOrdering') && <div className="flex min-h-9 items-center">{websiteCheckbox}</div>}
          <PhotoField photo={photo} onChange={setPhoto} />
        </div>
      </div>
      <Button type="submit" size="lg" disabled={busy || !headline.trim()} className="w-full sm:w-auto">{busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Generate Design</Button>
    </fieldset>
  </form>;
}