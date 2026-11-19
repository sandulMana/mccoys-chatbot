import { describe, expect, it } from 'vitest';
import { decode, encode } from 'fast-png';
import { FORMATS, OPTIONS, MARKETING_OPTIONS, currentSeason, serializeDeliverable, readDeliverable, validateDeliverable } from '@/lib/deliverables';
import { fitDeliverableImage } from '@/lib/deliverable-image.server';

const fieldLists = [
  ['store-flyers', ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','season','setting','onlineOrdering']],
  ['bag-stuffer', ['supportingText','marketingOption','dateDuration','time','location','sponsor','sku','productName','price','season','onlineOrdering']],
  ['banner', ['supportingText','marketingOption','dateDuration','sku','productName','season','setting']],
  ['counter-card', ['supportingText','dateDuration','time','location','sponsor','sku','productName']],
  ['social-media', ['supportingText','dateDuration','time','location','sponsor','sku','productName','price','season','onlineOrdering']],
  ['sandwich-board', ['supportingText','dateDuration','time','location','sponsor','sku','productName','price','onlineOrdering']],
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
  it('restricts marketing options to applicable formats', () => {
    expect(MARKETING_OPTIONS).toHaveLength(14);
    expect(MARKETING_OPTIONS.filter(o => o.formats.includes('banner')).map(o => o.name)).toEqual(['Deer Corn/Mulch','Military Discount']);
    expect(MARKETING_OPTIONS.filter(o => o.formats.includes('bag-stuffer')).map(o => o.name)).toEqual(['Free Delivery']);
    expect(() => validateDeliverable({ formatId: 'banner', headline: 'Review Us', fields: { marketingOption: 'Google Reviews' } })).toThrow();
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
  it('resizes PNGs to template dimensions without changing solid colours', () => {
    const bytes = encode({ width: 2, height: 2, channels: 3, depth: 8, data: new Uint8Array([0,88,61,0,88,61,0,88,61,0,88,61]) });
    const png = decode(fitDeliverableImage(bytes, 1500, 1500));
    expect([png.width,png.height]).toEqual([1500,1500]);
    expect(Array.from(png.data.slice(0,3))).toEqual([0,88,61]);
  });
});