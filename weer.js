/* weer.js: de buitentemperatuur, gemeten door het KMI (opendata.meteo.be, licentie CC BY 4.0).
   Het KMI laat niet toe dat een webpagina de metingen rechtstreeks leest. Daarom haalt GitHub ze
   twee keer per uur voor je op (zie .github/workflows/weer.yml) en zet ze in weer.json, op een aparte
   tak van je project die "weer" heet. Hier lezen we dat bestandje. */
const TE_OUD = 2.5 * 60 * 60 * 1000;             // Deurne meet elk uur, dus iets ouder dan een uur is normaal

/* Geeft { t, tijd, naam } of null als er niets te lezen valt. */
async function haalBuiten() {
  const eigenaar = location.hostname.match(/^(.+)\.github\.io$/)?.[1], project = location.pathname.split('/')[1];
  if (!eigenaar || !project) return null;
  try {
    const antwoord = await fetch(`https://raw.githubusercontent.com/${eigenaar}/${project}/weer/weer.json`, { signal: AbortSignal.timeout(10000) });
    const { t, tijd, naam } = await antwoord.json(), om = Date.parse(tijd);
    return typeof t === 'number' && om ? { t, tijd: om, naam } : null;
  } catch { return null; }
}
