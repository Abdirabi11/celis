/* global http, COMMAND */
// Run by Maestro: tells slow-storage.mjs what to do with photos.
const answer = http.get(`http://localhost:3198/${COMMAND}`);
if (!answer.ok) throw new Error(`slow-storage.mjs: ${answer.body}. Does it run?`);
