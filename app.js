/* app.js: tekent de schermen en reageert op je vingers.
   De regels staan in logica.js, de verbinding met het toestel in toestel.js. */

const $ = id => document.getElementById(id);
const veilig = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);   // tekst nooit als code laten lezen
const graad = (t, n = 1) => t.toFixed(n).replace('.', ',') + '°';
const getal = (x, n = 0) => x.toLocaleString('nl-BE', { minimumFractionDigits: n, maximumFractionDigits: n });
const hoofdletter = s => s[0].toUpperCase() + s.slice(1);
const klok = ms => new Date(ms).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
const minNaarTijd = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dagVan = ms => (new Date(ms).getDay() + 6) % 7;

/* ---------- Wat er onthouden wordt op je telefoon ---------- */
const bewaar = (k, v) => { try { localStorage.setItem('stook-' + k, JSON.stringify(v)); } catch {} };
const haal = k => { try { return JSON.parse(localStorage.getItem('stook-' + k)); } catch { return null; } };

const VERSIE = '30 december 2026, 13:35';              // staat onderaan bij Instellingen

let wens = keurWens({ gasprijs: haal('gasprijs'), ...haal('wens') });
let verbinding = haal('verbinding');            // { adres, naam, wachtwoord } of null = nog geen code
if (verbinding && BROKER.adres) Object.assign(verbinding, BROKER);
let verbruik = haal('verbruik');                // [["2026-11", kWh, euro], ...]
let eenheid = 'kwh', gekozenMaand = null, gekozenDag = dagVan(Date.now()), scherm = 'nu';
let toestel;
let gas = haal('gas') || {};                    // { '2026-12-30': 1230 }: liter per dag uit de kelder, zie gas.js
let gasNieuw = haal('gasnieuw'), gasGestuurd = 0;    // nog niet doorgegeven aan je andere toestellen
let buiten = haal('buiten');                    // { t, tijd, naam } van het KMI, zie weer.js
let uitzicht = haal('uitzicht');                // 'light', 'dark' of null = volgt je iPhone

/* In de voorvertoning op claude.ai mag een pagina niet met een broker praten. */
const inVoorbeeld = !!window.claude || /claude/.test(location.hostname);

/* Vraag je iPhone om de instellingen nooit zelf op te ruimen (alleen als de app op je beginscherm staat). */
if (navigator.standalone) navigator.storage?.persist?.().catch(() => {});

function startToestel() {
  const oud = toestel; toestel = null; oud?.stop();
  if (verbinding && !inVoorbeeld) {
    let toen = '';
    let dit;
    dit = toestel = new MqttToestel(wens, () => {
      if (!dit || toestel !== dit) return;       // nieuws van een vorige verbinding telt niet meer
      const nu = [toestel.verbonden, toestel.fout, toestel.online, toestel.demo].join();
      if (nu !== toen) { toen = nu; bijVerbinding(); }
      tekenNu();
    }, verbinding, nieuw => {
      if (toestel !== dit) return;
      wens = nieuw; bewaar('wens', wens);
      if (!$('blad').open && !tikt()) tekenAlles();
    }, haal('esp'), () => bewaar('esp', true), m => { if (toestel === dit) zetBuiten(keurBuiten(m)); },
      g => { if (toestel === dit) kreegGas(g); });
  } else toestel = new DemoToestel(wens, tekenNu);
}

/* ---------- Het slot ----------
   De code zelf staat nergens in deze bestanden: de broker kijkt na of ze klopt. Zonder juiste code krijgt
   een toestel dus geen instellingen te zien en kan het niets aanpassen, ook niet als iemand dit scherm omzeilt. */
const MIN_CODE = 10;
const opSlot = () => !$('slot').hidden;
function zetSlot(dicht, tekst = '') {
  $('slot').hidden = !dicht; document.body.classList.toggle('opslot', dicht);
  $('slotfout').textContent = tekst; $('slotknop').disabled = false;
}
function bijVerbinding() {
  if (toestel.geweigerd) {                       // foute code, of je hebt ze intussen veranderd bij EMQX
    verbinding = null; bewaar('verbinding', null);
    if (BROKER.adres) zetSlot(true, opSlot() ? toestel.fout : 'Je code is veranderd. Geef de nieuwe in.'); else startToestel();
  } else if (opSlot() && toestel.verbonden) {
    bewaar('verbinding', verbinding); $('code').value = ''; zetSlot(false); wissel();
  } else if (opSlot() && toestel.fout) zetSlot(true, toestel.fout);
  if (!tikt()) tekenInstellingen();
}

