// Filtri puri sull'elenco NAVI E VEICOLI (shiplist-data.js): cerca, tipo, rivenditore, cosa posso permettermi.
import { SHIPLIST, DEALERS } from './shiplist-data.js';

export const shipRows = () => SHIPLIST.map(([name, price, ground, role, dealer]) => ({ name, price, ground: !!ground, role, dealer, d: DEALERS[dealer] }));

/**
 * @param {{q?:string, kind?:''|'nave'|'terra', dealer?:string, balance?:number|null, mode?:'tutto'|'posso'|'quasi'}} o
 * mode 'posso' = prezzo <= saldo; 'quasi' = ti manca al massimo il 25% del saldo (o 1 milione se il saldo e' basso).
 */
export function filterShips(rows, { q = '', kind = '', dealer = '', balance = null, mode = 'tutto' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const gap = balance == null ? 0 : Math.max(1_000_000, balance * 0.25);
  return rows.filter((r) => {
    if (kind === 'nave' && r.ground) return false;
    if (kind === 'terra' && !r.ground) return false;
    if (dealer && r.dealer !== dealer) return false;
    if (balance != null && mode === 'posso' && r.price > balance) return false;
    if (balance != null && mode === 'quasi' && (r.price <= balance || r.price - balance > gap)) return false;
    const hay = `${r.name} ${r.role} ${r.d?.name ?? ''} ${r.d?.city ?? ''} ${r.d?.system ?? ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }).map((r) => ({ ...r, left: balance == null ? null : balance - r.price }));
}

export const dealerText = (d) => `${d.name}${d.where ? `, ${d.where}` : ''} — ${d.city}${d.city !== d.body && d.body !== d.system ? `, ${d.body}` : ''}, ${d.system}`;
