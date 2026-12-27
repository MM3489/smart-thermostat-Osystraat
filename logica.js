/* logica.js: de "hersenen" van je verwarming.
   Hier staat geen enkele knop of kleur, alleen de regels: welke temperatuur
   moet het nu zijn, en waarom? Je ESP32 moet later exact dezelfde regels volgen. */

// De drie niveaus die je in het weekprogramma kan kiezen.
const NIVEAUS = { comfort: 'Comfort', zuinig: 'Zuinig', slaap: 'Slapen' };
const DAGEN = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
const MINUUT = 60000, UUR = 60 * MINUUT;
const STAP = 0.5;            // één klik van de knop op je Vaillant
const VORSTVRIJ = 5;         // laagste stand van je Vaillant
const RAAM_TEMP = 12;        // doel zolang er een raam openstaat

/* "Wens" = alles wat jij instelt. Dit pakketje gaat naar de ESP32. */
function standaardWens() {
  // [minuten na middernacht, niveau]: 390 = 6 u 30
  const week = [[390, 'comfort'], [480, 'zuinig'], [990, 'comfort'], [1320, 'slaap']];
  const weekend = [[480, 'comfort'], [1350, 'slaap']];
  return {
    rev: 0,                                   // versienummer: tijdstip van je laatste wijziging
    temps: { comfort: 18.5, zuinig: 16.5, slaap: 15.5, weg: 15, vakantie: 12 },
    programma: DAGEN.map((_, i) => (i < 5 ? week : weekend).map(m => [...m])),
    hand: null,                               // { temp, tot, soort, sinds } bij Slapen of zelf bijsturen
    // stand: 'auto' (de sensor beslist), 'thuis' of 'weg' (zelf gezet, op tijdstip sinds)
    personen: [{ naam: 'Ik', stand: 'auto', sinds: 0 }, { naam: 'Broer', stand: 'auto', sinds: 0 }],
    bezoek: null,                             // { aantal, tot }: gasten, want hun gsm kennen we niet
    vakantie: null,                           // { van, tot } in milliseconden
    aankomst: null,                           // { om, vakantieTot }: zo laat ben je thuis (knop Onderweg)
    leer: [],                                 // [{ blok, niveau, verschil }]: wanneer je zelf bijstuurde
    opties: { raam: true, voorverwarmen: true, uitloop: true, max: 22, wacht: 30 },   // wacht: minuten leeg voor het zakt
    raamDicht: 0,                             // wanneer je "Raam is dicht" tikte
    gasprijs: 0.10                            // euro per kWh, alleen voor de schattingen in de app
  };
}

/* Controleert een wens die van buiten komt (opslag of MQTT) en vult gaten op.
   Zo kan een fout bericht de app niet doen vastlopen. */