/* Ben je iets aan het intypen? Dan hertekenen we dat scherm niet, anders ben je het kwijt. */
const tikt = () => /INPUT|SELECT/.test(document.activeElement?.tagName) && !!document.activeElement.closest('form');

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
  onderweg: '<path d="M4 11.5L12 5l8 6.5M6.5 10v9h11v-9"/><path d="M10 19v-5h4v5"/>',
  weg: '<path d="M4 12h12M11 7l5 5-5 5M20 4v16"/>',
  slaap: '<path d="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z"/>',
  vakantie: '<rect x="4" y="8" width="16" height="12" rx="2.5"/><path d="M9 8V5h6v3M9 8v12M15 8v12"/>',
  nu: '<path d="M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0z"/>',
  programma: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  verbruik: '<path d="M5 20v-6M12 20V5M19 20v-9"/>',
  instellingen: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="3"/><circle cx="8" cy="16" r="3"/>'
};
const icoon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICOON[n]}</svg>`;

/* ================= Scherm 1: Nu ================= */
const LAAG = 11;                                  // onderkant van het kleurvlak in graden
const hoogst = () => wens.opties.max + 0.5;       // bovenkant: net boven je maximum
const hoogte = t => Math.max(0, Math.min(1, (t - LAAG) / (hoogst() - LAAG)));   // 0 = onderaan, 1 = bovenaan
let sleep = null;                                // temperatuur terwijl je sleept

/* Een streepje per halve graad, een langer per hele graad, een cijfer om de twee graden. */
function tekenMeetlat() {
  let html = '';
  for (let t = LAAG + 1; t <= wens.opties.max; t += STAP) {
    const y = `style="bottom:${hoogte(t) * 100}%"`;
    html += `<i ${t % 1 ? '' : 'class="heel"'} ${y}></i>` + (t % 2 ? '' : `<span data-t="${t}" ${y}>${t}</span>`);
  }
  $('meetlat').innerHTML = html;
}

const meting = () => ({ t: toestel.status.t ?? 18, opwarm: toestel.status.opwarm, afkoel: toestel.status.afkoel, raamTot: toestel.status.raamTot, reden: toestel.status.reden, sensor: toestel.status.sensor });

function kleurVoor(r) {
  if (r.reden === 'weg' || r.reden === 'vakantie' || r.reden === 'raam') return 'weg';
  return r.doel >= wens.temps.comfort ? 'comfort' : r.doel >= wens.temps.zuinig ? 'zuinig' : 'slaap';
}

function waaromTekst(r, nu) {
  const wanneer = ms => (dagVan(ms) === dagVan(nu) && ms - nu < 24 * UUR ? '' : DAGEN[dagVan(ms)] + ' ') + klok(ms);
  if (r.reden === 'onderweg') {
    if (nu >= r.aankomst.om) return `Warm voor je thuiskomst. Straks neemt je programma het over.`;
    const dan = Math.min(r.doel, meting().t + meting().opwarm * (r.aankomst.om - nu) / UUR);
    return `Warmt op voor je thuiskomst om ${wanneer(r.aankomst.om)}.` + (dan < r.doel - 0.3 ? ` Dan is het ongeveer ${graad(rondStap(dan))}.` : '');
  }
  if (r.aankomst && nu < r.aankomst.om && r.doel < wens.temps.comfort) return `Je bent thuis om ${wanneer(r.aankomst.om)}. Rond ${wanneer(Math.floor(r.aankomst.start / (5 * MINUUT)) * 5 * MINUUT)} begint het op te warmen.`;
  if (!r.wie.aantal && r.wie.zaktOm > nu && r.reden !== 'vakantie') return `Iedereen is weg. Blijft dat zo, dan zakt het om ${wanneer(r.wie.zaktOm)} naar ${graad(wens.temps.weg)}.`;
  const v = r.programma.volgend, tot = r.tot ? wanneer(r.tot) : null;
  switch (r.reden) {
    case 'raam': return `Er staat waarschijnlijk een raam open. De verwarming pauzeert tot ${tot}.`;
    case 'slaap': return `Slaapstand${tot ? ` tot ${tot}` : ''}. Welterusten.`;
    case 'hand': return tot ? `Zelf ingesteld op ${graad(r.doel)}, tot ${tot}.` : `Zelf ingesteld op ${graad(r.doel)}, tot je het wijzigt.`;
    case 'vakantie': return `Vakantiestand tot ${new Date(r.tot).toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long' })}.`;
    case 'weg': return r.lang ? `Al meer dan een dag niemand thuis. Het blijft op ${graad(r.doel)}.` : `Niemand thuis sinds ${wanneer(r.wie.leegSinds)}. Het blijft ${graad(r.doel)} tot er iemand terug is.`;
    case 'voorverwarmen': return `Warmt al op, zodat het om ${tot} ${graad(r.doel)} is.`;
    case 'uitloop': return `Stopt al met stoken, want om ${tot} begint ${NIVEAUS[r.programma.volgend.niveau]}. De kamer blijft nog even warm.`;
    default: return `${NIVEAUS[r.programma.niveau]} volgens je programma.` + (v ? ` Om ${wanneer(v.start)} wordt het ${graad(Math.min(wens.opties.max, wens.temps[v.niveau]))}.` : '');
  }
}

/* Hoelang nog? Uit de opwarmsnelheid van je kamer, afgerond op 5 minuten. */
function statusTekst(t, doel, nu) {
  if (t > doel + 0.4) return `Koelt af naar ${graad(doel)}`;
  if (t >= doel - 0.2) return 'Op temperatuur';
  const min = (doel - t) / Math.max(0.3, toestel.status.opwarm) * 60;
  if (min < 10) return `Bijna ${graad(doel)}`;
  if (min > 120) return `Warmt op, nog meer dan 2 uur`;
  return `Rond ${klok(Math.round((nu + min * MINUUT) / (5 * MINUUT)) * 5 * MINUUT)} is het ${graad(doel)}`;
}

