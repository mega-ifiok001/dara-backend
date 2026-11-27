import { EventEmitter } from 'node:events';

// In-memory pub/sub for live updates. Works for a single server instance;
// swap for Redis pub/sub if you run more than one.
export const bus = new EventEmitter();
bus.setMaxListeners(0);

const open = new Set();

export function sse(req, res, channel, initial) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const send = ({ event, data }) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  res.write('retry: 5000\n\n');
  if (initial) send(initial);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);
  bus.on(channel, send);
  open.add(res);
  req.on('close', () => {
    clearInterval(heartbeat);
    bus.off(channel, send);
    open.delete(res);
  });
}

export function closeStreams() {
  for (const res of open) res.end();
}
