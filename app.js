/* app.js: tekent de schermen en reageert op je vingers.
   De regels staan in logica.js, de verbinding met het toestel in toestel.js. */

const $ = id => document.getElementById(id);
const veilig = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);   // tekst nooit als code laten lezen
const graad = (t, n = 1) => t.toFixed(n).replace('.', ',') + '°';
const getal = (x, n = 0) => x.toLocaleString('nl-BE', { minimumFractionDigits: n, maximumFractionDigits: n });
const hoofdletter = s => s[0].toUpperCase() + s.slice(1);
const klok = ms => new Date(ms).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
const metDag = (ms, nu) => (dagVan(ms) === dagVan(nu) && ms - nu < 24 * UUR ? '' : DAGEN[dagVan(ms)]);
const om = (ms, nu) => `${metDag(ms, nu)} om ${klok(ms)}`.trim();     // "om 08:00" of "zondag om 08:00"
const tot = (ms, nu) => `tot ${metDag(ms, nu)} ${klok(ms)}`.replace('  ', ' ');
const minNaarTijd = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dagVan = ms => (new Date(ms).getDay() + 6) % 7;

/* Zet nieuwe HTML in een vak, maar raak alleen aan wat echt veranderd is.
   Zou je innerHTML gebruiken, dan wordt elke knop telkens weggegooid en opnieuw gemaakt:
   animaties haperen en het toetsenbord klapt dicht. */
function werkBij(vak, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  gelijk(vak, t.content);
}
function gelijk(oud, nieuw) {
  const a = [...oud.childNodes], b = [...nieuw.childNodes];
  b.forEach((n, i) => {
    const o = a[i];
    if (!o) return oud.append(n);
    if (o.nodeName !== n.nodeName || o.id !== n.id) return o.replaceWith(n);
    if (n.nodeType !== 1) { if (o.data !== n.data) o.data = n.data; return; }
    for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
    for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
    gelijk(o, n);
    if (o.nodeName === 'INPUT') { if (o.type === 'checkbox') o.checked = n.checked; else if (n.hasAttribute('value') && !(o.type === 'text' && o === document.activeElement)) o.value = n.value; }
    if (o.nodeName === 'SELECT') o.value = n.value;
  });
  a.slice(b.length).forEach(x => x.remove());
}

/* ---------- Wat er onthouden wordt op je telefoon ---------- */
const bewaar = (k, v) => { try { localStorage.setItem('stook-' + k, JSON.stringify(v)); } catch {} };
const haal = k => { try { return JSON.parse(localStorage.getItem('stook-' + k)); } catch { return null; } };

let wens = keurWens(haal('wens'));
let verbinding = haal('verbinding');            // { adres, naam, wachtwoord } of null = demo
let gasprijs = haal('gasprijs') || 0.10;        // euro per kWh
let verbruik = haal('verbruik');                // [["2026-11", kWh, euro], ...]
let eenheid = 'kwh', gekozenMaand = null, gekozenDag = dagVan(Date.now()), scherm = 'nu';
let toestel;
const plekken = {};                              // hoe ver je per scherm gescrold was

/* In de voorvertoning op claude.ai mag een pagina niet met een broker praten. */
const inVoorbeeld = !!window.claude || /claude/.test(location.hostname);

function startToestel() {
  toestel?.stop();
  if (verbinding && !inVoorbeeld) {
    toestel = new MqttToestel(wens, tekenNu, verbinding, nieuw => { wens = nieuw; bewaar('wens', wens); if (!$('blad').open) tekenAlles(); });
  } else toestel = new DemoToestel(wens, tekenNu);
}

/* Elke wijziging loopt hierlangs: kopie maken, aanpassen, versturen, bewaren. */
function pasAan(verander, tekst) {
  const nieuw = structuredClone(wens);
  verander(nieuw);
  nieuw.rev = Date.now();
  if (!toestel.stuur(nieuw)) { meld('Geen verbinding. Er is niets aangepast.'); tekenAlles(); return false; }
  wens = nieuw; bewaar('wens', wens);
  if (tekst) meld(tekst);
  tekenAlles();
  return true;
}

let meldTijd;
function meld(tekst) {
  $('melding').textContent = tekst; $('melding').classList.add('aan');
  clearTimeout(meldTijd); meldTijd = setTimeout(() => $('melding').classList.remove('aan'), 2600);
}

