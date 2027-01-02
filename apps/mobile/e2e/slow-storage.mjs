// Stands between the phone and the photo storage, so that an upload can be caught in the middle:
//
//   node apps/mobile/e2e/slow-storage.mjs --port=3198 --storage=3197
//   adb reverse tcp:3197 tcp:3198      # the phone asks for 3197 and reaches this
//
// GET /hold?after=1  lets one photo through and holds the next ones
// GET /held          waits until a photo is being held
// GET /release       lets everything through again
import { createServer, request } from 'node:http';
import { parseArgs } from 'node:util';

const WAIT_MS = 30_000;
const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '3198' },
    storage: { type: 'string', default: '3197' },
  },
});

let left = Infinity;
/** Photos on their way: what each one does when it may go on. */
const held = new Set();
const onHeld = new Set();

function pass({ method, url, headers }, body, outgoing) {
  // The addresses are signed for the name that the phone asked for, so `host` stays as it is.
  const onward = request({ port: values.storage, method, path: url, headers }, (answer) => {
    outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(outgoing);
  });
  onward.on('error', () => outgoing.destroy());
  onward.end(body);
}

const control = {
  '/hold': (url, answer) => {
    left = Number(url.searchParams.get('after') ?? 0);
    answer(200, 'holding');
  },
  '/held': (_url, answer) => {
    if (held.size > 0) {
      answer(200, String(held.size));
      return;
    }
    const timer = setTimeout(() => {
      onHeld.delete(found);
      answer(504, 'No photo came');
    }, WAIT_MS);
    const found = () => {
      clearTimeout(timer);
      answer(200, '1');
    };
    onHeld.add(found);
  },
  '/release': (_url, answer) => {
    left = Infinity;
    for (const go of held) go();
    held.clear();
    answer(200, 'released');
  },
};

createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url, 'http://localhost');
  const command = incoming.method === 'GET' ? control[url.pathname] : undefined;
  if (command) {
    command(url, (status, text) => outgoing.writeHead(status).end(text));
    return;
  }
  const isHeld = incoming.method === 'PUT' && left-- <= 0;
  const chunks = [];
  // Read in any case: otherwise Node does not notice that the phone has gone.
  try {
    for await (const chunk of incoming) chunks.push(chunk);
  } catch {
    return;
  }
  const go = () => pass(incoming, Buffer.concat(chunks), outgoing);
  if (!isHeld) {
    go();
    return;
  }
  held.add(go);
  // The app was killed: this photo never reaches the storage.
  outgoing.on('close', () => held.delete(go));
  for (const found of onHeld) found();
  onHeld.clear();
}).listen(Number(values.port), () => {
  process.stdout.write(`Photos pass through port ${values.port} to ${values.storage}\n`);
});
