/* gas.js: de metingen van de gasteller in de kelder.
   De teller geeft één regel door: de eerste dag, en dan de liters per dag. Bijvoorbeeld 2026-12-30.1230.980
   Leeg tussen twee punten = die dag is niet gemeten. */
const KWH_PER_M3 = 11;                     // ongeveer. Het juiste cijfer staat op je afrekening van Fluvius of Trevion

const dagsleutel = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function leesGas(tekst) {
  if (!/^\d{4}-\d\d-\d\d(\.\d{0,6}){1,800}$/.test(tekst)) return null;
  const [eerste, ...liters] = tekst.split('.'), [j, m, d] = eerste.split('-').map(Number), uit = {};
  if (dagsleutel(new Date(j, m - 1, d)) !== eerste) return null;
  liters.forEach((l, i) => { if (l !== '') uit[dagsleutel(new Date(j, m - 1, d + i))] = +l; });
  return Object.keys(uit).length ? uit : null;
}

function keurGas(x) {
  const uit = {};
  if (x && typeof x === 'object') for (const k in x) if (/^\d{4}-\d\d-\d\d$/.test(k) && x[k] >= 0 && x[k] < 1e6) uit[k] = +x[k];
  return uit;
}

function neemGas(g) {
  gasNieuw = { ...gasNieuw, ...g }; gas = { ...gas, ...g }; gasGestuurd = 0;
  bewaar('gas', gas); bewaar('gasnieuw', gasNieuw);
  const n = Object.keys(g).length;
  meld(`${n} ${n === 1 ? 'dag' : 'dagen'} uit de kelder ingelezen`);
  toon('verbruik'); tekenInstellingen();
}

/* Een ander toestel (of wijzelf) deelde metingen. Wat hier nog klaarstaat, is nieuwer. */
function kreegGas(x) {
  const g = keurGas(x);
  if (gasNieuw && Object.keys(gasNieuw).every(k => g[k] === gasNieuw[k])) { gasNieuw = null; bewaar('gasnieuw', null); }
  gas = { ...g, ...gasNieuw }; bewaar('gas', gas);
  if (!tikt()) { tekenVerbruik(); tekenInstellingen(); }
}

/* Loopt elke seconde. In de kelder heb je vaak geen internet, dus dit lukt soms pas boven. */
function deelGas() {
  if (!gasNieuw || Date.now() - gasGestuurd < 10000) return;
  if (toestel.deelGas?.(gas)) gasGestuurd = Date.now();
}

function wisGas() {
  if (toestel.soort === 'mqtt' && !toestel.deelGas({})) return meld('Geen verbinding. Er is niets gewist.');
  gas = {}; gasNieuw = null; bewaar('gas', gas); bewaar('gasnieuw', null);
  meld('Metingen gewist');
}

function tekenGasmeting() {
  const dagen = Object.keys(gas).sort(), el = $('gasmeting');
  if (!dagen.length) { el.innerHTML = ''; return; }
  const [j, m, d] = dagen[dagen.length - 1].split('-').map(Number);
  const rij = Array.from({ length: 14 }, (_, i) => { const x = new Date(j, m - 1, d - 13 + i); return [x, gas[dagsleutel(x)]]; });
  const vol = rij.slice(0, 13).filter(r => r[1] !== undefined);        // de laatste dag is nog bezig
  const m3 = l => `${getal(l / 1000, 2)} m³`, gem = vol.length ? vol.reduce((t, r) => t + r[1], 0) / vol.length : 0;
  const top = Math.max(1, ...rij.map(r => r[1] || 0)), B = el.clientWidth || 340, w = B / 14, H = 150;
  const laatste = rij[13], kwh = gem / 1000 * KWH_PER_M3;
  el.innerHTML = `<h2>Gemeten in de kelder</h2>
    <p class="getal">${vol.length ? `${m3(gem)} per dag` : m3(laatste[1])}</p>
    <p class="klein">${vol.length ? `Gemiddeld over ${vol.length} volle ${vol.length === 1 ? 'dag' : 'dagen'}. Dat is ongeveer ${getal(kwh)} kWh of € ${getal(kwh * wens.gasprijs, 2)} per dag.` : 'Na een volle dag zie je hier je gemiddelde.'}</p>
    <svg class="dagstaven" role="img" aria-label="Gemeten gas per dag, laatste veertien dagen">${rij.map(([x, l], i) => {
      const h = (l || 0) / top * (H - 40);
      return `<rect x="${i * w + w / 2 - 5}" y="${H - 24 - h}" width="10" height="${h}" rx="2" fill="var(--comfort${i === 13 ? '-b' : ''})"/><text x="${i * w + w / 2}" y="${H - 6}" text-anchor="middle">${x.getDate()}</text>`;
    }).join('')}</svg>
    <p class="klein">Laatste meting: ${laatste[0].toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long' })}, ${m3(laatste[1])} tot je ze ophaalde.</p>`;
}
