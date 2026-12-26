/* toestel.js: met wie praat de app?
   - DemoToestel: een nagebootste kamer, zodat je nu al alles kan uitproberen.
   - MqttToestel: je echte ESP32, via een MQTT-broker.
   Allebei hebben ze dezelfde functies, dus de rest van de app merkt geen verschil. */

const leegStatus = () => ({ t: null, rv: null, buiten: null, doel: null, reden: null, raamTot: 0,
  opwarm: 1.5, afkoel: 0.7, rev: 0, tijd: 0, dag: [], sensor: null });

/* ---------- Demo ---------- */
class DemoToestel {
  constructor(wens, bijNieuws) {
    this.soort = 'demo'; this.wens = wens; this.bijNieuws = bijNieuws;
    this.verbonden = true; this.online = true; this.fout = '';
    this.snelheid = 1;
    this.herstart();
  }
  nu() { return this.basis + (Date.now() - this.start) * this.snelheid; }

  herstart() {
    this.start = Date.now(); this.basis = this.start;
    this.status = { ...leegStatus(), t: 17.2, rv: 52, opwarm: 2 };
    this.brandt = false; this.radiator = 0;      // radiator: hoeveel warmte hij nu geeft, in graden per uur
    // Nagebootste sensoren: iedereen kwam vandaag thuis, en er bewoog net nog iemand.
    this.status.sensor = { personen: this.wens.personen.map((_, i) => ({ thuis: true, sinds: this.start - (3 + 1.7 * i) * UUR })), beweging: this.start - 4 * MINUUT, deur: 0 };
    // Speel de laatste 26 uur versneld af, zodat de grafiek van vandaag gevuld is.
    const zonderHand = { ...this.wens, hand: null, vakantie: null, aankomst: null, personen: this.wens.personen.map(p => ({ ...p, stand: 'thuis', sinds: this.start })) };
    this.simTijd = this.start - 26 * UUR;
    while (this.simTijd + MINUUT <= this.start) this.minuut(zonderHand);
  }
  zetSnelheid(x) {
    this.basis = this.nu(); this.start = Date.now(); this.snelheid = x;
  }
  minuut(w) {                                  // één minuut in het leven van de kamer
    const s = this.status;
    this.simTijd += MINUUT;
    const uur = new Date(this.simTijd).getHours() + new Date(this.simTijd).getMinutes() / 60;
    s.buiten = 4.5 + 3 * Math.cos((uur - 15) / 24 * 2 * Math.PI);
    if (this.snelheid > 1) this.leefDag(uur);
    const r = bepaalDoel(w, this.simTijd, s);
    if (s.t < r.doel - 0.15) this.brandt = true;
    if (s.t > r.doel - 0.05) this.brandt = false;
    const verlies = (s.t - s.buiten) * 0.04 * (s.raamTot > this.simTijd ? 3 : 1);
    // Een radiator wordt traag warm en blijft nog even nawarmen, zoals bij jullie thuis.
    this.radiator += ((this.brandt ? 2.8 : 0) - this.radiator) / 12;
    s.t += (this.radiator - verlies) / 60;
    s.rv += ((58 - (s.t - 15) * 2.4 + 3 * Math.sin(uur)) - s.rv) / 90;
    s.doel = r.doel; s.reden = r.reden; s.tijd = this.simTijd; s.rev = w.rev;
    if (this.simTijd % (10 * MINUUT) < MINUUT) {
      s.dag.push([this.simTijd, Math.round(s.t * 10) / 10, r.doel]);
      while (s.dag[0][0] < this.simTijd - 26 * UUR) s.dag.shift();
    }
  }
  tik() {
    let n = 0;
    while (this.simTijd + MINUUT <= this.nu() && n++ < 3000) this.minuut(this.wens);
    this.bijNieuws();
  }
  // Bij versneld afspelen vertrekt iedereen elke ochtend en komt 's avonds terug.
  leefDag(uur) {
    const s = this.status.sensor;
    s.personen.forEach((_, i) => {
      const thuis = uur < 8.25 + i * 0.5 || uur >= 17 + i * 1.5;
      if (s.personen[i].thuis !== thuis) this.beweeg(i, thuis, this.simTijd);
    });
    if (s.personen.some(p => p.thuis) && uur > 7 && uur < 23) s.beweging = this.simTijd;
  }
  beweeg(i, thuis, tijd = this.nu()) { this.status.sensor.personen[i] = { thuis, sinds: tijd }; }
  onbekendeBeweging() {
    // Vertrek vroeger zetten: vlak na het vertrek telt beweging nog als de vertrekker zelf.
    this.status.sensor.personen.forEach(p => { p.sinds = Math.min(p.sinds, this.nu() - 10 * MINUUT); });
    this.status.sensor.beweging = this.nu();
  }
  raamOpen() { this.status.t -= 0.8; this.status.raamTot = this.nu() + 30 * MINUUT; this.wens.raamDicht = 0; }
  stuur(wens) { this.wens = wens; return true; }
  stop() {}
}

