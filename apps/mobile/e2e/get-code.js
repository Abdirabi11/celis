/* global http, output */
// Run by Maestro: waits for the code that the API "sent" (see otp-relay.mjs).
const answer = http.get(`http://localhost:3999/code?phone=%2B252${output.phone}`);
if (!answer.ok) throw new Error('No code arrived. Is the API running through otp-relay.mjs?');
output.code = answer.body;