let vorigeKnoppen = '';
function tekenNu() {
  const s = toestel.status, nu = toestel.nu(), r = bepaalDoel(wens, nu, meting()), doel = sleep ?? r.doel;
  const demo = toestel.demo;
  const staat = !toestel.verbonden ? 'Verbinden…' : demo ? (toestel.snelheid > 1 ? `Demo, ${klok(nu)}` : 'Demo') : toestel.online ? 'Verbonden' : 'ESP offline';
  $('bron').textContent = staat + (versBuiten() ? `, buiten ${graad(buiten.t, 0)}` : '');
  if (scherm !== 'nu') return;

  $('kamer').textContent = s.t === null ? '--' : graad(s.t);
  let bij = 'Wachten op de eerste meting';
  if (s.t !== null) {
    bij = statusTekst(s.t, doel, nu);
    if (!demo && nu - s.tijd > 15 * MINUUT) bij = `Laatste meting om ${klok(s.tijd)}`;
    else if (!demo && s.rev !== wens.rev) bij = 'Wordt doorgestuurd naar je thermostaat';
  }
  $('bijkamer').textContent = bij;
  const kleur = kleurVoor({ ...r, doel });
  $('veld').style.setProperty('--accent', `var(--${kleur})`);
  $('veld').style.setProperty('--tint', `var(--${kleur}-z)`);
  $('veld').style.setProperty('--p', hoogte(doel));            // hoogte van de lijn: ingesteld
  $('veld').style.setProperty('--n', hoogte(s.t ?? LAAG));     // hoogte van het vlak: nu in huis
  $('veld').classList.toggle('kouder', s.t !== null && doel < s.t - 0.4);   // koelt af: bijschriften wisselen van kant
  $('tagnu').hidden = s.t === null;
  $('doeltekst').textContent = graad(doel);
  // Cijfer op de meetlat even weg als de knop erop staat
  for (const c of $('meetlat').querySelectorAll('span')) c.style.opacity = Math.abs(c.dataset.t - doel) < 0.75 ? 0 : 1;
  for (const [k, v] of Object.entries({ valuenow: doel, valuemin: VORSTVRIJ, valuemax: wens.opties.max, valuetext: `${getal(doel, 1)} graden` })) $('doel').setAttribute('aria-' + k, v);

  const tekst = waaromTekst(r, nu);
  if ($('waarom').textContent !== tekst) $('waarom').textContent = tekst;
  const knoppen = r.reden === 'raam' ? ['raamdicht:Raam is dicht'] : wens.hand ? ['programma:Terug naar programma', ...(r.reden === 'hand' ? ['hoelang:Hoelang?'] : [])]
    : r.aankomst && nu < r.aankomst.om ? ['onderweg:Thuiskomst annuleren'] : r.reden === 'vakantie' ? ['vakantiestop:Vakantie stoppen'] : r.reden === 'weg' ? ['thuis:Ik ben thuis'] : [];
  const html = knoppen.map(k => { const [a, t] = k.split(':'); return `<button class="knop" data-doe="${a}">${t}</button>`; }).join('');
  if (html !== vorigeKnoppen) $('waaromknoppen').innerHTML = vorigeKnoppen = html;

  tekenWie(r.wie, nu);

  // Verlopen slaapstand of bijsturing opruimen, zodat de knop vanzelf weer uit gaat.
  if (wens.hand?.tot && wens.hand.tot <= nu) { wens.hand = null; if (demo) bewaar('wens', wens); tekenActies(); }
  if (wens.aankomst && nu >= aankomstEind(wens)) { wens.aankomst = null; if (demo) bewaar('wens', wens); tekenActies(); }
  if (Math.floor(nu / MINUUT) !== tekenNu.minuut || s.dag.length !== tekenNu.punten) {
    tekenNu.minuut = Math.floor(nu / MINUUT); tekenNu.punten = s.dag.length;
    tekenVocht(); tekenDag();
  }
}

function tekenActies() {
  const h = wens.hand?.soort;
  const lijst = [['onderweg', 'Onderweg', 'comfort', !!wens.aankomst], ['weg', 'Weg', 'weg', !wieNu().aantal],
    ['slaap', 'Slapen', 'slaap', h === 'slaap'], ['vakantie', 'Vakantie', 'zuinig', !!wens.vakantie]];
  $('acties').innerHTML = lijst.map(([a, t, k, aan]) => `<button data-doe="${a}" aria-pressed="${aan}" style="--k:var(--${k});--kz:var(--${k}-z)"><span>${icoon(a)}</span>${t}</button>`).join('');
}

/* Een voorstel verschijnt pas als je drie keer dezelfde kant uit bijstuurde. */
function tekenVoorstel() {
  const v = voorstel(wens, toestel.nu());
  $('voorstel').hidden = !v;
  if (!v) return;
  $('voorstel').innerHTML = `<p>Je zette ${NIVEAUS[v.niveau]} de laatste weken ${v.keren} keer ${v.kant > 0 ? 'warmer' : 'kouder'}. Voortaan ${graad(v.temp)} in plaats van ${graad(wens.temps[v.niveau])}?</p>
    <div class="rij midden"><button class="knop" data-voorstel="ja">Ja, doe maar</button><button class="knop" data-voorstel="nee">Nee, laat zo</button></div>`;
}

/* ---------- Wie is thuis ---------- */
const wieNu = () => wieIsThuis(wens, toestel.nu(), toestel.status.sensor);
const sinds = (ms, nu) => (nu - ms < 20 * UUR ? klok(ms) : `${DAGEN[dagVan(ms)]} ${klok(ms)}`);

let vorigeWie = '';
function tekenWie(wie, nu) {
  const { personen, bezoek, onbekend, aantal } = wie;
  const sleutel = JSON.stringify([personen, bezoek, onbekend, onbekend && wie.beweging]);
  if (sleutel === vorigeWie) return;             // niets veranderd: laat het scherm met rust
  vorigeWie = sleutel;
  const hoofd = (letter, thuis) => `<span class="hoofd ${thuis ? 'thuis' : ''}" aria-hidden="true">${veilig(letter)}</span>`;
  const extra = bezoek || (onbekend ? 1 : 0);
  $('wiekop').innerHTML = personen.map(p => hoofd(p.naam[0].toUpperCase(), p.thuis)).join('') + (extra ? hoofd('+' + extra, true) : '');
  const zin = aantal === 0 ? 'Niemand thuis' : aantal === 1 ? 'Eén persoon thuis' : `${aantal} mensen thuis`;
  $('wiekop').setAttribute('aria-label', zin);
  $('wietitel').textContent = zin;
  const uitleg = p => p.bron === 'geen' ? 'Nog geen sensor, dus telt als thuis'
    : p.bron === 'zelf' ? `Zelf op ${p.thuis ? 'thuis' : 'weg'} gezet om ${sinds(p.sinds, nu)}` : `${p.thuis ? 'Thuis' : 'Weg'} sinds ${sinds(p.sinds, nu)}`;
  $('personen').innerHTML = personen.map((p, i) => `<button class="persoon" data-persoon="${i}">${hoofd(p.naam[0].toUpperCase(), p.thuis)}<span>${veilig(p.naam)}<small>${uitleg(p)}</small></span>${icoon('meer')}</button>`).join('')
    + (onbekend ? `<div class="persoon">${hoofd('?', true)}<span>Iemand anders<small>Beweging gezien om ${sinds(wie.beweging, nu)}</small></span></div>` : '')
    + `<div class="persoon">${hoofd('+', bezoek)}<span>Bezoek<small>${bezoek ? 'Telt mee tot 6 uur' : 'Geef gasten zelf in'}</small></span>
      <div class="teller"><button data-bezoek="-1" aria-label="Eén gast minder">−</button><b>${bezoek}</b><button data-bezoek="1" aria-label="Eén gast meer">+</button></div></div>`;
}
/* Iedereen weer thuis: laat de sensor beslissen, tenzij die denkt dat je weg bent. */
const terugThuis = w => w.personen.forEach((p, i) => {
  const s = toestel.status.sensor?.personen?.[i];
  p.stand = s && !s.thuis ? 'thuis' : 'auto'; p.sinds = toestel.nu();
});
$('wiekop').onclick = () => $('wietitel').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });

function tekenVocht() {
  const v = toestel.status.rv;
  $('vochtpunt').hidden = v === null;
  $('vochtgetal').textContent = v === null ? '--' : `${getal(v)}%`;
  if (v === null) { $('vochttekst').textContent = 'Nog geen meting.'; return; }
  $('vochtpunt').style.left = Math.max(4, Math.min(96, (v - 30) / 50 * 100)) + '%';
  const raad = v < 40 ? 'Aan de droge kant.' : v <= 60 ? 'Dat zit goed.' : v <= 70 ? 'Vochtig. Verlucht vijf à tien minuten met de ramen wijd open.' : 'Te vochtig, zo krijgt schimmel een kans. Verlucht nu, en laat het niet kouder dan 15° worden.';
  $('vochttekst').textContent = `Luchtvochtigheid. ${raad}`;
}

let dagMoment = Infinity;                         // moment dat je aantikte in de daggrafiek
function tekenDag() {
  const svg = $('daggrafiek'), B = svg.clientWidth, H = 180, nu = toestel.nu(), van = nu - 24 * UUR;
  const p = toestel.status.dag.filter(x => x[0] >= van);
  if (!B || p.length < 2) { svg.innerHTML = ''; $('daguitleg').textContent = 'De grafiek verschijnt zodra er metingen zijn.'; return; }
  const gekozen = p.find(q => q[0] >= dagMoment) || null;
  $('daguitleg').textContent = gekozen ? `${klok(gekozen[0])}: ${graad(gekozen[1])} in huis, ${graad(gekozen[2])} ingesteld.` : 'Vlak: gemeten in huis. Lijn: ingesteld. Tik op de grafiek om een moment te bekijken.';
  const alle = p.flatMap(x => [x[1], x[2]]), lo = Math.floor(Math.min(...alle) - 1), hi = Math.ceil(Math.max(...alle) + .5);
  const x = t => (t - van) / (24 * UUR) * (B - 34), y = t => 8 + (hi - t) / (hi - lo) * (H - 34);
  // Zelfde beeldtaal als bovenaan: het vlak is gemeten, de lijn is ingesteld.
  const vlak = `M${x(p[0][0]).toFixed(1)},${H - 26}` + p.map(q => `L${x(q[0]).toFixed(1)},${y(q[1]).toFixed(1)}`).join('') + `V${H - 26}Z`;
  const lijn = p.map((q, i) => (i ? 'V' : `M${x(q[0]).toFixed(1)},`) + y(q[2]).toFixed(1) + `H${x(p[i + 1]?.[0] ?? nu).toFixed(1)}`).join('');
  let uren = '';
  const d = new Date(van);
  for (let i = 1; i <= 24; i++) {
    const t = +new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + i);
    if (new Date(t).getHours() % 6 === 0 && x(t) > 12 && x(t) < B - 50) uren += `<text x="${x(t)}" y="${H - 6}" text-anchor="middle">${klok(t)}</text>`;
  }
  let schaal = ''; const stap = hi - lo > 6 ? 2 : 1;
  for (let t = lo + 1; t < hi; t += stap) schaal += `<text x="${B}" y="${y(t) + 4}" text-anchor="end">${t}°</text>`;
  const merk = gekozen ? `<path d="M${x(gekozen[0])},8V${H - 26}" stroke="var(--inkt)"/><circle cx="${x(gekozen[0])}" cy="${y(gekozen[1])}" r="4" fill="var(--inkt)"/>` : '';
  svg.innerHTML = `<path d="${vlak}" fill="var(--comfort-z)"/><path d="${lijn}" stroke="var(--comfort)" stroke-width="1.5"/>${merk}${uren}${schaal}`;
}

const kiesMoment = e => {
  if (e.type === 'pointermove' && !e.buttons && e.pointerType !== 'mouse') return;
  const vak = $('daggrafiek').getBoundingClientRect(), nu = toestel.nu();
  dagMoment = nu - 24 * UUR + Math.max(0, Math.min(1, (e.clientX - vak.left) / (vak.width - 34))) * 24 * UUR - 5 * MINUUT;
  tekenDag();
};
$('daggrafiek').addEventListener('pointerdown', kiesMoment);
$('daggrafiek').addEventListener('pointermove', kiesMoment);
$('daggrafiek').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { dagMoment = Infinity; tekenDag(); } });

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
  const perGraad = $('meetlat').clientHeight / (hoogst() - LAAG);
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
function toonBlad(titel, uitleg, html) {
  $('blad').innerHTML = `<h2 id="bladtitel">${titel}</h2><p>${uitleg}</p>${html}<button class="keus stil" data-doe="sluit">Annuleren</button>`;
  $('blad').showModal();
}
const sluit = () => $('blad').open && $('blad').close();
$('blad').addEventListener('click', e => { if (e.target === $('blad')) sluit(); });