/* ---------- Icoontjes ---------- */
const ICOON = {
  meer: '<path d="M9 5l7 7-7 7"/>',
  sluit: '<path d="M6 6l12 12M18 6L6 18"/>',
  min: '<path d="M6 12h12"/>',
  plus: '<path d="M6 12h12M12 6v12"/>',
  vink: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  hand: '<path d="M12 4v10M8 8l4-4 4 4M6 19h12"/>',
  raam: '<rect x="5" y="4" width="14" height="16" rx="1.5"/><path d="M12 4v16M5 12h14"/>',
  comfort: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
  zuinig: '<path d="M5 19c0-9 5-13 14-13 0 9-4 13-10 13-2 0-3-1-3-3 0-3 3-5 7-6"/>',
  onderweg: '<path d="M4 11.5L12 5l8 6.5M6.5 10v9h11v-9"/><path d="M10 19v-5h4v5"/>',
  weg: '<path d="M4 12h12M11 7l5 5-5 5M20 4v16"/>',
  slaap: '<path d="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z"/>',
  vakantie: '<rect x="4" y="8" width="16" height="12" rx="2.5"/><path d="M9 8V5h6v3M9 8v12M15 8v12"/>',
  nu: '<path d="M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0z"/>',
  programma: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  verbruik: '<path d="M5 20v-6M12 20V5M19 20v-9"/>',
  instellingen: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="3"/><circle cx="8" cy="16" r="3"/>'
};
const icoon = (n, klasse = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${klasse && ` class="${klasse}"`}>${ICOON[n]}</svg>`;
/* Min en plus in één vorm. "d" is het data-stukje dat de klik herkent. */
const duo = (d, naam) => `<div class="duo"><button ${d(-1)} aria-label="${naam} lager">${icoon('min')}</button><button ${d(1)} aria-label="${naam} hoger">${icoon('plus')}</button></div>`;

/* ================= Scherm 1: Nu ================= */
const LAAG = 11;                                  // onderkant van de schaal in graden
const hoogst = () => wens.opties.max + 0.5;       // bovenkant: net boven je maximum
const hoogte = t => Math.max(0, Math.min(1, (t - LAAG) / (hoogst() - LAAG)));   // 0 = onderaan, 1 = bovenaan
let sleep = null;                                // temperatuur terwijl je sleept

/* Een streepje per halve graad, een langer per hele graad, een cijfer om de twee graden. */
function tekenSchaal() {
  let html = '';
  for (let t = LAAG + 1; t <= wens.opties.max; t += STAP) {
    const y = `style="bottom:${(hoogte(t) * 100).toFixed(2)}%"`;
    html += `<i ${t % 1 ? '' : 'class="heel"'} ${y}></i>` + (t % 2 ? '' : `<span ${y}>${t}</span>`);
  }
  werkBij($('schaal'), html);
}

const meting = () => ({ t: toestel.status.t ?? 18, opwarm: toestel.status.opwarm, afkoel: toestel.status.afkoel, raamTot: toestel.status.raamTot, reden: toestel.status.reden, sensor: toestel.status.sensor });

/* Waarom geldt deze temperatuur? Eén kaart, altijd even hoog:
   [icoon, kleur, titel, uitleg, wat een tik doet, knop rechts: [actie, tekst]] */
function kaartInhoud(r, nu) {
  const p = r.programma, v = p.volgend, doel = graad(r.doel);
  const aankomst = r.aankomst && nu < r.aankomst.om;
  if (r.reden === 'raam') return ['raam', 'weg', 'Raam open?', `Verwarming wacht ${tot(r.tot, nu)}`, '', ['raamdicht', 'Is dicht']];
  if (r.reden === 'slaap') return ['slaap', 'slaap', 'Slaapstand', r.tot ? hoofdletter(tot(r.tot, nu)) : 'Tot je het wijzigt', '', ['programma', 'Stop']];
  if (r.reden === 'hand') return ['hand', 'comfort', 'Zelf ingesteld', r.tot ? hoofdletter(tot(r.tot, nu)) : 'Tot je het wijzigt', 'hoelang', ['programma', 'Stop']];
  if (r.reden === 'onderweg') {
    const dan = Math.min(r.doel, meting().t + meting().opwarm * Math.max(0, r.aankomst.om - nu) / UUR);
    return ['onderweg', 'comfort', 'Warm voor je thuiskomst', aankomst ? `Thuis ${om(r.aankomst.om, nu)}, dan ongeveer ${graad(rondStap(dan))}` : 'Straks neemt je programma het over', '', aankomst ? ['onderweg', 'Stop'] : null];
  }
  if (aankomst && r.reden === 'programma') return ['onderweg', 'comfort', `Thuis ${om(r.aankomst.om, nu)}`,
    r.doel >= wens.temps.comfort ? 'Het is nu al warm' : `Opwarmen begint rond ${klok(Math.floor(r.aankomst.start / (5 * MINUUT)) * 5 * MINUUT)}`, '', ['onderweg', 'Stop']];
  if (r.reden === 'vakantie') return ['vakantie', 'weg', 'Vakantie', `Tot ${new Date(r.tot).toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long' })}`, '', ['vakantiestop', 'Stop']];
  if (r.reden === 'weg') return ['weg', 'weg', r.lang ? 'Al meer dan een dag weg' : 'Niemand thuis', `Blijft op ${doel}`, '', ['thuis', 'Ik ben er']];
  if (!r.wie.aantal && r.wie.zaktOm > nu) return ['weg', 'weg', 'Iedereen is weg', `Blijft dat zo, dan ${graad(wens.temps.weg)} ${om(r.wie.zaktOm, nu)}`, '', null];
  if (r.reden === 'voorverwarmen') return ['comfort', 'comfort', 'Begint al met opwarmen', `${NIVEAUS[v.niveau]} start ${om(r.tot, nu)}`, 'naarprogramma', null];
  if (r.reden === 'uitloop') return [v.niveau, v.niveau, 'Stopt al met stoken', `${NIVEAUS[v.niveau]} begint ${om(r.tot, nu)}`, 'naarprogramma', null];
  return [p.niveau, p.niveau, NIVEAUS[p.niveau], v ? `${hoofdletter(tot(v.start, nu))}, daarna ${graad(Math.min(wens.opties.max, wens.temps[v.niveau]))}` : 'Volgens je programma', 'naarprogramma', null];
}
function tekenKaart(r, nu) {
  const [ico, kleur, titel, uitleg, tik, knop] = kaartInhoud(r, nu);
  werkBij($('kaart'), `<button type="button" style="--k:var(--${kleur})" ${tik ? `data-doe="${tik}"` : 'disabled'}>${icoon(ico)}<span><b>${titel}</b><small>${uitleg}</small></span></button>`
    + (knop ? `<button type="button" class="stop" data-doe="${knop[0]}">${knop[1]}</button>` : icoon('meer', 'meer')));
}

/* Hoelang nog? Uit de opwarmsnelheid van je kamer, afgerond op 5 minuten. Dat blijft een schatting.
   De app weet niet of de ketel brandt, dus ze zegt alleen wat ze kan meten: het verschil. */
function statusTekst(t, doel, nu) {
  if (t > doel + 0.4) return [`Zakt naar ${graad(doel)}`, ''];
  if (t >= doel - 0.2) return ['Op temperatuur', ''];
  const min = (doel - t) / Math.max(0.3, toestel.status.opwarm) * 60;
  return [`Nog ${graad(doel - t)} te gaan`, min > 120 ? 'Ruim 2 uur (schatting)' : `Rond ${klok(Math.ceil((nu + min * MINUUT) / (5 * MINUUT)) * 5 * MINUUT)} (schatting)`];
}

function tekenNu() {
  const s = toestel.status, nu = toestel.nu(), r = bepaalDoel(wens, nu, meting()), doel = sleep ?? r.doel;
  const demo = toestel.soort === 'demo';
  document.body.classList.toggle('demo', demo);
  // Rechtsboven staat alleen iets als je het moet weten: demo, of geen verbinding.
  const staat = demo ? (toestel.snelheid > 1 ? `Demo ${klok(nu)}` : 'Demo') : !toestel.verbonden ? 'Verbinden…' : toestel.online ? '' : 'ESP32 offline';
  $('bron').textContent = staat; $('bron').hidden = !staat; $('bron').classList.toggle('letop', !demo);
  if (scherm !== 'nu') return;

  $('veld').classList.toggle('leeg', s.t === null);           // nog geen meting: dan ook geen vloeistof
  $('kamer').textContent = s.t === null ? '–' : graad(s.t);
  let bij = ['Wachten op een meting', ''];
  if (s.t !== null) {
    bij = statusTekst(s.t, doel, nu);
    if (!demo && nu - s.tijd > 15 * MINUUT) bij = ['Geen nieuwe meting', `Laatste ${om(s.tijd, nu)}`];
    else if (!demo && s.rev !== wens.rev) bij[1] = 'Wordt doorgestuurd…';
  }
  $('bijkamer').children[0].textContent = bij[0]; $('bijkamer').children[1].textContent = bij[1];
  $('veld').style.setProperty('--p', hoogte(doel));            // de schuif: ingesteld
  $('veld').style.setProperty('--n', s.t === null ? -0.1 : hoogte(s.t) - (opgestart ? 0 : 0.14));   // de vloeistof: nu in huis
  $('doeltekst').textContent = graad(doel);
  for (const [k, v] of Object.entries({ valuenow: doel, valuemin: VORSTVRIJ, valuemax: wens.opties.max, valuetext: `${getal(doel, 1)} graden` })) $('doel').setAttribute('aria-' + k, v);
  tekenKaart(r, nu);
  tekenWie(r.wie, nu);

  // Verlopen slaapstand of bijsturing opruimen, zodat de knop vanzelf weer uit gaat.
  if (wens.hand?.tot && wens.hand.tot <= nu) { wens.hand = null; if (demo) bewaar('wens', wens); }
  if (wens.aankomst && nu >= aankomstEind(wens)) { wens.aankomst = null; if (demo) bewaar('wens', wens); }
  tekenActies();
  if (Math.floor(nu / MINUUT) !== tekenNu.minuut || s.dag.length !== tekenNu.punten) {
    tekenNu.minuut = Math.floor(nu / MINUUT); tekenNu.punten = s.dag.length;
    tekenVocht(); tekenDag();
  }
}

function tekenActies() {
  const lijst = [['onderweg', 'Onderweg', !!wens.aankomst], ['weg', 'Weg', !wieNu().aantal], ['slaap', 'Slapen', wens.hand?.soort === 'slaap'], ['vakantie', 'Vakantie', !!wens.vakantie]];
  werkBij($('acties'), lijst.map(([a, t, aan]) => `<button data-doe="${a}" aria-pressed="${aan}"><span>${icoon(a)}</span>${t}</button>`).join(''));
}

/* Een voorstel verschijnt pas als je drie keer dezelfde kant uit bijstuurde. */
function tekenVoorstel() {
  const v = voorstel(wens, toestel.nu());
  $('voorstel').hidden = !v;
  if (!v) return;
  $('voorstel').innerHTML = `<p>Je zette ${NIVEAUS[v.niveau]} de laatste weken ${v.keren} keer ${v.kant > 0 ? 'warmer' : 'kouder'}. Voortaan ${graad(v.temp)} in plaats van ${graad(wens.temps[v.niveau])}?</p>
    <div class="rij"><button class="knop" data-voorstel="ja">Ja, doe maar</button><button class="knop" data-voorstel="nee">Nee, laat zo</button></div>`;
}

/* ---------- Wie is thuis ---------- */
const wieNu = () => wieIsThuis(wens, toestel.nu(), toestel.status.sensor);
const sinds = (ms, nu) => (nu - ms < 20 * UUR ? klok(ms) : `${DAGEN[dagVan(ms)]} ${klok(ms)}`);

/* Wie is er, in woorden. "Ik" wordt "jij", want de app praat tegen jou. */
function wieZin({ personen, bezoek, onbekend, aantal }) {
  const er = personen.filter(p => p.thuis).map(p => (p.naam === 'Ik' ? 'jij' : p.naam));
  const gasten = bezoek ? ` en ${bezoek === 1 ? '1 gast' : `${bezoek} gasten`}` : '';
  if (personen.every(p => p.bron === 'geen') && !bezoek) return 'Nog niet gemeten wie er is';
  if (!aantal) return 'Niemand thuis';
  if (onbekend) return 'Iemand anders thuis';
  if (!er.length) return `Alleen ${bezoek === 1 ? '1 gast' : `${bezoek} gasten`} thuis`;
  if (er.length === personen.length && er.length > 1) return `Iedereen${gasten} thuis`;
  return hoofdletter(gasten ? `${er.join(', ')}${gasten} thuis` : `alleen ${er.join(' en ')} thuis`);
}
function tekenWie(wie, nu) {
  const { personen, bezoek, onbekend } = wie, demo = toestel.soort === 'demo';
  const hoofd = (letter, thuis) => `<span class="hoofd ${thuis ? 'thuis' : ''}" aria-hidden="true">${veilig(letter)}</span>`;
  const extra = bezoek || (onbekend ? 1 : 0), zin = veilig(wieZin(wie));
  werkBij($('wiekop'), `<span class="hoofden">${personen.map(p => hoofd(p.naam[0].toUpperCase(), p.thuis && p.bron !== 'geen')).join('')}${extra ? hoofd('+' + extra, true) : ''}</span><span>${zin}</span>`);
  werkBij($('wietitel'), `Wie is thuis?${demo ? '<span class="merk demo">Demo</span>' : ''}`);
  const uitleg = p => p.bron === 'geen' ? 'Nog geen sensor, telt als thuis'
    : p.bron === 'zelf' ? `Zelf op ${p.thuis ? 'thuis' : 'weg'} gezet ${om(p.sinds, nu)}` : `${p.thuis ? 'Thuis' : 'Weg'} sinds ${sinds(p.sinds, nu)}`;
  werkBij($('personen'), personen.map((p, i) => `<button class="persoon" data-persoon="${i}">${hoofd(p.naam[0].toUpperCase(), p.thuis && p.bron !== 'geen')}<span>${veilig(p.naam)}<small>${uitleg(p)}</small></span>${icoon('meer', 'meer')}</button>`).join('')
    + (onbekend ? `<div class="persoon">${hoofd('?', true)}<span>Iemand anders<small>Beweging gezien ${om(wie.beweging, nu)}</small></span></div>` : '')
    + `<div class="persoon">${hoofd('+', bezoek)}<span>Gasten<small>${bezoek ? 'Tot 6 uur' : 'Geef je zelf in'}</small></span>
      <div class="teller"><b>${bezoek}</b>${duo(n => `data-bezoek="${n}"`, 'Aantal gasten')}</div></div>`);
}
/* Iedereen weer thuis: laat de sensor beslissen, tenzij die denkt dat je weg bent. */
const terugThuis = w => w.personen.forEach((p, i) => {
  const s = toestel.status.sensor?.personen?.[i];
  p.stand = s && !s.thuis ? 'thuis' : 'auto'; p.sinds = toestel.nu();
});
const zacht = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
$('wiekop').onclick = () => $('wietitel').scrollIntoView({ behavior: zacht(), block: 'start' });

function tekenVocht() {
  const v = toestel.status.rv;
  $('vochtpunt').hidden = v === null;
  $('vochtgetal').textContent = v === null ? '--' : `${getal(v)}%`;
  if (v === null) { $('vochttekst').textContent = 'Nog geen meting.'; return; }
  $('vochtpunt').style.left = Math.max(4, Math.min(96, (v - 30) / 50 * 100)) + '%';
  const raad = v < 40 ? 'Aan de droge kant.' : v <= 60 ? 'Dat zit goed.' : v <= 70 ? 'Vochtig. Verlucht vijf à tien minuten met de ramen wijd open.' : 'Te vochtig, zo krijgt schimmel een kans. Verlucht nu, en laat het niet kouder dan 15° worden.';
  $('vochttekst').textContent = raad;
}

let dagMoment = Infinity;                         // moment dat je aantikte in de daggrafiek
function tekenDag() {
  const svg = $('daggrafiek'), B = svg.clientWidth, H = 190, nu = toestel.nu(), van = nu - 24 * UUR;
  const p = toestel.status.dag.filter(x => x[0] >= van);
  if (!B || p.length < 2) { svg.innerHTML = ''; $('daguitleg').textContent = 'De grafiek verschijnt zodra er metingen zijn.'; return; }
  const gekozen = p.find(q => q[0] >= dagMoment) || null;
  werkBij($('daguitleg'), `${gekozen ? `<span>${klok(gekozen[0])}</span>` : ''}<span><i class="sleutel nu"></i>${gekozen ? graad(gekozen[1]) : 'In huis'}</span><span><i class="sleutel doel"></i>${gekozen ? graad(gekozen[2]) : 'Ingesteld'}</span>`);
  const alle = p.flatMap(x => [x[1], x[2]]), lo = Math.floor(Math.min(...alle) - 1), hi = Math.ceil(Math.max(...alle) + .5);
  const R = B - 38, V = H - 28;                  // rechterkant en vloer van de grafiek
  const x = t => (t - van) / (24 * UUR) * R, y = t => 8 + (hi - t) / (hi - lo) * (V - 8);
  // Zelfde beeldtaal als de thermometer: oranje is gemeten, inkt is ingesteld.
  const top = p.map((q, i) => `${i ? 'L' : 'M'}${x(q[0]).toFixed(1)},${y(q[1]).toFixed(1)}`).join('');
  const lijn = p.map((q, i) => (i ? 'V' : `M${x(q[0]).toFixed(1)},`) + y(q[2]).toFixed(1) + `H${x(p[i + 1]?.[0] ?? nu).toFixed(1)}`).join('');
  let raster = '';
  for (let t = lo + 1, stap = hi - lo > 6 ? 2 : 1; t < hi; t += stap) raster += `<path d="M0,${y(t)}H${R}" stroke="var(--lijn)"/><text x="${B}" y="${y(t) + 4}" text-anchor="end">${t}°</text>`;
  const d = new Date(van);
  for (let i = 1; i <= 24; i++) {
    const t = +new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + i);
    if (new Date(t).getHours() % 6 === 0 && x(t) > 18 && x(t) < R - 14) raster += `<text x="${x(t)}" y="${H - 5}" text-anchor="middle">${klok(t)}</text>`;
  }
  const merk = gekozen ? `<path d="M${x(gekozen[0])},8V${V}" stroke="var(--inkt)" stroke-width="1"/><circle cx="${x(gekozen[0])}" cy="${y(gekozen[1])}" r="5" fill="var(--warm)" stroke="var(--grond)" stroke-width="2"/>` : '';
  svg.innerHTML = `${raster}<path d="${top}V${V}H${x(p[0][0]).toFixed(1)}Z" fill="var(--warm)" opacity=".16"/><path d="${top}" stroke="var(--warm)" stroke-width="2.5"/><path d="${lijn}" stroke="var(--inkt)" stroke-width="1.5"/>${merk}`;
}

