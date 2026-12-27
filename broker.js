/* broker.js: waar staat je online prikbord? Vul dit één keer in.
   Zodra het adres hier staat, zit de site op slot en vraagt ze op elk nieuw toestel één keer je code.
   Het adres en de naam zijn geen geheim. Je code wel: zet die HIER NOOIT, want iedereen kan dit bestand lezen.
   Je kiest je code bij EMQX, als wachtwoord van de gebruiker hieronder. Enkel EMQX kijkt na of ze klopt. */
const BROKER = {
  adres: 'ddba1f2f.aka.eu-central-1.emqxsl.com',   // van het Overview bij EMQX, eindigt op emqxsl.com
  naam: 'stook'           // de gebruikersnaam die je bij EMQX aanmaakte
};