import { fileURLToPath } from 'node:url';
import { createDeskServer } from './router.mjs';

const directory = fileURLToPath(new URL('../build/', import.meta.url));
const port = Number(process.env.PORT ?? 4172);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('Invalid local desk port');
}
const server = await createDeskServer({ directory });
server.on('error', error => {
  console.error('Unable to open reading desk:', error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log('RouteLoom listening at http://127.0.0.1:' + server.address().port);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close());
}