function keurWens(x) {
  const w = standaardWens();
  if (!x || typeof x !== 'object') return w;
  const getal = (v, min, max, anders) => (typeof v === 'number' && v >= min && v <= max ? v : anders);
  w.rev = getal(x.rev, 0, 1e15, 0);
  for (const k in w.temps) w.temps[k] = getal(x.temps?.[k], VORSTVRIJ, 25, w.temps[k]);
  if (Array.isArray(x.programma) && x.programma.length === 7) {
    w.programma = x.programma.map(dag => (Array.isArray(dag) ? dag : [])
      .filter(m => Array.isArray(m) && m[0] >= 0 && m[0] < 1440 && NIVEAUS[m[1]])
      .map(m => [Math.round(m[0]), m[1]]).sort((a, b) => a[0] - b[0]));
  }
  if (x.hand && typeof x.hand.temp === 'number') {
    w.hand = { temp: getal(x.hand.temp, VORSTVRIJ, 25, 18), tot: getal(x.hand.tot, 0, 1e15, null),
      soort: x.hand.soort === 'slaap' ? 'slaap' : 'hand', sinds: getal(x.hand.sinds, 0, 1e15, w.rev) };
  }
  if (Array.isArray(x.personen) && x.personen.length) {
    w.personen = x.personen.slice(0, 6).map(p => ({ naam: String(p?.naam || 'Iemand').slice(0, 16),
      stand: ['thuis', 'weg'].includes(p?.stand) ? p.stand : 'auto', sinds: getal(p?.sinds, 0, 1e15, 0) }));
  }
  if (x.bezoek?.aantal >= 1 && x.bezoek.tot > 0) w.bezoek = { aantal: Math.min(20, Math.round(x.bezoek.aantal)), tot: +x.bezoek.tot };
  if (x.vakantie?.van >= 0 && x.vakantie?.tot > x.vakantie.van) w.vakantie = { van: +x.vakantie.van, tot: +x.vakantie.tot };
  if (x.aankomst?.om > 0) w.aankomst = { om: +x.aankomst.om, vakantieTot: +x.aankomst.vakantieTot || null };
  if (Array.isArray(x.leer)) w.leer = x.leer.filter(l => l && l.blok > 0 && NIVEAUS[l.niveau] && getal(l.verschil, -10, 10, 0))
    .map(l => ({ blok: +l.blok, niveau: l.niveau, verschil: l.verschil })).slice(-30);
  w.opties.uitloop = x.opties?.uitloop !== false;
  w.opties.raam = x.opties?.raam !== false;
  w.opties.voorverwarmen = x.opties?.voorverwarmen !== false;
  w.opties.wacht = getal(x.opties?.wacht, 0, 120, 30);
  w.opties.max = getal(x.opties?.max, 15, 25, 22);
  w.raamDicht = getal(x.raamDicht, 0, 1e15, 0);
  w.gasprijs = getal(x.gasprijs, 0.01, 1, 0.10);
  return w;
}

/* Zoekt in het weekprogramma welk blok nu loopt en wanneer het volgende begint. */
function programmaNu(w, nu) {
  const d = new Date(nu), lijst = [];
  for (let i = -7; i <= 7; i++) {
    const dag = (new Date(d.getFullYear(), d.getMonth(), d.getDate() + i).getDay() + 6) % 7;
    for (const [min, niveau] of w.programma[dag])
      lijst.push({ start: +new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, 0, min), niveau });
  }
  const huidig = lijst.filter(m => m.start <= nu).pop() || { start: nu, niveau: 'zuinig' };
  const straks = lijst.filter(m => m.start > nu);
  return {
    niveau: huidig.niveau,
    sinds: huidig.start,
    volgend: straks.find(m => m.niveau !== huidig.niveau) || null,
    volgendComfort: straks.find(m => m.niveau === 'comfort') || null
  };
}

const rondStap = t => Math.round(t / STAP) * STAP;

/* Wie is er thuis?
   sensor = { personen: [{ thuis, sinds }], beweging, deur }, alles in milliseconden.
   - personen: de ESP32 kijkt of hun gsm op de wifi thuis zit.
   - beweging: laatste keer dat de bewegingssensor iemand zag.
   - deur: laatste keer dat de voordeur DICHTging (0 als er geen deursensor is).
   Drie regels:
   1. Zet je iemand zelf op thuis of weg, dan geldt dat tot de sensor daarna iets nieuws merkt.
   2. Geen sensor? Dan nemen we aan dat je thuis bent: liever warm dan in de kou.
   3. Beweging terwijl alle bekende gsm's weg zijn, betekent dat er iemand anders is.
      Begint die beweging nadat de deur dichtging, dan is die persoon nog binnen tot de deur weer beweegt.
      De bewegingssensor hangt vlak bij de deur en houdt zijn signaal enkele seconden vast. Daarom telt
      beweging binnen 15 seconden na het dichtgaan als iemand die vertrekt: die geldt nog maar 30 minuten. */