const ACTIES = {
  sluit,
  onderweg() {
    if (wens.aankomst) return pasAan(w => { if (w.vakantie && w.aankomst.vakantieTot) w.vakantie.tot = w.aankomst.vakantieTot; w.aankomst = null; }, 'Thuiskomst geannuleerd');
    toonBlad('Onderweg naar huis', `Hoe laat ben je er? De verwarming begint op tijd, zodat het dan ${graad(wens.temps.comfort)} is.`,
      `<div class="lijst">${[[30, 'Over 30 minuten'], [60, 'Over 1 uur'], [120, 'Over 2 uur']].map(([m, t]) => `<button class="keus" data-thuis="${m}">${t}</button>`).join('')}</div>
       <form id="thuisvorm"><label for="thuisom">Of kies een uur</label><input class="veldinvoer" type="time" id="thuisom" value="${klok(toestel.nu() + 3 * UUR)}" required><button class="knop vol">Op tijd warm</button></form>`);
  },
  vragen() {
    const uur = (id, tekst, v) => `<div><label for="${id}">${tekst}</label><input class="veldinvoer" type="time" id="${id}" value="${v}" required></div>`;
    toonBlad('Hoe ziet je dag eruit?', 'Dit vervangt je huidige weekprogramma.',
      `<form id="vragenvorm"><fieldset><legend>Werkdagen</legend>${uur('v-op', 'Opstaan', '06:30')}${uur('v-weg', 'Vertrekken', '08:00')}${uur('v-terug', 'Thuiskomen', '16:30')}${uur('v-slapen', 'Slapen', '22:00')}</fieldset>
       <label class="instel"><span>Overdag is er meestal iemand thuis</span><input class="schakel" type="checkbox" id="v-thuis"></label>
       <fieldset><legend>Weekend</legend>${uur('v-opw', 'Opstaan', '08:00')}${uur('v-slapenw', 'Slapen', '22:30')}</fieldset><button class="knop vol">Programma maken</button></form>`);
  },
  slaap() {
    if (wens.hand?.soort === 'slaap') return ACTIES.programma();
    const v = programmaNu(wens, toestel.nu()).volgendComfort;
    pasAan(w => { w.hand = { temp: w.temps.slaap, tot: v?.start ?? null, soort: 'slaap', sinds: toestel.nu() }; }, 'Slaapstand aan');
  },
  weg() {
    const weg = wieNu().aantal > 0, nu = toestel.nu();
    pasAan(w => {
      if (weg) { w.personen.forEach(p => { p.stand = 'weg'; p.sinds = nu; }); w.bezoek = null; w.aankomst = null; } else terugThuis(w);
      w.hand = null;
    }, weg ? 'Iedereen weg' : 'Welkom thuis');
  },
  thuis() { pasAan(w => { w.personen[0].stand = 'thuis'; w.personen[0].sinds = toestel.nu(); w.hand = null; }, 'Welkom thuis'); },
  programma() { pasAan(w => { w.hand = null; }, 'Terug naar je programma'); },
  raamdicht() { pasAan(w => { w.raamDicht = toestel.nu(); }, 'Verwarming gaat verder'); },
  hoelang() {
    const v = programmaNu(wens, toestel.nu()).volgend;
    const o = [...(v ? [['blok', `Tot het volgende blok (${klok(v.start)})`]] : []), ['1', '1 uur'], ['3', '3 uur'], ['nooit', 'Tot ik het wijzig']];
    toonBlad('Hoelang?', `Hoelang wil je ${graad(wens.hand.temp)} houden?`, `<div class="lijst">${o.map(([k, t]) => `<button class="keus" data-duur="${k}">${t}</button>`).join('')}</div>`);
  },
  persoon(i) {
    const p = wens.personen[i], s = toestel.status.sensor?.personen?.[i], auto = p.stand === 'auto' || (s && s.sinds > p.sinds);
    const o = [['auto', 'Automatisch', auto], ['thuis', 'Thuis', !auto && p.stand === 'thuis'], ['weg', 'Weg', !auto && p.stand === 'weg']];
    toonBlad(veilig(p.naam), 'Automatisch volgt de sensor. Kies je zelf, dan geldt dat tot de sensor iets nieuws merkt.',
      `<div class="lijst">${o.map(([k, t, aan]) => `<button class="keus" data-stand="${i}:${k}" aria-pressed="${!!aan}">${t}</button>`).join('')}</div>`);
  },
  vakantiestop() { pasAan(w => { w.vakantie = null; }, 'Vakantie gestopt'); },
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
  $('programmazin').textContent = `Comfort is ${graad(t.comfort)}, Zuinig ${graad(t.zuinig)} en Slapen ${graad(t.slaap)}. Tik op een dag om de uren te wijzigen.`;
  $('week').innerHTML = DAGEN.map((d, i) => `<button data-dag="${i}" aria-pressed="${i === gekozenDag}" aria-label="${d}">${d.slice(0, 2)}<span class="balk">${
    blokken(i).map(b => `<i style="left:${b.start / 14.4}%;width:${(b.eind - b.start) / 14.4}%;background:var(--${b.n}-b)"></i>`).join('')}</span></button>`).join('')
    + '<div class="uren"><span>0 u</span><span>6 u</span><span>12 u</span><span>18 u</span><span>24 u</span></div>';
  const dag = DAGEN[gekozenDag];
  $('dagnaam').textContent = hoofdletter(dag);
  $('momenten').innerHTML = wens.programma[gekozenDag].map(([m, n], i) => `<div class="moment">
      <input type="time" id="tijd${i}" data-tijd="${i}" value="${minNaarTijd(m)}" aria-label="Beginuur" required><i style="--k:var(--${n})" aria-hidden="true"></i>
      <select id="niveau${i}" data-niveau="${i}" aria-label="Niveau">${Object.entries(NIVEAUS).map(([k, naam]) => `<option value="${k}"${k === n ? ' selected' : ''}>${naam}, ${graad(t[k])}</option>`).join('')}</select>
      <button data-wis="${i}" aria-label="Blok van ${minNaarTijd(m)} verwijderen">×</button></div>`).join('')
    || '<p class="klein">Geen blokken. Het laatste niveau van de dag ervoor loopt gewoon door.</p>';
  const groep = gekozenDag < 5 ? 'werkdagen' : 'weekend';
  $('dagknoppen').innerHTML = `<button class="knop" data-plus>Blok toevoegen</button><button class="knop" data-kopie="groep">Kopieer naar ${groep}</button><button class="knop" data-kopie="alle">Kopieer naar alle dagen</button>`;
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
  tekenGasmeting();
  const { eigen, rijen } = gasdata(), nieuw = rijen.slice(-12), oud = rijen.slice(-24, -12), kol = eenheid === 'kwh' ? 1 : 2;
  const som = r => r.reduce((t, x) => t + x[1], 0), verschil = (a, b) => Math.round((a / b - 1) * 100);
  const pct = verschil(som(nieuw), som(oud)), meer = p => (p === 0 ? 'evenveel' : `${Math.abs(p)}% ${p > 0 ? 'meer' : 'minder'}`);
  $('verbruikkop').textContent = `Dit jaar ${meer(pct)} gas ${pct === 0 ? 'als' : 'dan'} vorig jaar`;
  $('verbruikzin').textContent = (eigen ? '' : 'Voorbeeldcijfers. Laad je eigen cijfers in via Instellingen. ')
    + `${getal(som(nieuw))} kWh in de laatste twaalf maanden, tegenover ${getal(som(oud))} kWh ervoor.`;
  tekenWeer(eigen, nieuw, oud, verschil, meer);
  $('eenheid').innerHTML = [['kwh', 'kWh'], ['euro', 'Euro']].map(([k, t]) => `<button data-eenheid="${k}" aria-pressed="${k === eenheid}">${t}</button>`).join('');

  const svg = $('gasgrafiek'), B = svg.clientWidth, H = 240, top = Math.max(...nieuw.concat(oud).map(r => r[kol]));
  const w = B / 12, y = v => 24 + (1 - v / top) * (H - 50), kies = gekozenMaand ?? 11;
  svg.innerHTML = nieuw.map((r, i) => {
    const o = oud[i], h = v => H - 26 - y(v);
    return `<g data-maand="${i}"><rect x="${i * w}" y="0" width="${w}" height="${H}" fill="transparent"/>
      <rect x="${i * w + w / 2 - 8}" y="${y(o[kol])}" width="7" height="${h(o[kol])}" rx="2" fill="var(--rand)"/>
      <rect x="${i * w + w / 2 + 1}" y="${y(r[kol])}" width="7" height="${h(r[kol])}" rx="2" fill="var(--comfort${i === kies ? '' : '-b'})"/>
      <text x="${i * w + w / 2}" y="${H - 6}" text-anchor="middle" ${i === kies ? 'style="fill:var(--inkt);font-weight:600"' : ''}>${MAAND[+r[0].slice(5) - 1][0]}</text></g>`;
  }).join('');
  const f = r => eenheid === 'kwh' ? `${getal(r[1])} kWh` : `€ ${getal(r[2], 2)}`;
  $('gaslezen').textContent = `${hoofdletter(maandnaam(nieuw[kies][0]))}: ${f(nieuw[kies])}. Een jaar eerder (grijze staaf): ${f(oud[kies])}.` + (eenheid === 'euro' ? ' Alleen de gasprijs zelf, zonder netkosten en heffingen.' : ' Tik op een maand om te vergelijken.') + (eigen ? ' De verdeling per maand is een schatting: je meter wordt maar één keer per jaar afgelezen.' : '');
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
  $('weerkop').textContent = Math.abs(echt) < 5 ? 'Het lag aan het weer' : 'Het lag niet aan het weer';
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
  $('bedrag').textContent = `Zo'n € ${getal(kwh * wens.gasprijs)} per jaar`;
  $('bedraguitleg').textContent = `Dat is ${getal(Math.round(kwh / 10) * 10)} kWh minder, met de vuistregel van 7% per graad en een gasprijs van € ${getal(wens.gasprijs, 2)} per kWh. De graad moet dan wel het hele etmaal lager staan: alleen 's nachts lager levert minder op.`;
}