const kiesMoment = e => {
  if (e.type === 'pointermove' && !e.buttons && e.pointerType !== 'mouse') return;
  const vak = $('daggrafiek').getBoundingClientRect(), nu = toestel.nu();
  dagMoment = nu - 24 * UUR + Math.max(0, Math.min(1, (e.clientX - vak.left) / (vak.width - 38))) * 24 * UUR - 5 * MINUUT;
  tekenDag();
};
$('daggrafiek').addEventListener('pointerdown', kiesMoment);
$('daggrafiek').addEventListener('pointermove', kiesMoment);
for (const einde of ['pointerup', 'pointercancel', 'pointerleave']) $('daggrafiek').addEventListener(einde, () => { dagMoment = Infinity; tekenDag(); });

/* Bijsturen geldt tot het volgende blok in je programma, net als op je Vaillant. */
function zetHand(temp) {
  temp = Math.max(VORSTVRIJ, Math.min(wens.opties.max, rondStap(temp)));
  const nu = toestel.nu(), { volgend: v, sinds } = programmaNu(wens, nu), { reden } = bepaalDoel(wens, nu, meting());
  // Alleen leren als je van je programma afwijkt, niet als er bijvoorbeeld niemand thuis is.
  const leert = reden === 'programma' || (reden === 'hand' && wens.leer.some(l => l.blok === sinds));
  const oud = wens.hand?.soort === 'hand' ? wens.hand.tot : undefined;     // eerder gekozen duur behouden
  pasAan(w => { w.hand = { temp, tot: oud !== undefined ? oud : v?.start ?? null, soort: 'hand', sinds: nu }; if (leert) onthoud(w, nu, temp); });
}
const doelNu = () => bepaalDoel(wens, toestel.nu(), meting()).doel;
function klik(richting) {
  const oud = doelNu();
  if (richting > 0 && oud >= wens.opties.max) return meld(`${graad(wens.opties.max)} is je ingestelde maximum.`);
  zetHand(oud + richting * STAP);
}
$('min').onclick = () => klik(-1);
$('plus').onclick = () => klik(1);

