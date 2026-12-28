import { readConfig } from './config.ts';
import { startServer } from './app.ts';
const app = await startServer(readConfig()); console.log(`SKP Online 3D server on port ${app.port} · market ${app.cfg.marketMode} · ${app.cfg.channels} channels`);
let closing = false; const stop = async () => { if (closing) return; closing = true; console.log('saving and closing'); await app.close(); process.exit(0); }; process.on('SIGINT', stop); process.on('SIGTERM', stop);
