import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Get domain from environment variable, fallback to default
const domain = process.env.DOMAIN || 'go.eng.cohesity.com'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: [domain, 'localhost', 'client'],
    hmr: {
      clientPort: 443,
    },
  },
})