const g = $('doel');
let begin = null;
g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); begin = { y: e.clientY, t: doelNu() }; $('veld').classList.add('sleept'); });
g.addEventListener('pointermove', e => {
  if (!begin) return;
  const perGraad = $('schaal').clientHeight / (hoogst() - LAAG);
  sleep = Math.max(VORSTVRIJ, Math.min(wens.opties.max, rondStap(begin.t + (begin.y - e.clientY) / perGraad)));
  tekenNu();
});
const los = ok => () => {
  if (!begin) return;
  const t = sleep, was = begin.t; begin = sleep = null; $('veld').classList.remove('sleept');
  ok && t !== null && t !== was ? zetHand(t) : tekenNu();
};
g.addEventListener('pointerup', los(true)); g.addEventListener('pointercancel', los(false));
g.addEventListener('keydown', e => {
  const r = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
  if (r) { e.preventDefault(); klik(r); }
});

/* ---------- Schuifblad onderaan ---------- */
let sluitTijd;
function toonBlad(titel, uitleg, html) {
  clearTimeout(sluitTijd);
  const b = $('blad');
  b.classList.remove('dicht', 'getrokken'); b.style.removeProperty('--trek');
  b.innerHTML = `<div class="bladkop"><h2 id="bladtitel">${titel}</h2><button class="sluitknop" data-doe="sluit" aria-label="Sluiten">${icoon('sluit')}</button></div><p>${uitleg}</p>${html}`;
  document.documentElement.classList.add('vast');
  if (!b.open) b.showModal();
  b.scrollTop = 0;
}
function sluit() {
  const b = $('blad');
  if (!b.open || b.classList.contains('dicht')) return;
  b.classList.remove('getrokken'); b.classList.add('dicht');
  sluitTijd = setTimeout(() => b.close(), 240);
}
$('blad').addEventListener('close', () => { $('blad').classList.remove('dicht'); document.documentElement.classList.remove('vast'); });
$('blad').addEventListener('cancel', e => { e.preventDefault(); sluit(); });
/* Naast het blad tikken sluit het. De kop naar beneden vegen ook, zoals in elke iPhone-app. */
$('blad').addEventListener('click', e => { if (e.target === $('blad') && e.clientY < $('blad').getBoundingClientRect().top) sluit(); });
let trek = null;
$('blad').addEventListener('pointerdown', e => { if (e.target.closest('.bladkop') && !e.target.closest('button')) { trek = { y: e.clientY, t: e.timeStamp }; $('blad').setPointerCapture(e.pointerId); $('blad').classList.add('getrokken'); } });
$('blad').addEventListener('pointermove', e => { if (trek) $('blad').style.setProperty('--trek', Math.max(0, e.clientY - trek.y) + 'px'); });
for (const einde of ['pointerup', 'pointercancel']) $('blad').addEventListener(einde, e => {
  if (!trek) return;
  const weg = e.clientY - trek.y, snel = weg / Math.max(1, e.timeStamp - trek.t) > .5;
  trek = null; $('blad').classList.remove('getrokken');
  if (einde === 'pointerup' && (weg > 110 || (snel && weg > 20))) sluit(); else $('blad').style.removeProperty('--trek');
});
const keuzes = lijst => `<div class="groep">${lijst.map(([data, tekst, aan]) => `<button class="keus" ${data} ${aan === undefined ? '' : `aria-pressed="${!!aan}"`}>${tekst}${aan ? icoon('vink') : ''}</button>`).join('')}</div>`;

