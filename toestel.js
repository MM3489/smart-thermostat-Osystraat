/* toestel.js: met wie praat de app?
   - DemoToestel: een nagebootste kamer, zodat je nu al alles kan uitproberen.
   - MqttToestel: je echte ESP32, via een MQTT-broker. Die broker houdt ook je instellingen bij,
     zodat ze op al je toestellen gelijk zijn. Zolang er nog geen ESP32 is, toont hij de nagebootste kamer.
   Allebei hebben ze dezelfde functies, dus de rest van de app merkt geen verschil. */

const leegStatus = () => ({ t: null, rv: null, doel: null, reden: null, raamTot: 0,
  opwarm: 1.5, afkoel: 0.7, rev: 0, tijd: 0, dag: [], sensor: null });

/* ---------- Demo ---------- */
class DemoToestel {
  constructor(wens, bijNieuws) {
    this.soort = 'demo'; this.demo = true; this.wens = wens; this.bijNieuws = bijNieuws;
    this.verbonden = true; this.online = true; this.fout = '';
    this.snelheid = 1;
    this.herstart();
  }
  nu() { return this.basis + (Date.now() - this.start) * this.snelheid; }

  herstart() {
    this.start = Date.now(); this.basis = this.start;
    this.status = { ...leegStatus(), t: 17.2, rv: 52, opwarm: 2 };
    this.brandt = false;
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
    const buiten = 4.5 + 3 * Math.cos((uur - 15) / 24 * 2 * Math.PI);
    if (this.snelheid > 1) this.leefDag(uur);
    const r = bepaalDoel(w, this.simTijd, s);
    if (s.t < r.doel - 0.2) this.brandt = true;
    if (s.t > r.doel + 0.1) this.brandt = false;
    const verlies = (s.t - buiten) * 0.04 * (s.raamTot > this.simTijd ? 3 : 1);
    s.t += ((this.brandt ? 2.6 : 0) - verlies) / 60;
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
   stook/wens    app -> ESP   wat jij instelt (ook je andere toestellen lezen dit)
   stook/status  ESP -> app   wat de sensor meet
   stook/dag     ESP -> app   meetpunten van de laatste 24 uur
   stook/wie     ESP -> app   wie er thuis is, en de laatste beweging
   stook/online  ESP -> app   "1" of "0"
   stook/buiten  app -> app   laatste buitentemperatuur van het KMI
   Alles wordt "retained" verstuurd: de broker bewaart telkens het laatste bericht. */
const MQTT_BIBLIOTHEEK = 'https://cdn.jsdelivr.net/npm/mqtt@5.16.1/dist/mqtt.min.js';
const MQTT_HANDTEKENING = 'sha384-ilRYg/zm2XqUafLvBoGVk40UfNRnvUkYMy+e/JPo4YgsFR6X9Q3jYEkqFQXquX4r';

class MqttToestel {
  constructor(wens, bijNieuws, gegevens, bijWens, espGekend, bijEsp, bijBuiten, bijGas) {
    this.bijBuiten = bijBuiten; this.bijGas = bijGas;
    this.soort = 'mqtt'; this.wens = wens; this.bijNieuws = bijNieuws; this.bijWens = bijWens;
    this.bijEsp = bijEsp;
    this.kamer = espGekend ? null : new DemoToestel(wens, () => {});      // nagebootste kamer tot de ESP32 er is
    this.status = this.kamer ? this.kamer.status : leegStatus(); this.verbonden = false; this.online = false; this.fout = '';
    this.gestopt = false; this.geweigerd = false; this.kreegWens = false;
    this.onderweg = new Set();                 // eigen wijzigingen die nog niet terugkwamen van de broker
    this.begin(gegevens);
  }
  nu() { return Date.now(); }
  get demo() { return !!this.kamer; }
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
        this.client.subscribe(['stook/wens', 'stook/status', 'stook/dag', 'stook/wie', 'stook/online', 'stook/buiten', 'stook/gas'], { qos: 1 }, err => {
          this.verbonden = !err; this.fout = err ? 'De broker weigert de onderwerpen stook/…' : '';
          if (!err && this.buiten) this.deelBuiten(this.buiten);
          this.bijNieuws();
          // Heeft de broker nog geen instellingen? Zet dan die van deze telefoon klaar.
          clearTimeout(this.wacht);
          if (!err) this.wacht = setTimeout(() => { if (this.verbonden && !this.kreegWens) { this.kreegWens = true; this.stuur({ ...this.wens, hand: null, rev: Date.now() }); } }, 3000);
        });
      });
      this.client.on('close', () => { this.valtWeg(); if (!this.gestopt) this.fout ||= 'Verbinden lukt niet. Heb je internet?'; this.bijNieuws(); });
      this.client.on('error', e => {
        this.geweigerd = /auth|password/i.test(e.message);
        this.fout = this.geweigerd ? 'Die code klopt niet.' : 'Verbinden lukt niet. Heb je internet?';
        if (this.geweigerd) this.stop();                 // foute code: niet blijven proberen
        this.bijNieuws();
      });
      this.client.on('message', (onderwerp, data) => this.bericht(onderwerp, data.toString()));
    } catch (e) { this.fout = e.message; this.bijNieuws(); }
  }
  bericht(onderwerp, tekst) {
    if (onderwerp === 'stook/buiten') { try { this.bijBuiten(JSON.parse(tekst)); } catch {} return; }
    if (onderwerp === 'stook/gas') { try { this.bijGas(JSON.parse(tekst)); } catch {} return; }
    if (onderwerp !== 'stook/wens' && this.kamer) { this.kamer = null; this.status = leegStatus(); this.bijEsp(); }   // de echte ESP32 is er
    if (onderwerp === 'stook/online') { this.online = tekst === '1'; return this.bijNieuws(); }
    let x; try { x = JSON.parse(tekst); } catch { return; }          // kapot bericht: negeren
    const getal = v => (typeof v === 'number' && isFinite(v) ? v : null);
    if (onderwerp === 'stook/wens') {
      // De broker stuurt ook je eigen wijzigingen terug. Tik je snel na elkaar, dan tellen enkel de laatste.
      this.onderweg.delete(x?.rev);
      if (this.onderweg.size) return;
      this.wens = keurWens(x); this.kreegWens = true;
      if (this.kamer) this.kamer.wens = this.wens;
      this.bijWens(this.wens);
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
  tik() { this.kamer?.tik(); this.bijNieuws(); }
  // Na een pauze is de verbinding op een gsm vaak stilletjes dood. Dan beginnen we opnieuw.
  wek() { if (this.client) { this.client.end(true); this.valtWeg(); this.client.reconnect(); this.bijNieuws(); } }
  // Eerst weer de laatste instellingen lezen voor je iets kan wijzigen, anders overschrijf je een ander toestel.
  valtWeg() { this.verbonden = false; this.kreegWens = false; this.onderweg.clear(); clearTimeout(this.wacht); }
  stuur(wens) {
    // Zonder verbinding niets bewaren: anders komt een oude wijziging uren later nog binnen.
    if (!this.verbonden || !this.kreegWens) return false;
    this.wens = wens; this.onderweg.add(wens.rev);
    if (this.kamer) this.kamer.wens = wens;
    this.client.publish('stook/wens', JSON.stringify(wens), { qos: 1, retain: true });
    return true;
  }
  // Buitentemperatuur van het KMI doorgeven aan je andere toestellen. Nog niet verbonden? Dan straks.
  deelBuiten(m) { this.buiten = m; if (this.verbonden) this.client.publish('stook/buiten', JSON.stringify(m), { qos: 1, retain: true }); }
  // Gasmetingen uit de kelder. Pas als de instellingen binnen zijn, zodat we eerst zien wat er al stond.
  deelGas(g) {
    if (!this.verbonden || !this.kreegWens) return false;
    this.client.publish('stook/gas', JSON.stringify(g), { qos: 1, retain: true });
    return true;
  }
  stop() { this.gestopt = true; this.client?.end(true); }
}
