# Stook: je verwarmingsapp

## Wat zit waar?
| Bestand | Wat het doet | Hier pas je aan |
|---|---|---|
| `stijl.css` | Uitzicht | De kleuren staan helemaal bovenaan |
| `logica.js` | De regels: welke temperatuur, en waarom | Standaardtemperaturen en uren in `standaardWens()` |
| `toestel.js` | De nagebootste kamer en de verbinding met je ESP32 | Pas later nodig |
| `app.js` | Schermen en knoppen | De teksten |
| `index.html` | Het geraamte van de pagina | De naam "Woonkamer" |
| `lettertype/` | Het lettertype, zodat het ook zonder internet klopt | Niets |
| `icoon.png` en `start/` | Het icoon en wat je ziet terwijl de app opent, per iPhone-maat | Niets |
| `sw.js` | Bewaart de app op je telefoon, zodat ze ook zonder internet opent | Voeg je een bestand toe, zet het dan in de lijst |
| `manifest.webmanifest` | Zegt aan je telefoon dat dit een app is | De naam |
| `verbruik.json` | Je gasverbruik per maand | **Zet dit niet op een openbare website.** Laad het in de app in via Instellingen |

Uitproberen op je computer: dubbelklik op `index.html`.

## Zo lees je het beginscherm
Het is een thermometer. De oranje vloeistof is hoe warm het **nu in huis** is, de witte schuif is wat je hebt **ingesteld**. Het lichte stuk ertussen moet het nog opwarmen. Je versleept de schuif of tikt op + en −. In de grafiek van de laatste 24 uur is oranje ook gemeten en de donkere lijn ingesteld.

De kaart eronder zegt waarom die temperatuur geldt en tot wanneer. Een merkje met een stippellijn betekent dat iets verzonnen (Demo) of geschat is. Is je ESP32 gekoppeld, dan verdwijnen de Demo-merkjes vanzelf.

"Ingesteld" is wat jij in de app vraagt. Draait iemand aan de knop van de Vaillant zelf, dan ziet de app dat niet.

## Wat de app zelf doet
De regels staan in `bepaalDoel()` in `logica.js`. Als er meerdere gelden, wint de bovenste.

| Regel | Wat er gebeurt |
|---|---|
| Open raam | Pauze van 30 minuten |
| Zelf bijgestuurd of Slapen | Geldt tot het volgende blok, of zolang je kiest |
| Onderweg | Je zegt hoe laat je thuis bent, het begint op tijd te warmen (hoogstens 3 uur vooraf). Is er 45 minuten na dat uur niemand thuis, dan stopt het weer |
| Vakantie | Vakantietemperatuur tot je terug bent |
| Iedereen weg | Na de wachttijd naar 15°, na 24 uur naar de vakantietemperatuur |
| Programma | Begint vroeger met opwarmen en stopt tot 45 minuten vroeger met stoken |

**Leren:** stuur je in drie weken drie keer hetzelfde niveau dezelfde kant uit bij, dan stelt de app voor om dat niveau een halve graad te wijzigen. Hij verandert niets zonder je ja.

**Hoelang nog en vroeger beginnen of stoppen** steunen op `opwarm` en `afkoel`: hoeveel graden per uur je kamer stijgt en zakt. De ESP32 moet die later zelf meten. De waarden in de demo zijn verzonnen.

## Je gasverbruik: wat is gemeten en wat is geschat?
Je analoge meter wordt maar één keer per jaar afgelezen. De verdeling over de maanden is dus een schatting. Alleen het totaal tussen twee meterstanden is echt gemeten.