/* ================= Scherm 4: Instellingen ================= */
function tekenInstellingen() {
  const o = wens.opties;
  const teller = (k, naam, uitleg, v, tekst) => `<div class="instel"><div>${naam}${uitleg ? `<small>${uitleg}</small>` : ''}</div><div class="teller"><button data-tel="${k}:-1" aria-label="${naam} lager">−</button><b>${tekst ?? graad(v)}</b><button data-tel="${k}:1" aria-label="${naam} hoger">+</button></div></div>`;
  const schakel = (k, naam, uitleg) => `<label class="instel"><span>${naam}<small>${uitleg}</small></span><input class="schakel" type="checkbox" id="optie-${k}" data-optie="${k}" ${o[k] ? 'checked' : ''}></label>`;
  $('scherm-instellingen').innerHTML = `
    <h1 class="titel">Instellingen</h1>
    <h2>Temperaturen</h2>
    ${teller('comfort', 'Comfort', 'Als je thuis en wakker bent', wens.temps.comfort)}
    ${teller('zuinig', 'Zuinig', 'Overdag, als het minder mag', wens.temps.zuinig)}
    ${teller('slaap', 'Slapen', '', wens.temps.slaap)}
    ${teller('weg', 'Iedereen weg', '', wens.temps.weg)}
    ${teller('vakantie', 'Vakantie', '', wens.temps.vakantie)}
    ${teller('max', 'Maximum', 'Hoger kan niemand zetten', o.max)}
    <h2>Slim verwarmen</h2>
    ${schakel('voorverwarmen', 'Op tijd warm', 'Begint vroeger, zodat het warm is op het uur in je programma')}
    ${schakel('uitloop', 'Vroeger stoppen', 'Stopt tot 45 minuten voor het koeler mag, want de radiatoren zijn dan nog warm')}
    ${schakel('raam', 'Open raam merken', 'Pauzeert 30 minuten als de temperatuur plots zakt')}
    <h2>Aanwezigheid</h2>
    ${teller('wacht', 'Wachten voor het zakt', 'Zo koelt het niet af als je even naar de winkel gaat', 0, `${o.wacht} min`)}
    <form id="namen">${wens.personen.map((p, i) => `<label for="naam${i}">Naam ${i + 1}</label><input class="veldinvoer" id="naam${i}" maxlength="16" value="${veilig(p.naam)}" required>`).join('')}<button class="knop">Namen bewaren</button></form>
    <h2>Uitzicht</h2>
    <div class="keuze uitzicht">${[['', 'Zoals iPhone'], ['light', 'Licht'], ['dark', 'Donker']].map(([k, t]) => `<button data-uitzicht="${k}" aria-pressed="${k === (uitzicht || '')}">${t}</button>`).join('')}</div>
    <h2>Buitentemperatuur</h2>
    <p>${versBuiten() ? `${graad(buiten.t)} om ${klok(buiten.tijd)}` : inVoorbeeld ? 'Niet beschikbaar in deze voorvertoning.' : 'Nu geen verse meting. De app probeert het elke minuut opnieuw.'}</p>
    <p class="klein">${versBuiten() ? `Gemeten door het KMI in ${veilig(buiten.naam)}.` : `De app gebruikt de metingen van het KMI.${weerFout ? ` Laatste poging: ${veilig(weerFout)}.` : ''}`}</p>
    <h2>Gas</h2>
    ${teller('gasprijs', 'Gasprijs per kWh', 'Kijk op je laatste factuur', 0, '€ ' + getal(wens.gasprijs, 2))}
    <div class="rij"><button class="knop" data-inladen>Maandcijfers inladen</button>${haal('verbruik') ? '<button class="knop" data-wisverbruik>Ingeladen cijfers wissen</button>' : ''}${Object.keys(gas).length ? '<button class="knop" data-wisgas>Metingen uit de kelder wissen</button>' : ''}</div>
    <input type="file" id="bestand" accept=".json,.txt,application/json,text/plain" hidden>
    <h2>Overal dezelfde instellingen</h2>
    ${inVoorbeeld ? '<p>Dat kan niet in deze voorvertoning, wel op je eigen webadres.</p>' : toestel.soort === 'demo' ? '<p>Nog niet ingesteld. Vul het adres van je broker in het bestand broker.js in. Daarna vraagt de site op elk toestel één keer je code, en delen al je toestellen dezelfde instellingen.</p>'
    : `<p>${toestel.verbonden ? 'Gekoppeld. Wat je hier aanpast, verandert ook op je andere toestellen.' : veilig(toestel.fout) || 'Bezig met verbinden.'}</p>
      <div class="rij"><button class="knop" data-ontkoppel>Dit toestel vergrendelen</button></div>`}
    <h2>Je thermostaat</h2>
    ${!toestel.demo ? `<p>${!toestel.verbonden ? 'Geen verbinding.' : toestel.online ? 'Verbonden met je ESP32.' : 'Je ESP32 is offline.'}</p>`
    : `<p>Je kijkt nu naar een nagebootste kamer. De metingen zijn verzonnen, ook wie er thuis is. De knoppen werken echt.</p>
      ${toestel.soort === 'demo' ? `<div class="rij"><button class="knop" data-snel="${toestel.snelheid > 1 ? 1 : 300}">${toestel.snelheid > 1 ? 'Terug naar gewone tijd' : 'Speel 5 minuten per seconde'}</button><button class="knop" data-raam>Zet een raam open</button><button class="knop" data-loop="${toestel.status.sensor.personen.some(p => p.thuis) ? 'weg' : 'thuis'}">${toestel.status.sensor.personen.some(p => p.thuis) ? 'Laat iedereen vertrekken' : 'Laat iedereen thuiskomen'}</button><button class="knop" data-beweging>Beweging in de living</button><button class="knop" data-leer>Doe alsof ik vaak bijstuur</button><button class="knop" data-reset>Alles terug naar begin</button></div>` : ''}`}
    <p class="klein" style="margin-top:48px">Versie van ${VERSIE}</p>`;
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
    pasAan(w => {
      if (k === 'gasprijs') w.gasprijs = Math.min(1, Math.max(.01, Math.round((w.gasprijs + r * .01) * 100) / 100));
      else if (k === 'wacht') w.opties.wacht = Math.min(120, Math.max(0, w.opties.wacht + r * 15));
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
  else if ('reset' in d) { pasAan(w => Object.assign(w, standaardWens()), 'Alles staat terug zoals in het begin'); toestel.herstart(); toestel.zetSnelheid(1); tekenAlles(); }
  else if ('inladen' in d) $('bestand').click();
  else if ('wisverbruik' in d) { try { localStorage.removeItem('stook-verbruik'); } catch {} verbruik = null; meld('Cijfers gewist'); tekenInstellingen(); }
  else if ('wisgas' in d) { wisGas(); tekenInstellingen(); }
  else if ('ontkoppel' in d) { verbinding = null; bewaar('verbinding', null); bewaar('esp', false); startToestel(); if (BROKER.adres) zetSlot(true); tekenAlles(); }
  else if ('uitzicht' in d) { uitzicht = d.uitzicht || null; bewaar('uitzicht', uitzicht); zetUitzicht(); tekenInstellingen(); }
  else if (d.scherm) location.hash = d.scherm;
});
/* Kom je vroeger terug uit vakantie, dan stopt de vakantiestand op dat uur. Annuleer je, dan krijgt hij zijn oude einde terug. */
const zetAankomst = om => pasAan(w => {
  w.aankomst = { om, vakantieTot: w.vakantie?.tot ?? null }; w.hand = null;
  if (w.vakantie && w.vakantie.van <= toestel.nu()) w.vakantie.tot = Math.min(w.vakantie.tot, om);
}, `Warm om ${klok(om)}`);
$('bron').onclick = () => { location.hash = 'instellingen'; };

document.addEventListener('change', async e => {
  const d = e.target.dataset;
  if (d.tijd) {
    const [u, m] = e.target.value.split(':').map(Number);
    if (!e.target.value) return tekenProgramma();
    if (wens.programma[gekozenDag].some((x, i) => i !== +d.tijd && x[0] === u * 60 + m)) { meld('Er begint al een blok op dat uur.'); return tekenProgramma(); }
    wijzigDag(x => { x[d.tijd][0] = u * 60 + m; });
  }
  else if (d.niveau) wijzigDag(x => { x[d.niveau][1] = e.target.value; });
  else if (d.optie) pasAan(w => { w.opties[d.optie] = e.target.checked; });
  else if (e.target.id === 'bestand' && e.target.files[0]) {
    const tekst = (await e.target.files[0].text()).trim(); e.target.value = '';
    if (leesGas(tekst)) return neemGas(leesGas(tekst));           // gas.txt uit de kelder
    try { verbruik = keurVerbruik(JSON.parse(tekst)); bewaar('verbruik', verbruik); meld(`${verbruik.length} maanden ingeladen`); tekenInstellingen(); }
    catch { meld('Dat bestand klopt niet. Er zijn minstens 24 maanden nodig, zoals in verbruik.json.'); }
  }
});
$('graden').addEventListener('input', tekenBesparing);

/* Licht, donker of zoals je iPhone. De tweede kleur is die van de statusbalk. */
function zetUitzicht() {
  if (uitzicht) document.documentElement.dataset.theme = uitzicht; else delete document.documentElement.dataset.theme;
  const [licht, donker] = document.querySelectorAll('meta[name=theme-color]');
  licht.content = uitzicht === 'dark' ? '#17121b' : '#fbfafc';
  donker.content = uitzicht === 'light' ? '#fbfafc' : '#17121b';
}
if (uitzicht) zetUitzicht();

/* Buitentemperatuur: om de 10 minuten opnieuw vragen, en telkens als je de app opent. */
const versBuiten = () => !!buiten && Date.now() - buiten.tijd < TE_OUD;
let buitenGevraagd = 0;
async function vraagBuiten() {
  if (inVoorbeeld || document.hidden || Date.now() - buitenGevraagd < 10 * MINUUT) return;
  buitenGevraagd = Date.now();
  const nieuw = await haalBuiten();
  if (!nieuw) { buitenGevraagd = 0; if (!tikt()) tekenInstellingen(); return; }      // mislukt: binnen een minuut opnieuw
  zetBuiten(nieuw);
  toestel.deelBuiten?.(nieuw);                              // zo krijgen je andere toestellen ze ook
}
function zetBuiten(m) {
  if (!m || m.tijd > Date.now() + 10 * MINUUT || (buiten && m.tijd < buiten.tijd)) return;
  buiten = m; bewaar('buiten', buiten); tekenNu();
  if (!tikt()) tekenInstellingen();
}

document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'namen') pasAan(w => w.personen.forEach((p, i) => { p.naam = $('naam' + i).value.trim() || p.naam; }), 'Namen bewaard');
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
  if (e.target.id === 'slot') {
    const code = $('code').value.trim();
    // Een korte code is te raden door ze allemaal te proberen.
    if (code.length < MIN_CODE) return zetSlot(true, `Je code moet minstens ${MIN_CODE} tekens lang zijn. Is ze korter, verander ze dan bij EMQX.`);
    $('slotfout').textContent = 'Even nakijken…'; $('slotknop').disabled = true;
    verbinding = { ...BROKER, wachtwoord: code }; startToestel();
  }
});

