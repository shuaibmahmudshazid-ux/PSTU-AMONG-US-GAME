import { defineConfig } from 'vite';

// Without this address the page would look for the game server on Vercel itself, and find nothing.
if (process.env.VERCEL && !/^(wss|https):\/\/\S+$/.test(process.env.VITE_SERVER_URL ?? '')) {
  throw new Error('Set VITE_SERVER_URL in Vercel (Settings -> Environment Variables), for example wss://pstu-among-us-server.onrender.com');
}
if (process.env.VERCEL && process.env.VITE_LOGIN === 'off') throw new Error('VITE_LOGIN=off is only for your own computer.');

// Open pages compare this with /version.json to find out that there is a newer version (src/updates.ts).
const at = Date.now(), build = { id: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? at.toString(36), at };

export default defineConfig({
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [{ name: 'version', apply: 'build', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(build) }); } }],
  server: { port: 5173, strictPort: true, fs: { allow: ['..'] } },
  build: {
    chunkSizeWarningLimit: 900,
    // Libraries change rarely: in files of their own they stay in the browser's cache when the game is updated.
    rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'three', test: /node_modules[\\/]three[\\/]/ },
      { name: 'colyseus', test: /node_modules[\\/]@colyseus[\\/]/ },
    ] } } },
  },
});
