import { z } from 'zod';

export const FIELDS = {
  supportingText: 'Supporting Text', marketingOption: 'Purpose', dateDuration: 'Date/Duration',
  time: 'Time', location: 'Location', sponsor: 'Sponsor', sku: 'SKU', productName: 'Product Name',
  price: 'Price', season: 'Season/Occasion', setting: 'Setting', onlineOrdering: 'Online Ordering',
} as const;
export type Field = keyof typeof FIELDS;
type Format = { id: string; name: string; size: string; width: number; height: number; renderSize: string; fields: Field[] };
export const FORMATS: Format[] = [
  { id: 'store-flyers', name: 'Store Flyers', size: '8.75 × 11.25 in', width: 2625, height: 3375, renderSize: '1408x1808', fields: ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','season','setting','onlineOrdering'] },
  { id: 'bag-stuffer', name: 'Bag Stuffer', size: '4.25 × 5.5 in · 4-up on 8.5 × 11 in', width: 1275, height: 1650, renderSize: '1280x1648', fields: ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','season','onlineOrdering'] },
  { id: 'banner', name: 'Banner', size: '2550 × 1350 px · 8.5 × 4.5 in', width: 2550, height: 1350, renderSize: '2544x1344', fields: ['supportingText','marketingOption','dateDuration','sku','productName','season','setting'] },
  { id: 'counter-card', name: 'Counter Card', size: '5 × 7 in', width: 1500, height: 2100, renderSize: '1504x2096', fields: ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName'] },
  { id: 'social-media', name: 'Social Media', size: '1500 × 1500 px', width: 1500, height: 1500, renderSize: '1504x1504', fields: ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','season','onlineOrdering'] },
  { id: 'sandwich-board', name: 'Sandwich Board', size: '8.5 × 11 in', width: 2550, height: 3300, renderSize: '1392x1808', fields: ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','onlineOrdering'] },
];
export const OPTIONS = {
  season: ['Spring','Summer','Fall','Winter'],
  setting: ['In-Store','Drive-Thru Lumberyard','Job Site','Wooden Backyard Deck at Dusk','Backyard / Outdoor Living','Garage Workshop with Pegboard Walls','Kitchen / Home Interior','Farm & Ranch','Plain Background','Other (type your own)'],
  dateDuration: ['Single Date','Date Range','While Supplies Last','Ongoing'],
  time: ['All Day','Set Start and End Time'],
  location: ['All Stores','Specific Store'],
};
/** What the piece of marketing is for (the form's "Purpose" dropdown; stored as `marketingOption`). */
export const PURPOSES = [
  'Event Promotion', 'Holiday / Seasonal', 'Product Sale', 'Bundle Sale', 'Clearance / Closeout',
  'New Product Launch', 'Brand Partner Promotion', 'Loyalty Program', 'Bucket Fill',
  'Contractor / Pro Promotion', 'Store Services', 'Community & Giveaways', 'Customer Reviews & Feedback',
  'Discount Program', 'Store Announcement', 'Now Hiring', "McCoy's App & Card",
];
/** The old "Marketing Option" choices, still accepted so designs made with them keep opening. */
const LEGACY_MARKETING_OPTIONS = ['Free Delivery','Google Reviews','Deer Corn/Mulch','Military Discount',"McCoy's App",'Loyalty Program','Stihl Tech & Servicing','Home Maintenance Checklist','Farm & Ranch FFA Discount','Raffle Related (Ex: BBQ Pit Raffle)','Customer Feedback Survey','Build-A-Bucket','Selling our Services',"McCoy's Card"];
export function currentSeason(date = new Date()) {
  const month = date.getMonth();
  return month >= 2 && month <= 4 ? 'Spring' : month >= 5 && month <= 7 ? 'Summer' : month >= 8 && month <= 10 ? 'Fall' : 'Winter';
}
export function formatById(id: string) {
  const format = FORMATS.find(f => f.id === id);
  if (!format) throw new Error('Choose a deliverable format.');
  return format;
}
/** The two generation styles managers can choose; the first is the default. */
export const DESIGN_STYLES = ["Classic McCoy's", 'Bold Retail'] as const;
/** Manager photos live at "<userId>/photos/<uuid>.<ext>" in the flyers bucket. */
export const PHOTO_PATH = /^[0-9a-f-]{36}\/photos\/[0-9a-f-]{36}\.(png|jpg|webp)$/;
export type DeliverableInput ={ formatId: string; headline: string; fields: Record<string, string | boolean> };
const inputSchema = z.object({ formatId: z.string(), headline: z.string().trim().min(1, 'Headline is required.').max(200), fields: z.record(z.union([z.string().trim().max(1000), z.boolean()])) });
export function validateDeliverable(input: DeliverableInput): DeliverableInput {
  const parsed = inputSchema.parse(input);
  const format = formatById(parsed.formatId);
  const fields: Record<string, string | boolean> = {};
  const extra = ['startDate','endDate','startTime','endTime','customSetting','storeName','storeAddress','storePhone','photoPath','website','designStyle'];
  for (const key of Object.keys(parsed.fields)) {
    if (!format.fields.includes(key as Field) && !extra.includes(key)) throw new Error(`${key} is not available for ${format.name}.`);
  }
  for (const field of format.fields) {
    const value = parsed.fields[field];
    if (value === '' || value === undefined || value === false) continue;
    if (field === 'onlineOrdering') {
      if (typeof value !== 'boolean') throw new Error('Online Ordering must be checked or unchecked.');
    } else {
      if (typeof value !== 'string') throw new Error(`${FIELDS[field]} must be text.`);
      const options = field === 'marketingOption' ? [...PURPOSES, ...LEGACY_MARKETING_OPTIONS] : OPTIONS[field as keyof typeof OPTIONS];
      if (options && !options.includes(value)) throw new Error(`Choose a listed ${FIELDS[field]} option.`);
    }
    fields[field] = value;
  }
  const copy = (key: string) => { const value = parsed.fields[key]; if (typeof value === 'string' && value) fields[key] = value; };
  if (fields['dateDuration'] === 'Single Date' || fields['dateDuration'] === 'Date Range') copy('startDate');
  if (fields['dateDuration'] === 'Date Range') copy('endDate');
  for (const key of ['startDate','endDate']) if (fields[key] && !/^\d{4}-\d{2}-\d{2}$/.test(String(fields[key]))) throw new Error('Choose a valid date.');
  if (fields['startDate'] && fields['endDate'] && fields['endDate'] < fields['startDate']) throw new Error('End Date must be on or after Start Date.');
  if (format.fields.includes('time')) {
    // Only a supplied event date implies all-day; otherwise omit hours entirely.
    if (!fields['time'] && fields['dateDuration']) fields['time'] = 'All Day';
    if (fields['time'] === 'Set Start and End Time') { copy('startTime'); copy('endTime'); }
  }
  for (const key of ['startTime','endTime']) if (fields[key] && !/^\d{2}:\d{2}$/.test(String(fields[key]))) throw new Error('Choose a valid time.');
  if (fields['setting'] === 'Other (type your own)') copy('customSetting');
  if (fields['location'] === 'Specific Store') for (const key of ['storeName','storeAddress','storePhone']) copy(key);
  // Design style (any format): one of DESIGN_STYLES; defaults to the classic McCoy's look.
  copy('designStyle');
  if (fields['designStyle'] && !(DESIGN_STYLES as readonly string[]).includes(String(fields['designStyle']))) throw new Error('Choose a listed design style.');
  // Optional "Include mccoys.com" checkbox (any format); only a checked box is kept.
  if (parsed.fields['website'] === true) fields['website'] = true;
  // Optional manager photo (any format): a storage path in the uploader's own photos folder.
  copy('photoPath');
  if (fields['photoPath'] && !PHOTO_PATH.test(String(fields['photoPath']))) throw new Error('That photo could not be used. Please upload it again.');
  return { ...parsed, fields };
}
const PREFIX = 'McCoy’s Deliverable Request\n';
export function serializeDeliverable(input: DeliverableInput) { return PREFIX + JSON.stringify(validateDeliverable(input)); }
export function readDeliverable(content?: string): DeliverableInput | undefined {
  if (!content?.startsWith(PREFIX)) return;
  try { return validateDeliverable(JSON.parse(content.slice(PREFIX.length))); } catch { return; }
}
/** "2027-01-16" -> "January 16, 2027" (UTC so the day never shifts by timezone). */
function formatDate(iso: string) {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
}
/** "19:00" -> "7:00 PM" */
function formatTime(hhmm: string) {
  const [h = 0, min = 0] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * Turns a form request into plain, human-readable lines for the AI. Only details the
 * manager actually supplied are listed; raw keys, ISO dates and unchecked boxes are never
 * passed through, so the AI has nothing to misread or fill in.
 */
export function describeDeliverable(input: DeliverableInput) {
  const format = formatById(input.formatId);
  const f = input.fields;
  const text = (key: string) => (typeof f[key] === 'string' && f[key] ? String(f[key]) : '');
  const lines = [`Format: ${format.name}`, `Size: ${format.size}`, `Design Style: ${text('designStyle') || DESIGN_STYLES[0]}`, `Headline: ${input.headline}`];
  const add =(label: string, value: string) => { if (value) lines.push(`${label}: ${value}`); };

  add('Supporting Text', text('supportingText'));
  add('Purpose', text('marketingOption'));
  add('Product Name', text('productName'));
  add('SKU', text('sku'));
  add('Price', text('price'));
  add('Sponsor', text('sponsor'));

  const duration = text('dateDuration');
  if (duration === 'Single Date' && text('startDate')) add('Date', formatDate(text('startDate')));
  else if (duration === 'Date Range' && text('startDate') && text('endDate'))
    add('Dates', `${formatDate(text('startDate'))} – ${formatDate(text('endDate'))}`);
  else if (duration === 'While Supplies Last' || duration === 'Ongoing') add('Duration', duration);

  if (text('time') === 'All Day') add('Hours', 'All Day');
  else if (text('time') === 'Set Start and End Time' && text('startTime') && text('endTime'))
    add('Hours', `${formatTime(text('startTime'))} – ${formatTime(text('endTime'))}`);

  if (text('location') === 'All Stores') add('Location', 'All Stores');
  else if (text('location') === 'Specific Store') {
    add('Store', text('storeName'));
    add('Store Address', text('storeAddress'));
    add('Store Phone', text('storePhone'));
  }

  add('Season/Occasion', text('season'));
  const setting = text('setting') === 'Other (type your own)' ? text('customSetting') : text('setting');
  add('Setting (background scene, not text)', setting);
  if (f['onlineOrdering'] === true) add('Online Ordering', 'Available – say "Order Online" without a website address');
  if (f['website'] === true) add('Website', 'mccoys.com – show exactly "mccoys.com"');
  if (text('photoPath')) add('Manager Photo', 'Provided – feature the manager’s attached photo as the main image of the design');

  lines.push('', 'Only the details listed above may appear on the design. Leave off anything not listed (no invented dates, hours, websites, online ordering, SKUs, sponsors, addresses or phone numbers).');
  return lines.join('\n');
}
/** First message of a Social Media post the manager uploaded themselves (no AI design). */
export const SOCIAL_UPLOAD_MESSAGE = 'Social Media post uploaded and sent to Marketing for review.';
