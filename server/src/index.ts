import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { DEFAULT_PORT } from '../../shared/game.ts';
import { MAX_MESSAGE } from '../../shared/voice.ts';
import { CampusRoom } from './campus-room.ts';

const port = Number(process.env.PORT) || DEFAULT_PORT;
const server = new Server({ greet: false, transport: new WebSocketTransport({ maxPayload: MAX_MESSAGE }) });
server.define('campus', CampusRoom);
if (process.env.LAG) server.simulateLatency(Number(process.env.LAG)); // LAG=150 npm run dev: feel a slow network
await server.listen(port);
console.log(`PSTU server ready on port ${port}`);