function keurVerbruik(x) {
  if (!Array.isArray(x) || x.length < 24 || !x.every(r => /^\d{4}-(0[1-9]|1[0-2])$/.test(r[0]) && r[1] >= 0 && r[2] >= 0)) throw 0;
  return x.map(r => [r[0], +r[1], +r[2]]);
}

/* ---------- Schermen wisselen ---------- */
const SCHERMEN = { nu: 'Nu', programma: 'Programma', verbruik: 'Verbruik', instellingen: 'Instellingen' };
function toon(naam) { if (location.hash.slice(1) !== naam) location.hash = naam; else wissel(); }
function wissel() {
  if (location.hash.startsWith('#gas=')) {        // je komt van de pagina van de gasteller in de kelder
    const g = leesGas(location.hash.slice(5));
    history.replaceState(null, '', '#verbruik');
    if (g) neemGas(g); else meld('Die gasmetingen kon ik niet lezen.');
  }
  const n = location.hash.slice(1), vorig = scherm;
  scherm = SCHERMEN[n] ? n : 'nu';
  for (const k in SCHERMEN) $('scherm-' + k).hidden = k !== scherm;
  $('menu').innerHTML = Object.entries(SCHERMEN).map(([k, t]) => `<button data-scherm="${k}" ${k === scherm ? 'aria-current="page"' : ''}>${icoon(k)}${t}</button>`).join('');
  if (vorig !== scherm) scrollTo(0, 0);
  tekenAlles();
}
function tekenAlles() {
  tekenNu.minuut = null; vorigeWie = '';          // grafieken en personen ook opnieuw
  tekenMeetlat(); tekenActies(); tekenVoorstel(); tekenNu(); tekenProgramma(); tekenVerbruik(); tekenInstellingen();
}

startToestel();
if (BROKER.adres && !verbinding && !inVoorbeeld) zetSlot(true);
addEventListener('hashchange', wissel);
addEventListener('resize', () => { tekenNu.minuut = null; tekenNu(); tekenVerbruik(); });
/* Open je de app opnieuw? Na een half uur laden we alles opnieuw, zodat je altijd de nieuwste versie hebt. */
let verborgen = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { verborgen = Date.now(); return; }
  const weg = Date.now() - verborgen;
  if (verborgen && weg > 30 * MINUUT) return location.reload();
  if (verborgen && weg > 10000) toestel.wek?.();
  toestel.tik(); vraagBuiten();
});
setInterval(() => { if (!document.hidden) { toestel.tik(); deelGas(); } }, 1000);
setInterval(vraagBuiten, MINUUT);
vraagBuiten();
wissel();

// Bewaar de app op je telefoon, zodat ze ook zonder internet opent (niet in de voorvertoning).
if (!inVoorbeeld && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// Staat er een verbruik.json naast de app? Dan gebruiken we die.
if (!verbruik) fetch('verbruik.json').then(r => r.ok ? r.json() : null).then(x => { if (x) { verbruik = keurVerbruik(x); tekenVerbruik(); } }).catch(() => {});
