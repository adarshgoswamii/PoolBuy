import type { Pool } from './supabase/types';

export function quote(quantity: number, price: number) {
  const subtotal = Math.round(quantity * price);
  const platformFee = Math.round(subtotal * 0.02);
  const gst = Math.round(subtotal * 0.18);
  const totalAmount = subtotal + platformFee + gst;
  return {subtotal, platformFee, gst, totalAmount};
}

export function compareOffers(pools: Pool[], quantity: number, budget: number) {
  if (![quantity,budget].every(n => Number.isSafeInteger(n) && n > 0)) return [];
  return pools.filter(p => p.product?.is_active && p.product.is_approved).map(pool => {
    const product = pool.product!;
    const amounts = quote(quantity,pool.current_tier_price);
    const cap = Math.min(pool.moq - pool.reserved_qty, pool.max_per_buyer ?? Infinity, product.stock_quantity);
    const reasons: string[] = [];
    if (pool.status !== 'active' || !(Date.parse(pool.expires_at) > Date.now())) reasons.push('Pool closed');
    else if (quantity < pool.min_per_buyer) reasons.push('Minimum ' + pool.min_per_buyer + ' units');
    else if (quantity > cap) reasons.push('Only ' + Math.max(0,cap) + ' units available to this buyer');
    if (!Number.isSafeInteger(amounts.totalAmount) || amounts.totalAmount <= 0) reasons.push('Check price');
    else if (amounts.totalAmount > budget) reasons.push('Over budget by ₹' + (amounts.totalAmount-budget).toLocaleString('en-IN'));
    const details = Object.values(product.attributes).filter(v => typeof v === 'string').join(' · ');
    const passage = [product.title,details,product.description].join('. ').slice(0,500);
    return {pool,product,amounts,reasons,details,passage};
  }).sort((a,b) => Number(!!a.reasons.length)-Number(!!b.reasons.length) || a.amounts.totalAmount-b.amounts.totalAmount);
}

// Accept only a complete permutation of eligible IDs. The model never supplies commercial terms.
export function validRanking(ids: string[], result: unknown): result is string[] {
  return Array.isArray(result) && ids.length === result.length && new Set(result).size === ids.length
    && result.every(id => ids.includes(id));
}

// Independent of the model score. Display only literal catalog terms, never invented attributes.
export function evidence(brief: string, passage: string) {
  const words = (s:string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const stop = new Set('the for and with from bulk need want looking like would units pieces some please any about order under over only'.split(' '));
  const available = new Set(words(passage));
  const terms = Array.from(new Set(words(brief).filter(w=>w.length>2 && !stop.has(w))));
  return {
    shared:terms.filter(t=>available.has(t)),
    absent:terms.filter(t=>!available.has(t)),
    negative:/\b(no|without|except|avoid|exclude|not|excluding)\b/i.test(brief)
  };
}
