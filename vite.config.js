import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 3000 },
  // Security-rules tests need the emulator; run them with `npm run test:rules`.
  test: { exclude: ['**/node_modules/**', 'tests/rules/**'] },
});
