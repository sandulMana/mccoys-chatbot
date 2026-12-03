import { describe, expect, it } from 'vitest';
import { decode, encode } from 'fast-png';
import { FORMATS, OPTIONS, PURPOSES, currentSeason, serializeDeliverable, readDeliverable, validateDeliverable, describeDeliverable } from '@/lib/deliverables';
import { fitDeliverableImage } from '@/lib/deliverable-image.server';
import { addDisclaimerFooter } from '@/lib/disclaimer-footer.server';

const fieldLists = [
  ['store-flyers', ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','season','setting','onlineOrdering']],
  ['bag-stuffer', ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','season','onlineOrdering']],
  ['banner', ['supportingText','marketingOption','dateDuration','sku','productName','season','setting']],
  ['counter-card', ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName']],
  ['social-media', ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','season','onlineOrdering']],
  ['sandwich-board', ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','onlineOrdering']],
] as const;
describe('Deliverable template rules', () => {
  it.each(fieldLists)('%s has exactly the optional fields in the guide', (id, fields) => {
    expect(FORMATS.find(f => f.id === id)?.fields).toEqual(fields);
  });
  it.each(FORMATS)('$name requires only Headline', f => {
    expect(validateDeliverable({ formatId: f.id, headline: 'Community Event', fields: {} }).fields).toEqual({});
    expect(() => validateDeliverable({ formatId: f.id, headline: ' ', fields: {} })).toThrow();
  });
  it('keeps all six fixed output dimensions', () => {
    expect(FORMATS.map(f => [f.width, f.height])).toEqual([[2625,3375],[1275,1650],[2550,1350],[1500,2100],[1500,1500],[2550,3300]]);
  });
  it('has exactly the four seasons and defaults to the current season', () => {
    expect(OPTIONS.season).toEqual(['Spring','Summer','Fall','Winter']);
    expect([2,5,8,11].map(m => currentSeason(new Date(2026,m,15)))).toEqual(['Spring','Summer','Fall','Winter']);
    expect(currentSeason(new Date(2026,10,15))).toBe('Fall');
  });
  it('offers the same purposes on every format and keeps old designs readable', () => {
    expect(PURPOSES).toContain('Event Promotion');
    expect(PURPOSES).toContain('Bucket Fill');
    for (const format of FORMATS) expect(validateDeliverable({ formatId: format.id, headline: 'Sale', fields: { marketingOption: 'Bundle Sale' } }).fields['marketingOption']).toBe('Bundle Sale');
    expect(validateDeliverable({ formatId: 'store-flyers', headline: 'Old', fields: { marketingOption: 'Build-A-Bucket' } }).fields['marketingOption']).toBe('Build-A-Bucket');
    expect(() => validateDeliverable({ formatId: 'banner', headline: 'Sale', fields: { marketingOption: 'Something else' } })).toThrow();
  });
  it('provides the guide’s date and time options', () => {
    expect(OPTIONS.dateDuration).toEqual(['Single Date','Date Range','While Supplies Last','Ongoing']);
    expect(OPTIONS.time).toEqual(['All Day','Set Start and End Time']);
  });
  it('provides all ten settings including custom input', () => {
    expect(OPTIONS.setting).toEqual(['In-Store','Drive-Thru Lumberyard','Job Site','Wooden Backyard Deck at Dusk','Backyard / Outdoor Living','Garage Workshop with Pegboard Walls','Kitchen / Home Interior','Farm & Ranch','Plain Background','Other (type your own)']);
  });
  it('uses All Day for an event with blank time', () => {
    expect(validateDeliverable({ formatId: 'store-flyers', headline: 'Event', fields: { dateDuration: 'Single Date', startDate: '2026-11-20' } }).fields['time']).toBe('All Day');
  });
  it('does not invent hours for a general message', () => {
    expect(validateDeliverable({ formatId: 'social-media', headline: 'Go Build Something', fields: {} }).fields['time']).toBeUndefined();
  });
  it('rejects reversed dates', () => {
    expect(() => validateDeliverable({ formatId: 'bag-stuffer', headline: 'Sale', fields: { dateDuration: 'Date Range', startDate: '2026-11-21', endDate: '2026-11-20' } })).toThrow();
  });
  it('omits hidden date and store values', () => {
    expect(validateDeliverable({ formatId: 'store-flyers', headline: 'Sale', fields: { dateDuration: 'Ongoing', startDate: '2026-11-20', location: 'All Stores', storeAddress: 'Old address' } }).fields).toEqual({ dateDuration: 'Ongoing', time: 'All Day', location: 'All Stores' });
  });
  it('retains submitted fields and format through stored messages', () => {
    const input = { formatId: 'social-media', headline: 'Weekend Sale', fields: { price: '$20', season: 'Fall', onlineOrdering: true } };
    expect(readDeliverable(serializeDeliverable(input))).toEqual(input);
    expect(readDeliverable('legacy flyer request')).toBeUndefined();
  });
  it('passes the chosen design style to the AI, defaulting to Classic', () => {
    expect(describeDeliverable(validateDeliverable({ formatId: 'store-flyers', headline: 'Sale', fields: {} }))).toContain("Design Style: Classic McCoy's");
    expect(describeDeliverable(validateDeliverable({ formatId: 'banner', headline: 'Sale', fields: { designStyle: 'Bold Retail' } }))).toContain('Design Style: Bold Retail');
    expect(() => validateDeliverable({ formatId: 'store-flyers', headline: 'Sale', fields: { designStyle: 'Neon' } })).toThrow();
  });
  it('adds mccoys.com only when the box is checked, on any format', () => {
    for (const format of FORMATS) {
      expect(describeDeliverable(validateDeliverable({ formatId: format.id, headline: 'Sale', fields: { website: true } }))).toContain('Website: mccoys.com');
      expect(describeDeliverable(validateDeliverable({ formatId: format.id, headline: 'Sale', fields: { website: false } }))).not.toContain('Website:');
    }
  });
  it('describes requests to the AI in plain language with only supplied details', () => {
    const text = describeDeliverable(validateDeliverable({ formatId: 'store-flyers', headline: 'Holiday Tool Deals', fields: {
      dateDuration: 'Date Range', startDate: '2026-12-12', endDate: '2026-12-24', time: 'Set Start and End Time', startTime: '07:00', endTime: '19:00', onlineOrdering: true,
    } }));
    expect(text).toContain('Dates: December 12, 2026 – December 24, 2026');
    expect(text).toContain('Hours: 7:00 AM – 7:00 PM');
    expect(text).toContain('Online Ordering: Available');
    expect(text).not.toMatch(/startDate|2026-12-12|true/);
    const minimal = describeDeliverable(validateDeliverable({ formatId: 'store-flyers', headline: 'Sale', fields: { dateDuration: 'Single Date', onlineOrdering: false } }));
    expect(minimal).not.toMatch(/Date:|Online Ordering:/);
  });
  it('accepts an optional manager photo on any format and tells the AI to feature it', () => {
    const photoPath = '11111111-1111-1111-1111-111111111111/photos/22222222-2222-2222-2222-222222222222.jpg';
    for (const format of FORMATS) {
      const input = validateDeliverable({ formatId: format.id, headline: 'Sale', fields: { photoPath } });
      expect(input.fields['photoPath']).toBe(photoPath);
      expect(describeDeliverable(input)).toContain('Manager Photo: Provided');
    }
    expect(() => validateDeliverable({ formatId: 'store-flyers', headline: 'Sale', fields: { photoPath: 'someone-else/secret.png' } })).toThrow();
    expect(describeDeliverable(validateDeliverable({ formatId: 'store-flyers', headline: 'Sale', fields: {} }))).not.toContain('Manager Photo');
  });
  it('resizes PNGs to template dimensions without changing solid colours', () => {
    const bytes = encode({ width: 2, height: 2, channels: 3, depth: 8, data: new Uint8Array([0,88,61,0,88,61,0,88,61,0,88,61]) });
    const png = decode(fitDeliverableImage(bytes, 1500, 1500));
    expect([png.width,png.height]).toEqual([1500,1500]);
    expect(Array.from(png.data.slice(0,3))).toEqual([0,88,61]);
  });
  it.each(FORMATS)('$name gets the disclaimer footer at the exact print size', f => {
    const bytes = encode({ width: 4, height: 4, channels: 3, depth: 8, data: new Uint8Array(48).map((_, i) => [0,88,61][i % 3]!) });
    const png = decode(addDisclaimerFooter(bytes, f.width, f.height));
    expect([png.width, png.height]).toEqual([f.width, f.height]);
    // Footer takes the green of the design's bottom edge and carries white text in its middle row.
    const band = Math.max(24, Math.round(Math.min(f.width, f.height) * 0.035));
    const row = f.height - Math.ceil(band / 2);
    const pixels = Array.from({ length: f.width }, (_, x) => Array.from(png.data.slice((row * f.width + x) * 3, (row * f.width + x) * 3 + 3)));
    expect(pixels[0]).toEqual([0,88,61]);
    expect(pixels.some(p => p[0]! > 200 && p[1]! > 200 && p[2]! > 200)).toBe(true);
  });
});