function wieIsThuis(w, nu, sensor) {
  const personen = w.personen.map((p, i) => {
    const s = sensor?.personen?.[i];
    if (p.stand !== 'auto' && !(s && s.sinds > p.sinds)) return { naam: p.naam, thuis: p.stand === 'thuis', sinds: p.sinds, bron: 'zelf' };
    return s ? { naam: p.naam, thuis: s.thuis, sinds: s.sinds, bron: 'sensor' } : { naam: p.naam, thuis: true, sinds: 0, bron: 'geen' };
  });
  const bekend = personen.filter(p => p.thuis).length;
  const bezoek = w.bezoek && w.bezoek.tot > nu ? w.bezoek.aantal : 0;
  const laatsteWeg = bekend ? 0 : Math.max(...personen.map(p => p.sinds));
  // Vijf minuten marge, want wie zelf vertrekt, beweegt ook nog.
  const beweging = sensor?.beweging || 0, deur = sensor?.deur || 0;
  const onbekend = !bekend && !bezoek && beweging > laatsteWeg + 5 * MINUUT && beweging <= nu
    && (deur && beweging > deur + 15000 ? true : nu - beweging < (deur ? 30 * MINUUT : 2 * UUR));
  const aantal = bekend + bezoek + (onbekend ? 1 : 0);
  const zelf = !aantal && personen.every(p => p.bron === 'zelf');
  // Zelf op Weg getikt: meteen zakken. Door de sensor gemerkt: eerst even wachten.
  return { personen, bezoek, onbekend, beweging, aantal, leegSinds: aantal ? 0 : laatsteWeg,
    zaktOm: aantal ? 0 : laatsteWeg + (zelf ? 0 : w.opties.wacht * MINUUT) };
}

/* Na je thuiskomst blijft het comfortabel tot het volgende blok, maar hoogstens 2 uur. */
function aankomstEind(w) {
  const om = w.aankomst.om;
  return Math.min(om + 2 * UUR, programmaNu(w, om).volgend?.start ?? Infinity);
}

/* Leren van wat je zelf bijstuurt. Per blok van je programma telt één keer.
   Stuurde je drie keer dezelfde kant uit in drie weken, dan doet de app een voorstel. */
function onthoud(w, nu, temp) {
  const p = programmaNu(w, nu), verschil = temp - w.temps[p.niveau];
  w.leer = w.leer.filter(l => l.blok !== p.sinds && l.blok > nu - 21 * 24 * UUR);
  if (verschil) w.leer.push({ blok: p.sinds, niveau: p.niveau, verschil });
}
function voorstel(w, nu) {
  for (const niveau in NIVEAUS) for (const kant of [1, -1]) {
    const keren = w.leer.filter(l => l.niveau === niveau && l.verschil * kant > 0 && l.blok > nu - 21 * 24 * UUR);
    const temp = w.temps[niveau] + kant * STAP;
    if (keren.length >= 3 && temp <= w.opties.max && temp >= VORSTVRIJ) return { niveau, kant, keren: keren.length, temp };
  }
  return null;
}

/* Weekprogramma uit een paar uren. Ga je na middernacht slapen, dan schuift dat blok naar de dag erna. */
function maakProgramma({ op, weg, terug, slapen, opWeekend, slapenWeekend, overdagThuis }) {
  const week = DAGEN.map(() => []);
  DAGEN.forEach((_, i) => {
    const werk = i < 5, begin = werk ? op : opWeekend, eind = werk ? slapen : slapenWeekend;
    week[i].push([begin, 'comfort']);
    if (werk && !overdagThuis) week[i].push([weg, 'zuinig'], [terug, 'comfort']);
    week[eind > begin ? i : (i + 1) % 7].push([eind, 'slaap']);
  });
  return week.map(dag => dag.sort((a, b) => a[0] - b[0]));
}

/* De kern: welk doel geldt nu, en waarom?
   Volgorde van belangrijkheid: open raam, zelf bijgestuurd, onderweg, vakantie, iedereen weg, programma.
   meting = { t: kamertemperatuur, opwarm en afkoel: graden per uur, raamTot: tijdstip,
              reden: wat het toestel nu aan het doen is, sensor: zie wieIsThuis } */