const ACTIES = {
  sluit,
  onderweg() {
    if (wens.aankomst) return pasAan(w => { if (w.vakantie && w.aankomst.vakantieTot) w.vakantie.tot = w.aankomst.vakantieTot; w.aankomst = null; }, 'Thuiskomst geannuleerd');
    toonBlad('Onderweg naar huis', `Hoe laat ben je er? De verwarming begint op tijd, zodat het dan ${graad(wens.temps.comfort)} is.`,
      `${keuzes([[30, 'Over 30 minuten'], [60, 'Over 1 uur'], [120, 'Over 2 uur']].map(([m, t]) => [`data-thuis="${m}"`, t]))}
       <form id="thuisvorm"><label for="thuisom">Of kies een uur</label><input class="veldinvoer" type="time" id="thuisom" value="${klok(toestel.nu() + 3 * UUR)}" required><button class="knop vol">Op tijd warm</button></form>`);
  },
  vragen() {
    const uur = (id, tekst, v) => `<div><label for="${id}">${tekst}</label><input class="veldinvoer" type="time" id="${id}" value="${v}" required></div>`;
    toonBlad('Hoe ziet je dag eruit?', 'Dit vervangt je huidige weekprogramma.',
      `<form id="vragenvorm"><fieldset><legend>Werkdagen</legend>${uur('v-op', 'Opstaan', '06:30')}${uur('v-weg', 'Vertrekken', '08:00')}${uur('v-terug', 'Thuiskomen', '16:30')}${uur('v-slapen', 'Slapen', '22:00')}</fieldset>
       <label class="instel"><span>Overdag is er meestal iemand thuis</span><input class="schakel" type="checkbox" switch id="v-thuis"></label>
       <fieldset><legend>Weekend</legend>${uur('v-opw', 'Opstaan', '08:00')}${uur('v-slapenw', 'Slapen', '22:30')}</fieldset><button class="knop vol">Programma maken</button></form>`);
  },
  slaap() {
    if (wens.hand?.soort === 'slaap') return ACTIES.programma();
    const v = programmaNu(wens, toestel.nu()).volgendComfort;
    pasAan(w => { w.hand = { temp: w.temps.slaap, tot: v?.start ?? null, soort: 'slaap', sinds: toestel.nu() }; });
  },
  weg() {
    const weg = wieNu().aantal > 0, nu = toestel.nu();
    pasAan(w => {
      if (weg) { w.personen.forEach(p => { p.stand = 'weg'; p.sinds = nu; }); w.bezoek = null; w.aankomst = null; } else terugThuis(w);
      w.hand = null;
    });
  },
  thuis() { pasAan(w => { w.personen[0].stand = 'thuis'; w.personen[0].sinds = toestel.nu(); w.hand = null; }); },
  zekerreset() { toonBlad('Alles terug naar begin?', 'Je weekprogramma, temperaturen en namen worden weer zoals bij de eerste keer. Je gascijfers blijven staan.', '<button class="knop vol" style="margin-top:20px" data-reset>Ja, begin opnieuw</button>'); },
  zekerlos() { toonBlad('Loskoppelen?', 'De app toont dan weer de demo. Om opnieuw te koppelen heb je je MQTT-wachtwoord nodig. Je ESP32 blijft je programma gewoon volgen.', '<button class="knop vol" style="margin-top:20px" data-ontkoppel>Ja, loskoppelen</button>'); },
  naarprogramma() { gekozenDag = dagVan(toestel.nu()); toon('programma'); },
  programma() { pasAan(w => { w.hand = null; }); },
  raamdicht() { pasAan(w => { w.raamDicht = toestel.nu(); }, 'Verwarming gaat verder'); },
  hoelang() {
    const v = programmaNu(wens, toestel.nu()).volgend;
    const o = [...(v ? [['blok', `${hoofdletter(tot(v.start, toestel.nu()))}, volgens je programma`]] : []), ['1', '1 uur'], ['3', '3 uur'], ['nooit', 'Tot ik het wijzig']];
    toonBlad('Hoelang?', `Hoelang wil je ${graad(wens.hand.temp)} houden?`, keuzes(o.map(([k, t]) => [`data-duur="${k}"`, t])));
  },
  persoon(i) {
    const p = wens.personen[i], s = toestel.status.sensor?.personen?.[i], auto = p.stand === 'auto' || (s && s.sinds > p.sinds);
    const o = [['auto', 'Automatisch', auto], ['thuis', 'Thuis', !auto && p.stand === 'thuis'], ['weg', 'Weg', !auto && p.stand === 'weg']];
    toonBlad(veilig(p.naam), 'Automatisch volgt de sensor. Kies je zelf, dan geldt dat tot de sensor iets nieuws merkt.',
      keuzes(o.map(([k, t, aan]) => [`data-stand="${i}:${k}"`, t, !!aan])));
  },
  vakantiestop() { pasAan(w => { w.vakantie = null; }); },
  vakantie() {
    if (wens.vakantie) return ACTIES.vakantiestop();
    const d = n => { const x = new Date(toestel.nu() + n * 24 * UUR); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    toonBlad('Vakantie', `Je kamer blijft op ${graad(wens.temps.vakantie)}. Op de dag dat je terugkomt, start je programma om middernacht weer.`,
      `<form id="vakantievorm"><label for="van">Vertrek</label><input class="veldinvoer" type="date" id="van" value="${d(0)}" required>
       <label for="terug">Terug thuis</label><input class="veldinvoer" type="date" id="terug" value="${d(7)}" required><button class="knop vol">Vakantie instellen</button></form>`);
  }
};

/* ================= Scherm 2: Programma ================= */
function blokken(dag) {                          // stukken van 0 tot 24 uur, met het niveau
  let vorige = 'zuinig';
  for (let i = 1; i <= 7; i++) { const m = wens.programma[(dag - i + 7) % 7]; if (m.length) { vorige = m[m.length - 1][1]; break; } }
  const lijst = [[0, vorige], ...wens.programma[dag]];
  return lijst.map(([start, n], i) => ({ start, eind: lijst[i + 1]?.[0] ?? 1440, n })).filter(b => b.eind > b.start);
}

function tekenProgramma() {
  const t = wens.temps;
  $('programmazin').textContent = `Comfort ${graad(t.comfort)}, Zuinig ${graad(t.zuinig)}, Slapen ${graad(t.slaap)}. Tik op een dag om de uren te wijzigen.`;
  werkBij($('week'), DAGEN.map((d, i) => `<button data-dag="${i}" aria-pressed="${i === gekozenDag}" aria-label="${d}">${d.slice(0, 2)}<span class="balk">${
    blokken(i).map(b => `<i style="left:${b.start / 14.4}%;width:${(b.eind - b.start) / 14.4}%;background:var(--${b.n}-b)"></i>`).join('')}</span></button>`).join('')
    + '<div class="uren"><span>0 u</span><span>6 u</span><span>12 u</span><span>18 u</span><span>24 u</span></div>');
  const dag = DAGEN[gekozenDag];
  $('dagnaam').textContent = hoofdletter(dag);
  werkBij($('momenten'), wens.programma[gekozenDag].map(([m, n], i) => `<div class="moment">
      <input type="time" id="tijd${i}" data-tijd="${i}" value="${minNaarTijd(m)}" aria-label="Beginuur" required>
      <label class="kies"><i style="--k:var(--${n})" aria-hidden="true"></i><select id="niveau${i}" data-niveau="${i}" aria-label="Niveau">${Object.entries(NIVEAUS).map(([k, naam]) => `<option value="${k}"${k === n ? ' selected' : ''}>${naam}, ${graad(t[k])}</option>`).join('')}</select></label>
      <button data-wis="${i}" aria-label="Blok van ${minNaarTijd(m)} verwijderen">${icoon('sluit')}</button></div>`).join('')
    || '<p class="klein" style="padding:18px 0">Geen blokken. Het laatste niveau van de dag ervoor loopt gewoon door.</p>');
  const groep = gekozenDag < 5 ? 'werkdagen' : 'weekend';
  werkBij($('dagknoppen'), `<button class="knop" data-plus>Blok toevoegen</button><button class="knop" data-kopie="groep">Kopieer naar ${groep}</button><button class="knop" data-kopie="alle">Kopieer naar alle dagen</button>`);
}
const wijzigDag = (f, tekst) => pasAan(w => { const d = w.programma[gekozenDag]; f(d); d.sort((a, b) => a[0] - b[0]); }, tekst);

/* ================= Scherm 3: Verbruik ================= */
const MAAND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const maandnaam = k => `${MAAND[+k.slice(5) - 1]} ${k.slice(0, 4)}`;
const VOORBEELD = [1690, 2050, 1700, 1250, 680, 360, 230, 165, 160, 300, 740, 1300, 1720, 2100, 1580, 1200, 700, 420, 240, 165, 165, 260, 750, 1500];

function gasdata() {
  if (verbruik?.length >= 24) return { eigen: true, rijen: verbruik };
  const nu = new Date();
  return { eigen: false, rijen: VOORBEELD.map((kwh, i) => {
    const d = new Date(nu.getFullYear(), nu.getMonth() - 24 + i, 1);
    // Voorbeeldcurve begint in december, dus schuif mee met de echte maand.
    const v = VOORBEELD[(i >= 12 ? 12 : 0) + (d.getMonth() + 1) % 12];
    return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, v, v * 0.08];
  }) };
}