/* ---------- Echt toestel via MQTT ----------
   MQTT werkt met "onderwerpen", een soort prikborden:
   stook/wens    app -> ESP   wat jij instelt
   stook/status  ESP -> app   wat de sensor meet
   stook/dag     ESP -> app   meetpunten van de laatste 24 uur
   stook/wie     ESP -> app   wie er thuis is, en de laatste beweging
   stook/online  ESP -> app   "1" of "0"
   Alles wordt "retained" verstuurd: de broker bewaart telkens het laatste bericht. */
const MQTT_BIBLIOTHEEK = 'https://cdn.jsdelivr.net/npm/mqtt@5.16.1/dist/mqtt.min.js';
const MQTT_HANDTEKENING = 'sha384-ilRYg/zm2XqUafLvBoGVk40UfNRnvUkYMy+e/JPo4YgsFR6X9Q3jYEkqFQXquX4r';

class MqttToestel {
  constructor(wens, bijNieuws, gegevens, bijWens) {
    this.soort = 'mqtt'; this.wens = wens; this.bijNieuws = bijNieuws; this.bijWens = bijWens;
    this.status = leegStatus(); this.verbonden = false; this.online = false; this.fout = '';
    this.gestopt = false; this.kreegWens = false;
    this.begin(gegevens);
  }
  nu() { return Date.now(); }
  async begin({ adres, naam, wachtwoord }) {
    try {
      if (!window.mqtt) await new Promise((ok, mis) => {
        const s = document.createElement('script');
        s.src = MQTT_BIBLIOTHEEK; s.integrity = MQTT_HANDTEKENING; s.crossOrigin = 'anonymous';
        s.onload = ok; s.onerror = () => mis(new Error('De MQTT-bibliotheek laadt niet. Heb je internet?'));
        document.head.append(s);
      });
      if (this.gestopt) return;
      const url = adres.includes('://') ? adres : `wss://${adres.replace(/[:/].*$/, '')}:8084/mqtt`;
      this.client = mqtt.connect(url, { username: naam, password: wachtwoord, reconnectPeriod: 4000, connectTimeout: 10000 });
      this.client.on('connect', () => {
        this.client.subscribe(['stook/wens', 'stook/status', 'stook/dag', 'stook/wie', 'stook/online'], { qos: 1 }, err => {
          this.verbonden = !err; this.fout = err ? 'De broker weigert de onderwerpen stook/…' : '';
          this.bijNieuws();
          // Heeft de broker nog geen instellingen? Zet dan die van deze telefoon klaar.
          if (!err) setTimeout(() => { if (this.verbonden && !this.kreegWens) { this.kreegWens = true; this.stuur({ ...this.wens, hand: null, rev: Date.now() }); } }, 3000);
        });
      });
      this.client.on('close', () => { this.verbonden = false; this.bijNieuws(); });
      this.client.on('error', e => {
        this.fout = /auth|not authorized|password/i.test(e.message) ? 'Gebruikersnaam of wachtwoord klopt niet.' : 'Verbinden lukt niet: ' + e.message;
        this.bijNieuws();
      });
      this.client.on('message', (onderwerp, data) => this.bericht(onderwerp, data.toString()));
    } catch (e) { this.fout = e.message; this.bijNieuws(); }
  }
  bericht(onderwerp, tekst) {
    if (onderwerp === 'stook/online') { this.online = tekst === '1'; return this.bijNieuws(); }
    let x; try { x = JSON.parse(tekst); } catch { return; }          // kapot bericht: negeren
    const getal = v => (typeof v === 'number' && isFinite(v) ? v : null);
    if (onderwerp === 'stook/wens') {
      this.wens = keurWens(x); this.kreegWens = true; this.bijWens(this.wens);
    } else if (onderwerp === 'stook/status' && x) {
      Object.assign(this.status, { t: getal(x.t), rv: getal(x.rv), doel: getal(x.doel), rev: getal(x.rev) || 0,
        raamTot: getal(x.raamTot) || 0, opwarm: getal(x.opwarm) || 1.5, afkoel: getal(x.afkoel) || 0.7, tijd: getal(x.tijd) || 0, reden: String(x.reden || '') });
    } else if (onderwerp === 'stook/wie' && Array.isArray(x?.personen)) {
      this.status.sensor = { personen: x.personen.slice(0, 6).map(p => ({ thuis: p?.thuis === true, sinds: getal(p?.sinds) || 0 })),
        beweging: getal(x.beweging) || 0, deur: getal(x.deur) || 0 };
    } else if (onderwerp === 'stook/dag' && Array.isArray(x)) {
      this.status.dag = x.filter(p => Array.isArray(p) && p.length === 3 && p.every(v => getal(v) !== null));
    }
    this.bijNieuws();
  }
  tik() { this.bijNieuws(); }
  stuur(wens) {
    // Zonder verbinding niets bewaren: anders komt een oude wijziging uren later nog binnen.
    if (!this.verbonden || !this.kreegWens) return false;
    this.wens = wens;
    this.client.publish('stook/wens', JSON.stringify(wens), { qos: 1, retain: true });
    return true;
  }
  stop() { this.gestopt = true; this.client?.end(true); }
}
