// Vite settings. `npm run dev` starts a dev server with instant reload;
// `npm run build` writes the finished site into dist/.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],             // lets Vite understand JSX
  // Plotly alone is about 4.5 MB, so raise the "big file" warning above that
  build: { chunkSizeWarningLimit: 5000 },
  server: {
    // The live Teleop data comes from server.js (port 8765). In dev, the page runs on
    // Vite's port instead, so forward the /ws WebSocket and the /api database calls to the node server.
    proxy: { '/ws': { target: 'ws://localhost:8765', ws: true }, '/api': 'http://localhost:8765' },
  },
});
