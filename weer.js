/* weer.js: de buitentemperatuur, gemeten door het KMI (opendata.meteo.be, licentie CC BY 4.0).
   Het KMI laat niet toe dat een webpagina de metingen rechtstreeks leest. Daarom haalt GitHub ze
   twee keer per uur voor je op (zie .github/workflows/weer.yml) en zet ze in weer.json, op een aparte
   tak van je project die "weer" heet. Hier lezen we dat bestandje. */
const TE_OUD = 2.5 * 60 * 60 * 1000;             // Deurne meet elk uur, dus iets ouder dan een uur is normaal

let weerFout = '';                                // waarom het laatst niet lukte, te lezen bij Instellingen

/* Controleert een meting en maakt er { t, tijd, naam } van, of null. */
function keurBuiten(x) {
  const om = typeof x?.tijd === 'number' ? x.tijd : Date.parse(x?.tijd);
  return typeof x?.t === 'number' && om ? { t: x.t, tijd: om, naam: String(x.naam || '').slice(0, 30) } : null;
}

/* Er zijn twee wegen naar hetzelfde bestandje. Sommige netwerken of blockers houden de eerste tegen. */
async function haalBuiten() {
  const eigenaar = location.hostname.match(/^(.+)\.github\.io$/)?.[1], project = location.pathname.split('/')[1];
  if (!eigenaar || !project) { weerFout = 'dit is geen GitHub-adres'; return null; }
  const wegen = [
    [`https://raw.githubusercontent.com/${eigenaar}/${project}/weer/weer.json`, {}],
    [`https://api.github.com/repos/${eigenaar}/${project}/contents/weer.json?ref=weer`, { Accept: 'application/vnd.github.raw' }]
  ];
  const fouten = [];
  for (const [adres, headers] of wegen) {
    try {
      const antwoord = await fetch(adres, { headers, cache: 'no-cache', signal: AbortSignal.timeout(8000) });
      if (!antwoord.ok) { fouten.push(antwoord.status); continue; }
      const m = keurBuiten(await antwoord.json());
      if (m) { weerFout = ''; return m; }
      fouten.push('leeg');
    } catch (e) { fouten.push(e.name); }
  }
  weerFout = fouten.join(' en ');
  return null;
}
