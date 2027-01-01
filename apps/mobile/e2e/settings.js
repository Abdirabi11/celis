/* global LANGUAGE, METRO, output */
// Run by Maestro: what a run can set with `-e`, and a new number, so that each run is a new account.
output.language = typeof LANGUAGE === 'undefined' ? 'so' : LANGUAGE;
output.metro = typeof METRO === 'undefined' ? 'http%3A%2F%2Flocalhost%3A8081' : METRO;
output.phone = `61${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