function tekenVerbruik() {
  if (scherm !== 'verbruik') return;
  const { eigen, rijen } = gasdata(), nieuw = rijen.slice(-12), oud = rijen.slice(-24, -12), kol = eenheid === 'kwh' ? 1 : 2;
  const som = r => r.reduce((t, x) => t + x[1], 0), verschil = (a, b) => Math.round((a / b - 1) * 100);
  const pct = verschil(som(nieuw), som(oud)), meer = p => (p === 0 ? 'evenveel' : `${Math.abs(p)}% ${p > 0 ? 'meer' : 'minder'}`);
  $('verbruikkop').textContent = `${hoofdletter(meer(pct))} ${pct === 0 ? 'als' : 'dan'} het jaar ervoor`;
  $('gasmerk').textContent = eigen ? 'Verdeling geschat' : 'Voorbeeldcijfers';
  $('verbruikzin').textContent = (eigen ? '' : 'Dit zijn voorbeeldcijfers. Laad je eigen cijfers in via Instellingen. ')
    + `${getal(som(nieuw))} kWh in de laatste twaalf maanden, tegenover ${getal(som(oud))} kWh ervoor.`;
  tekenWeer(eigen, nieuw, oud, verschil, meer);
  werkBij($('eenheid'), [['kwh', 'kWh'], ['euro', 'Euro']].map(([k, t]) => `<button data-eenheid="${k}" aria-pressed="${k === eenheid}"><span>${t}</span></button>`).join(''));

  const svg = $('gasgrafiek'), B = svg.clientWidth, H = 220, top = Math.max(...nieuw.concat(oud).map(r => r[kol]));
  const w = B / 12, st = Math.min(9, w / 2 - 3), y = v => 6 + (1 - v / top) * (H - 32), kies = gekozenMaand ?? 11;
  svg.innerHTML = nieuw.map((r, i) => {
    const o = oud[i], h = v => H - 26 - y(v);
    return `<g data-maand="${i}"><rect x="${i * w}" y="0" width="${w}" height="${H}" fill="transparent"/>
      <rect x="${i * w + w / 2 - st - 1}" y="${y(o[kol])}" width="${st}" height="${h(o[kol])}" rx="2.5" fill="var(--rand)" opacity="${i === kies ? 1 : .6}"/>
      <rect x="${i * w + w / 2 + 1}" y="${y(r[kol])}" width="${st}" height="${h(r[kol])}" rx="2.5" fill="var(--warm)" opacity="${i === kies ? 1 : .5}"/>
      <text x="${i * w + w / 2}" y="${H - 6}" text-anchor="middle" ${i === kies ? 'style="fill:var(--inkt);font-weight:600"' : ''}>${MAAND[+r[0].slice(5) - 1][0]}</text></g>`;
  }).join('');
  const f = r => eenheid === 'kwh' ? `${getal(r[1])} kWh` : `€ ${getal(r[2], 2)}`;
  werkBij($('gaslezen'), `<div><small><i></i>${hoofdletter(maandnaam(nieuw[kies][0]))}</small><p>${f(nieuw[kies])}</p></div><div class="oud"><small><i></i>${hoofdletter(maandnaam(oud[kies][0]))}</small><p>${f(oud[kies])}</p></div>`);
  $('gasnoot').textContent = (eenheid === 'euro' ? 'Alleen de gasprijs zelf, zonder netkosten en heffingen. ' : 'Tik op een maand om te vergelijken. ') + (eigen ? 'Je meter wordt maar één keer per jaar afgelezen. Alleen het totaal tussen twee meterstanden is gemeten, de verdeling over de maanden is een schatting.' : '');
  tekenBesparing();
}

/* Graaddagen: hoe koud was het? Per dag telt het verschil tussen 16,5° en de buitentemperatuur in Ukkel.
   Bron: synergrid.be, Graaddagen. Vul elke maand het nieuwe cijfer aan. */
const GRAADDAGEN = {
  2024: [395, 238, 231, 173, 56, 47, 6, 0, 58, 121, 272, 345],
  2025: [418, 340, 257, 132, 73, 12, 1, 2, 46, 137, 242, 313],
  2026: [392, 259, 229, 147, 92, 24, 0, 1, 9, 128, 349]
};
/* Warm water en koken: het gemiddelde van de twee zuinigste maanden. De rest is verwarming. */
const basisverbruik = r => [...r].sort((a, b) => a[1] - b[1]).slice(0, 2).reduce((t, x) => t + x[1], 0) / 2;

function tekenWeer(eigen, nieuw, oud, verschil, meer) {
  const dagen = r => r.reduce((t, [k]) => t + (GRAADDAGEN[k.slice(0, 4)]?.[k.slice(5) - 1] ?? NaN), 0);
  const a = dagen(nieuw), b = dagen(oud), kan = eigen && a > 0 && b > 0;
  for (const id of ['weerkop', 'weergetal', 'weeruitleg']) $(id).hidden = !kan;
  if (!kan) return;
  const warmte = r => r.reduce((t, x) => t + x[1], 0) - 12 * basisverbruik(r);
  const weer = verschil(a, b), echt = verschil(warmte(nieuw) / a, warmte(oud) / b);
  werkBij($('weerkop'), `${Math.abs(echt) < 5 ? 'Het lag aan het weer' : 'Het lag niet aan het weer'}<span class="merk">Schatting</span>`);
  $('weergetal').textContent = `${echt === 0 ? 'Evenveel' : `Zo'n ${meer(echt)}`} gestookt`;
  $('weeruitleg').textContent = `Zo ziet het eruit als beide jaren even koud waren geweest. Het laatste jaar telde ${weer === 0 ? 'evenveel' : `${Math.abs(weer)}% ${weer > 0 ? 'meer' : 'minder'}`} graaddagen, een maat voor hoe koud het buiten was.`
    + (echt >= 5 ? ' Een hogere stand, langer stoken of meer mensen thuis kan het verklaren.' : '');
}

/* Zomermaanden = alleen warm water en koken. Wat daarboven zit, is verwarming.
   Vuistregel van Testaankoop: ongeveer 7% minder per graad lager. */
function tekenBesparing() {
  const { rijen } = gasdata(), jaar = rijen.slice(-12), gr = +$('graden').value;
  const totaal = jaar.reduce((s, r) => s + r[1], 0), basis = basisverbruik(jaar);
  const warmte = Math.max(0, totaal - 12 * basis), kwh = warmte * (1 - 0.93 ** gr);
  $('gradentekst').textContent = graad(gr);
  $('bedrag').textContent = `Zo'n € ${getal(kwh * gasprijs)} per jaar`;
  $('bedraguitleg').textContent = `Dat is ${getal(Math.round(kwh / 10) * 10)} kWh minder, met de vuistregel van 7% per graad en een gasprijs van € ${getal(gasprijs, 2)} per kWh. De graad moet dan wel het hele etmaal lager staan: alleen 's nachts lager levert minder op.`;
}