"Lag het aan het weer?" vergelijkt je verwarming per graaddag, een maat voor hoe koud het buiten was. De graaddagen staan als `GRAADDAGEN` in `app.js` en komen van [Synergrid](https://www.synergrid.be/nl/documentencentrum/statistieken-gegevens/graaddagen). Vul elke maand het nieuwe cijfer aan. Reken op een paar procent onzekerheid.

## Als app op je iPhone
1. Zet de bestanden en de mappen `lettertype` en `start` (zonder `verbruik.json`) in een GitHub-repository en zet GitHub Pages aan: Settings > Pages > branch `main`. Met een gratis GitHub-account moet die repository openbaar zijn. Er staan geen wachtwoorden in de code, dus dat kan.
2. Open het adres in Safari en kies Deel > Zet op beginscherm. Laat "Open als webapp" aan staan.
3. Had je Stook al op je beginscherm staan? Verwijder dat icoon en zet het opnieuw. Je iPhone onthoudt het icoon en de statusbalk van de eerste keer.

Openbare code betekent niet dat iedereen je verwarming kan bedienen: zonder je MQTT-wachtwoord ziet een bezoeker alleen de demo.

## Koppelen met de ESP32
De app en de ESP32 praten via een MQTT-broker, een soort prikbord op het internet. Zo werkt het ook als je niet thuis bent, zonder poorten open te zetten in je router.

De eerder genoemde gratis HiveMQ Cloud Serverless zou stoppen op 31 december 2026. EMQX Serverless is het alternatief: gratis tot 1 miljoen verbindingsminuten per maand (ongeveer 23 toestellen die altijd aan staan). Het adres in de app is dan `wss://JOUW-ADRES:8084/mqtt`; controleer dat in je EMQX-overzicht.

Alle berichten zijn JSON en "retained" (de broker bewaart het laatste).

| Onderwerp | Richting | Inhoud |
|---|---|---|
| `stook/wens` | app naar ESP | alle instellingen, zie `standaardWens()` |
| `stook/status` | ESP naar app | `{"t":18.3,"rv":50,"doel":18.5,"reden":"programma","raamTot":0,"opwarm":1.8,"afkoel":0.7,"rev":123,"tijd":1798300000000}` |
| `stook/dag` | ESP naar app | `[[tijd, gemeten, doel], ...]` om de 10 minuten, laatste 24 uur |
| `stook/wie` | ESP naar app | `{"personen":[{"thuis":true,"sinds":1798300000000},{"thuis":false,"sinds":1798290000000}],"beweging":1798300100000,"deur":0}` |
| `stook/online` | ESP naar app | `1`, en `0` als "last will" (de broker verstuurt die zelf als de ESP wegvalt) |

Tijden zijn milliseconden sinds 1970. `rev` is het versienummer van de laatst ontvangen wens: zo weet de app dat je wijziging is aangekomen.

De ESP32 bewaart de wens in zijn flashgeheugen en volgt dezelfde regels als `bepaalDoel()`. Dan loopt je programma door als het internet uitvalt.

### Let op met je Vaillant
De app en de Vaillant mogen niet allebei een weekprogramma volgen. Als de ESP het overneemt, moet de Vaillant de hele dag dezelfde stand aanhouden en draait de ESP aan de knop. Tot dan laat je hem gewoon op Auto staan. Dit testen we samen als de onderdelen er zijn.

## Aanwezigheid: wie en hoeveel mensen zijn er thuis?
Eén sensor die alles weet, bestaat niet voor een klein budget. Daarom combineert de app drie bronnen. De regels staan in `wieIsThuis()` in `logica.js`.

| Vraag | Hoe | Onderdeel |
|---|---|---|
| Wie is thuis? | De ESP32-C3 kijkt of jullie gsm's op de wifi thuis zitten. Bluetooth is niet nodig | Heb je al |
| Is er iemand anders? | Bewegingssensor in de living | HC-SR501, zit in je bestelling |
| Blijft er iemand stil zitten? | Reed-contact op de voordeur: is er beweging gezien en ging de deur niet meer open, dan is er nog iemand binnen | Zit in je bestelling. Eén C3 volstaat, met een draad naar de deur |
| Hoeveel gasten? | Zelf ingeven in de app | Niets |

### Zo bouw je het op
1. **Gsm's herkennen via wifi.** Geef beide iPhones in je router een vast IP-adres. Laat "Privé-wifi-adres" voor je thuisnetwerk op Vast staan, anders lijkt het om de twee weken een andere gsm. De ESP stuurt elke minuut een klein bericht naar dat adres en kijkt of de gsm antwoordt. Volgens [iPhone Detect](https://github.com/mudape/iphonedetect) antwoordt een iPhone ook als hij slaapt.
2. **Meten.** Laat de ESP een week alleen opschrijven wanneer elke gsm antwoordt. Zo zie je hoelang de stiltes duren.
3. **Regel instellen.** Antwoord = meteen thuis. Tien minuten geen antwoord = weg, met `sinds` op het laatste antwoord. Pas de tien minuten aan met wat je in stap 2 zag.
4. **Bewegingssensor toevoegen.** Voeding op 5 V, het signaal is 3,3 V en mag rechtstreeks op de ESP. Stuur het tijdstip van de laatste beweging mee als `beweging`.
5. **Deursensor toevoegen.** Stuur het tijdstip waarop de deur laatst **dichtging** mee als `deur`. Beweging binnen 15 seconden daarna telt als iemand die vertrekt, want de bewegingssensor hangt vlak bij de deur en houdt zijn signaal even vast. De deur zegt niet wie er passeert of in welke richting. Samen met beweging weet je wel of er nog iemand binnen is.
6. **Later, als je het sneller wil:** de app Opdrachten op je iPhone kan zelf een bericht sturen als je thuiskomt of vertrekt. Dat werkt met je locatie. Nog niet uitgewerkt.

### Wat je moet weten
- Staat wifi uit of is een gsm plat, dan lijk je weg. De bewegingssensor vangt dat deels op, en in de app kan je jezelf op Thuis zetten.
- Zonder deursensor telt beweging twee uur mee. Een gast die alleen thuis slaapt, wordt dus gemist: geef die in als bezoek.
- Vraag het eerst aan je broer. De app toont alleen thuis of weg en sinds wanneer, en houdt geen geschiedenis bij.
- Bluetooth kan ook, maar is lastiger: je moet elke gsm koppelen, en de C3 moet dan bluetooth, wifi en de motor tegelijk aankunnen.