function bepaalDoel(w, nu, meting) {
  const p = programmaNu(w, nu), wie = wieIsThuis(w, nu, meting.sensor);
  const leeg = !wie.aantal && nu >= wie.zaktOm;
  // Uren om van de huidige temperatuur naar t te gaan, met wat de sensor over je kamer leerde.
  const opwarmtijd = t => Math.max(0, t - meting.t) / Math.max(0.3, meting.opwarm || 1.5) * UUR;
  // Eenmaal begonnen, blijft hij bezig. Anders springt hij heen en weer rond het berekende moment.
  // Verschuif je intussen het uur, dan geldt dat niet meer: vandaar de grens.
  const bezig = (reden, om, uren) => meting.reden === reden && nu >= om - uren * UUR;
  const klem = t => Math.min(w.opties.max, Math.max(VORSTVRIJ, t));
  let r;
  // Is iedereen vertrokken nadat je bijstuurde? Dan wint "weg", anders stook je voor niemand.
  if (w.hand && (w.hand.tot === null || w.hand.tot > nu) && !(leeg && wie.leegSinds > w.hand.sinds)) {
    r = { doel: w.hand.temp, reden: w.hand.soort, tot: w.hand.tot };
  } else if (w.vakantie && w.vakantie.van <= nu && nu < w.vakantie.tot) {
    r = { doel: w.temps.vakantie, reden: 'vakantie', tot: w.vakantie.tot };
  } else if (leeg) {
    // Na een hele dag leeg gaat het naar de vakantiestand.
    const lang = nu - wie.leegSinds > 24 * UUR;
    r = { doel: lang ? Math.min(w.temps.weg, w.temps.vakantie) : w.temps.weg, reden: 'weg', lang, tot: null };
  } else {
    r = { doel: w.temps[p.niveau], reden: 'programma', tot: p.volgend?.start ?? null };
    const v = p.volgend, straks = v ? w.temps[v.niveau] : 0;
    // Vroeger beginnen, zodat het warm is op het uur dat je koos (maximaal 2 uur vooraf).
    if (w.opties.voorverwarmen && v && straks > r.doel && meting.t < straks
      && (bezig('voorverwarmen', v.start, 2) || nu >= v.start - Math.min(2 * UUR, opwarmtijd(straks)))) {
      r = { doel: straks, reden: 'voorverwarmen', tot: v.start };
    }
    // Vroeger stoppen: de radiatoren zijn nog warm, dus de kamer zakt eerst amper (maximaal een halve graad of 45 minuten).
    const uitloop = Math.min(45 * MINUUT, 0.5 / Math.max(0.2, meting.afkoel || 0.7) * UUR);
    if (w.opties.uitloop && v && straks < r.doel && v.start - p.sinds >= 1.5 * UUR
      && nu >= v.start - uitloop && (bezig('uitloop', v.start, 1) || meting.t >= r.doel - 0.3)) {
      r = { doel: straks, reden: 'uitloop', tot: v.start };
    }
  }
  // Onderweg naar huis: op tijd opwarmen, ook als er nu niemand is.
  let aankomst = null;
  if (w.aankomst && r.reden !== 'hand' && r.reden !== 'slaap') {
    const om = w.aankomst.om, comfort = w.temps.comfort, start = om - Math.min(3 * UUR, opwarmtijd(comfort));
    const nietGekomen = !wie.aantal && nu >= om + 45 * MINUUT;
    if (nu < aankomstEind(w) && !nietGekomen) {
      aankomst = { om, start };
      if (comfort > r.doel && (nu >= start || bezig('onderweg', om, 3))) r = { doel: comfort, reden: 'onderweg', tot: om };
    }
  }
  if (w.opties.raam && meting.raamTot > nu && w.raamDicht < meting.raamTot - 30 * MINUUT)
    r = { doel: Math.min(RAAM_TEMP, r.doel), reden: 'raam', tot: meting.raamTot };
  return { ...r, doel: klem(r.doel), programma: p, wie, aankomst };
}

if (typeof module !== 'undefined') module.exports = { standaardWens, keurWens, programmaNu, wieIsThuis, bepaalDoel, onthoud, voorstel, maakProgramma, MINUUT, UUR };