/* ================= Scherm 4: Instellingen ================= */
function tekenInstellingen() {
  const o = wens.opties, t = wens.temps;
  const teller = (k, naam, uitleg, tekst) => `<div class="instel"><div>${naam}${uitleg ? `<small>${uitleg}</small>` : ''}</div><div class="teller"><b>${tekst}</b>${duo(n => `data-tel="${k}:${n}"`, naam)}</div></div>`;
  const schakel = (k, naam, uitleg) => `<label class="instel"><span>${naam}<small>${uitleg}</small></span><input class="schakel" type="checkbox" switch id="optie-${k}" data-optie="${k}" ${o[k] ? 'checked' : ''}></label>`;
  const rij = (data, naam, extra = '') => `<button class="instel ${extra}" ${data}><span>${naam}</span></button>`;
  const weg = toestel.status.sensor?.personen.some(p => p.thuis);
  werkBij($('scherm-instellingen'), `
    <h1 class="titel">Instellingen</h1>
    <h2 style="margin-top:28px">Temperaturen</h2>
    <div class="groep">
      ${teller('comfort', 'Comfort', 'Thuis en wakker', graad(t.comfort))}
      ${teller('zuinig', 'Zuinig', 'Als het minder mag', graad(t.zuinig))}
      ${teller('slaap', 'Slapen', '', graad(t.slaap))}
      ${teller('weg', 'Iedereen weg', '', graad(t.weg))}
      ${teller('vakantie', 'Vakantie', '', graad(t.vakantie))}
      ${teller('max', 'Maximum', 'Nooit warmer dan dit', graad(o.max))}
    </div>
    <h2>Slim verwarmen</h2>
    <div class="groep">
      ${schakel('voorverwarmen', 'Op tijd warm', 'Begint vroeger, zodat het warm is op het uur in je programma')}
      ${schakel('uitloop', 'Vroeger stoppen', 'Tot 45 minuten vroeger, want de radiatoren zijn dan nog warm')}
      ${schakel('raam', 'Open raam merken', 'Wacht 30 minuten als de temperatuur plots zakt')}
    </div>
    <h2>Wie is thuis?</h2>
    <div class="groep">
      ${wens.personen.map((p, i) => `<label class="instel"><span>Naam ${i + 1}</span><input class="regel" type="text" id="naam${i}" data-naam="${i}" maxlength="16" autocomplete="off" enterkeyhint="done" value="${veilig(p.naam)}"></label>`).join('')}
      ${teller('wacht', 'Wachttijd', 'Is iedereen weg, dan zakt het pas hierna', `${o.wacht} min`)}
    </div>
    <h2>Gas</h2>
    <div class="groep">
      ${teller('gasprijs', 'Prijs per kWh', 'Staat op je factuur', '€ ' + getal(gasprijs, 2))}
      ${rij('data-inladen', 'Maandcijfers inladen')}
      ${haal('verbruik') ? rij('data-wisverbruik', 'Ingeladen cijfers wissen', 'gevaar') : ''}
    </div>
    <input type="file" id="bestand" accept=".json,application/json" hidden>
    <h2 id="demodeel">Je thermostaat</h2>
    ${toestel.soort === 'demo' ? `
      <p class="klein">Dit is een nagebootste kamer. De metingen zijn verzonnen, ook wie er thuis is. De knoppen en de regels werken echt.</p>
      <div class="groep" style="margin-top:16px">
        ${rij(`data-snel="${toestel.snelheid > 1 ? 1 : 300}"`, toestel.snelheid > 1 ? 'Terug naar gewone tijd' : 'Speel 5 minuten per seconde')}
        ${rij('data-raam', 'Zet een raam open')}
        ${rij(`data-loop="${weg ? 'weg' : 'thuis'}"`, weg ? 'Laat iedereen vertrekken' : 'Laat iedereen thuiskomen')}
        ${rij('data-beweging', 'Beweging in de living')}
        ${rij('data-leer', 'Doe alsof ik vaak bijstuur')}
        ${rij('data-doe="zekerreset"', 'Alles terug naar begin', 'gevaar')}
      </div>
      ${inVoorbeeld ? '<p class="klein" style="margin-top:16px">Koppelen met je ESP32 kan niet in deze voorvertoning, wel als de app op je eigen webadres staat.</p>' : `
      <form id="koppelen"><h2>Koppelen met je ESP32</h2><label for="adres" style="margin-top:0">Adres van je MQTT-broker</label><input class="veldinvoer" id="adres" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="wss://…/mqtt" required>
        <label for="gebruiker">Gebruikersnaam</label><input class="veldinvoer" id="gebruiker" autocapitalize="off" autocorrect="off" autocomplete="username" required>
        <label for="wachtwoord">Wachtwoord</label><input class="veldinvoer" id="wachtwoord" type="password" autocomplete="current-password" required>
        <button class="knop vol">Verbinden</button><p class="klein" style="margin-top:12px">Deze gegevens blijven op deze telefoon.</p></form>`}`
    : `<p class="klein">${toestel.fout ? veilig(toestel.fout) : toestel.verbonden ? (toestel.online ? 'Verbonden met je ESP32.' : 'Verbonden met de broker, maar je ESP32 is offline.') : 'Bezig met verbinden.'}</p>
      <div class="groep" style="margin-top:16px">${rij('data-doe="zekerlos"', 'Loskoppelen en demo tonen', 'gevaar')}</div>`}
    <p class="klein" style="margin-top:16px">"Ingesteld" is wat jij in deze app vraagt. Draait iemand aan de knop van de Vaillant zelf, dan ziet de app dat niet.</p>`);
}

/* ================= Bediening ================= */
document.addEventListener('click', e => {
  const b = e.target.closest('button, g[data-maand]'); if (!b) return;
  const d = b.dataset;
  if (d.doe) { if (d.doe !== 'sluit') sluit(); ACTIES[d.doe](); }
  else if (d.thuis) { sluit(); zetAankomst(toestel.nu() + d.thuis * MINUUT); }
  else if (d.voorstel) {
    const v = voorstel(wens, toestel.nu());
    if (v) pasAan(w => {
      if (d.voorstel === 'ja') { w.temps[v.niveau] = v.temp; if (w.hand?.soort === 'hand') w.hand = null; }
      w.leer = w.leer.filter(l => l.niveau !== v.niveau);
    }, d.voorstel === 'ja' ? `${NIVEAUS[v.niveau]} is nu ${graad(v.temp)}` : 'Goed, het blijft zoals het is');
  }
  else if ('leer' in d) { pasAan(w => { w.leer = [1, 2, 3].map(n => ({ blok: toestel.nu() - n * 24 * UUR, niveau: 'comfort', verschil: 0.5 })); }); toon('nu'); }
  else if (d.duur) { sluit(); const nu = toestel.nu(), v = programmaNu(wens, nu).volgend; pasAan(w => { w.hand.tot = d.duur === 'nooit' ? null : d.duur === 'blok' ? v.start : nu + d.duur * UUR; }); }
  else if (d.persoon) ACTIES.persoon(+d.persoon);
  else if (d.stand) { sluit(); const [i, k] = d.stand.split(':'); pasAan(w => Object.assign(w.personen[i], { stand: k, sinds: toestel.nu() })); }
  else if (d.bezoek) pasAan(w => {
    const n = Math.max(0, Math.min(20, wieNu().bezoek + +d.bezoek)), m = new Date(toestel.nu());
    // Gasten vergeet je snel uit te zetten, dus ze verdwijnen vanzelf om 6 uur 's ochtends.
    w.bezoek = n ? { aantal: n, tot: +new Date(m.getFullYear(), m.getMonth(), m.getDate() + (m.getHours() >= 6 ? 1 : 0), 6) } : null;
  });
  else if (d.dag) { gekozenDag = +d.dag; tekenProgramma(); }
  else if (d.wis) wijzigDag(x => x.splice(d.wis, 1), 'Blok verwijderd');
  else if ('plus' in d) wijzigDag(x => {
    const vrij = [720, 1080, 420, 1200, 540, 900, 1320, 360, 60].find(m => !x.some(q => q[0] === m)) ?? 0;
    x.push([vrij, 'comfort']);
  }, 'Blok toegevoegd, kies het uur');
  else if (d.kopie) pasAan(w => { w.programma = w.programma.map((x, i) => d.kopie === 'alle' || (i < 5) === (gekozenDag < 5) ? w.programma[gekozenDag].map(m => [...m]) : x); }, 'Gekopieerd');
  else if (d.eenheid) { eenheid = d.eenheid; tekenVerbruik(); }
  else if (d.maand) { gekozenMaand = +d.maand; tekenVerbruik(); }
  else if (d.tel) {
    const [k, r] = d.tel.split(':');
    if (k === 'gasprijs') { gasprijs = Math.max(.01, Math.round((gasprijs + r * .01) * 100) / 100); bewaar('gasprijs', gasprijs); return tekenInstellingen(); }
    pasAan(w => {
      if (k === 'wacht') w.opties.wacht = Math.min(120, Math.max(0, w.opties.wacht + r * 15));
      else if (k === 'max') w.opties.max = Math.min(25, Math.max(15, w.opties.max + r * STAP));
      else w.temps[k] = Math.min(w.opties.max, Math.max(VORSTVRIJ, w.temps[k] + r * STAP));
    });
  }
  else if (d.snel) {
    if (+d.snel === 1) { wens.hand = null; toestel.wens = wens; bewaar('wens', wens); toestel.herstart(); }
    toestel.zetSnelheid(+d.snel); tekenAlles(); if (+d.snel > 1) toon('nu');
  }
  else if (d.loop) {
    wens.personen.forEach((_, i) => toestel.beweeg(i, d.loop === 'thuis'));
    pasAan(w => w.personen.forEach(p => { p.stand = 'auto'; }));
    toon('nu');
  }
  else if ('beweging' in d) { toestel.onbekendeBeweging(); tekenAlles(); toon('nu'); }
  else if ('raam' in d) { toestel.raamOpen(); toon('nu'); }
  else if ('reset' in d) { sluit(); pasAan(w => Object.assign(w, standaardWens()), 'Alles staat terug zoals in het begin'); toestel.herstart(); toestel.zetSnelheid(1); tekenAlles(); }
  else if ('inladen' in d) $('bestand').click();
  else if ('wisverbruik' in d) { try { localStorage.removeItem('stook-verbruik'); } catch {} verbruik = null; meld('Cijfers gewist'); tekenInstellingen(); }
  else if ('ontkoppel' in d) { sluit(); verbinding = null; bewaar('verbinding', null); startToestel(); tekenAlles(); }
  else if (d.scherm) { if (d.scherm === scherm) scrollTo({ top: 0, behavior: zacht() }); else toon(d.scherm); }
});
/* Kom je vroeger terug uit vakantie, dan stopt de vakantiestand op dat uur. Annuleer je, dan krijgt hij zijn oude einde terug. */
const zetAankomst = om => pasAan(w => {
  w.aankomst = { om, vakantieTot: w.vakantie?.tot ?? null }; w.hand = null;
  if (w.vakantie && w.vakantie.van <= toestel.nu()) w.vakantie.tot = Math.min(w.vakantie.tot, om);
}, `Warm om ${klok(om)}`);
$('bron').onclick = () => { delete plekken.instellingen; toon('instellingen'); $('demodeel').scrollIntoView({ block: 'start' }); };

