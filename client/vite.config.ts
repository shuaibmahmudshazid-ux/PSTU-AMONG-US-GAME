import { defineConfig } from 'vite';

// Without this address the page would look for the game server on Vercel itself, and find nothing.
if (process.env.VERCEL && !/^(wss|https):\/\/\S+$/.test(process.env.VITE_SERVER_URL ?? '')) {
  throw new Error('Set VITE_SERVER_URL in Vercel (Settings -> Environment Variables), for example wss://pstu-among-us-server.onrender.com');
}
if (process.env.VERCEL && process.env.VITE_LOGIN === 'off') throw new Error('VITE_LOGIN=off is only for your own computer.');

export default defineConfig({
  server: { port: 5173, strictPort: true, fs: { allow: ['..'] } },
  build: { chunkSizeWarningLimit: 900 },
});
