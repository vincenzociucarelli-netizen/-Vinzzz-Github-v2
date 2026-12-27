/**
 * 🆕 27/12/2026 — PDF stampabile delle gare concomitanti (coach + palestra),
 * da inviare ai coach. Stesso pattern di matchCalendarReport.ts.
 */
import { printHtmlDocument } from './matchCalendarReport';

export interface ConflictMatch {
  id: string;
  team_name: string;
  time: string;
  fascia: string;
  opponent: string;
  venue: string;
  home_away: string;
  match_number?: string;
}
export interface CoachConflict { coach_name: string; date: string; matches: ConflictMatch[] }
export interface VenueConflict { venue: string; date: string; matches: ConflictMatch[] }

const esc = (v: string | undefined | null): string =>
  v == null ? '' : String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const formatConflictDate = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('it-IT', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

const rows = (ms: ConflictMatch[]) => ms.map(m => `
  <tr><td>${esc(m.time)} (${esc(m.fascia)})</td><td><b>${esc(m.team_name)}</b></td>
  <td>${m.home_away === 'away' ? 'Trasferta' : 'Casa'}</td><td>${esc(m.opponent)}</td>
  <td>${esc(m.venue)}</td><td>${esc(m.match_number)}</td></tr>`).join('');

const block = (title: string, sub: string, ms: ConflictMatch[]) => `
  <div class="card"><div class="t">${esc(title)}</div><div class="s">${esc(sub)}</div>
  <table><thead><tr><th>Ora</th><th>Squadra</th><th>C/T</th><th>Avversario</th><th>Palestra</th><th>Gara n.</th></tr></thead>
  <tbody>${rows(ms)}</tbody></table></div>`;

export const downloadConflictsPDF = (societyName: string, coach: CoachConflict[], venue: VenueConflict[]) => {
  const now = new Date();
  const today = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  const coachHtml = coach.length
    ? coach.map(c => block(`⚠ ${c.coach_name}`, formatConflictDate(c.date), c.matches)).join('')
    : '<p class="none">Nessuna gara concomitante per i coach.</p>';
  const venueHtml = venue.length
    ? venue.map(v => block(`🏟 ${v.venue}`, formatConflictDate(v.date), v.matches)).join('')
    : '<p class="none">Nessun conflitto di palestra.</p>';
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Gare concomitanti — ${esc(societyName)}</title>
<style>
  @page { margin: 10mm; size: A4 portrait; }
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color:#111; padding:4mm; font-size:11px; }
  h1 { font-size:18px; color:#B71C1C; } .sub { color:#555; margin:2px 0 12px; }
  h2 { font-size:14px; color:#1E3A8A; margin:14px 0 6px; border-bottom:1px solid #E5E7EB; padding-bottom:3px; }
  .card { border:1px solid #FFCDD2; border-left:4px solid #D32F2F; border-radius:6px; padding:6px 8px; margin-bottom:8px; page-break-inside: avoid; }
  .t { font-weight:bold; font-size:12px; } .s { color:#555; margin-bottom:4px; text-transform:capitalize; }
  table { width:100%; border-collapse:collapse; } th, td { border:1px solid #D1D5DB; padding:3px 5px; font-size:10px; text-align:left; }
  th { background:#1E3A8A; color:#fff; } .none { color:#2E7D32; } .foot { margin-top:16px; font-size:9px; color:#888; text-align:center; }
</style></head><body>
  <h1>Gare concomitanti</h1>
  <div class="sub">${esc(societyName)} — generato il ${today}</div>
  <h2>Coach con più gare nello stesso giorno (${coach.length})</h2>${coachHtml}
  <h2>Stessa palestra in casa a meno di 2 ore (${venue.length})</h2>${venueHtml}
  <div class="foot">Documento generato automaticamente da RegistraTEAM.</div>
</body></html>`;
  return printHtmlDocument(html, 'gare_concomitanti', 'Gare concomitanti');
};