document.addEventListener('change', async e => {
  const d = e.target.dataset;
  if (d.tijd) {
    const [u, m] = e.target.value.split(':').map(Number);
    if (!e.target.value) return tekenProgramma();
    if (wens.programma[gekozenDag].some((x, i) => i !== +d.tijd && x[0] === u * 60 + m)) { meld('Er begint al een blok op dat uur.'); return tekenProgramma(); }
    wijzigDag(x => { x[d.tijd][0] = u * 60 + m; });
  }
  else if (d.naam) { const naam = e.target.value.trim(); if (naam) pasAan(w => { w.personen[d.naam].naam = naam; }, 'Naam bewaard'); else e.target.value = wens.personen[d.naam].naam; }
  else if (d.niveau) wijzigDag(x => { x[d.niveau][1] = e.target.value; });
  else if (d.optie) pasAan(w => { w.opties[d.optie] = e.target.checked; });
  else if (e.target.id === 'bestand' && e.target.files[0]) {
    try { verbruik = keurVerbruik(JSON.parse(await e.target.files[0].text())); bewaar('verbruik', verbruik); meld(`${verbruik.length} maanden ingeladen`); tekenInstellingen(); }
    catch { meld('Dat bestand klopt niet. Er zijn minstens 24 maanden nodig, zoals in verbruik.json.'); }
  }
});
$('graden').addEventListener('input', tekenBesparing);

document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset?.naam) e.target.blur(); });
document.addEventListener('submit', e => {
  e.preventDefault();
  const minuten = id => { const [u, m] = $(id).value.split(':').map(Number); return u * 60 + m; };
  if (e.target.id === 'thuisvorm') {
    const d = new Date(toestel.nu()), om = dag => +new Date(d.getFullYear(), d.getMonth(), d.getDate() + dag, 0, minuten('thuisom'));
    sluit(); zetAankomst(om(0) > toestel.nu() ? om(0) : om(1));
  }
  if (e.target.id === 'vragenvorm') {
    const a = { op: minuten('v-op'), weg: minuten('v-weg'), terug: minuten('v-terug'), slapen: minuten('v-slapen'), opWeekend: minuten('v-opw'), slapenWeekend: minuten('v-slapenw'), overdagThuis: $('v-thuis').checked };
    if (!a.overdagThuis && !(a.op < a.weg && a.weg < a.terug)) return meld('Opstaan, vertrekken en thuiskomen moeten na elkaar komen.');
    sluit(); pasAan(w => { w.programma = maakProgramma(a); w.hand = null; }, 'Je weekprogramma is klaar');
  }
  if (e.target.id === 'vakantievorm') {
    const dag = id => { const [j, m, d] = $(id).value.split('-').map(Number); return +new Date(j, m - 1, d); };
    const van = Math.max(dag('van'), Math.min(toestel.nu(), dag('van') + 24 * UUR)), tot = dag('terug');
    if (tot <= van) return meld('Je terugkomst moet na je vertrek liggen.');
    sluit(); pasAan(w => { w.vakantie = { van, tot }; w.hand = null; }, 'Vakantie ingesteld');
  }
  if (e.target.id === 'koppelen') {
    verbinding = { adres: $('adres').value.trim(), naam: $('gebruiker').value.trim(), wachtwoord: $('wachtwoord').value };
    bewaar('verbinding', verbinding); startToestel(); tekenAlles(); meld('Bezig met verbinden');
  }
});

function keurVerbruik(x) {
  if (!Array.isArray(x) || x.length < 24 || !x.every(r => /^\d{4}-(0[1-9]|1[0-2])$/.test(r[0]) && r[1] >= 0 && r[2] >= 0)) throw 0;
  return x.map(r => [r[0], +r[1], +r[2]]);
}

/* ---------- Schermen wisselen ---------- */
const SCHERMEN = { nu: 'Nu', programma: 'Programma', verbruik: 'Verbruik', instellingen: 'Instellingen' };
/* "replace" in plaats van gewoon wisselen: anders loop je met een veeg vanaf de rand terug door alle schermen. */
function toon(naam) {
  if (location.hash.slice(1) === naam) return wissel();
  location.replace('#' + naam);
  wissel();
}
function wissel() {
  const n = location.hash.slice(1), vorig = scherm;
  scherm = SCHERMEN[n] ? n : 'nu';
  if (vorig !== scherm) plekken[vorig] = scrollY;
  for (const k in SCHERMEN) $('scherm-' + k).hidden = k !== scherm;
  werkBij($('menu'), Object.entries(SCHERMEN).map(([k, t]) => `<button data-scherm="${k}" ${k === scherm ? 'aria-current="page"' : ''}>${icoon(k)}${t}</button>`).join(''));
  tekenAlles();
  if (vorig !== scherm) scrollTo(0, plekken[scherm] || 0);
}
function tekenAlles() {
  tekenNu.minuut = null;                          // grafieken ook opnieuw
  tekenSchaal(); tekenVoorstel(); tekenNu(); tekenProgramma(); tekenVerbruik(); tekenInstellingen();
}

let opgestart = false;                            // bij het openen stijgt de vloeistof nog een klein stukje tot haar plek
startToestel();
addEventListener('hashchange', () => { if ((SCHERMEN[location.hash.slice(1)] ? location.hash.slice(1) : 'nu') !== scherm) wissel(); });
addEventListener('resize', () => { tekenNu.minuut = null; tekenNu(); tekenVerbruik(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) toestel.tik(); });
setInterval(() => { if (!document.hidden) toestel.tik(); }, 1000);
wissel();
requestAnimationFrame(() => requestAnimationFrame(() => { opgestart = true; tekenNu(); }));
document.fonts?.ready.then(() => { tekenNu.minuut = null; tekenNu(); });

// Bewaar de app op je telefoon, zodat ze ook zonder internet opent (werkt niet in de voorvertoning).
if (!inVoorbeeld && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// Staat er een verbruik.json naast de app? Dan gebruiken we die.
if (!verbruik) fetch('verbruik.json').then(r => r.ok ? r.json() : null).then(x => { if (x) { verbruik = keurVerbruik(x); tekenVerbruik(); } }).catch(() => {});
