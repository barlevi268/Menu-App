import { execSync } from 'node:child_process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Reported as the release with every error unless VITE_APP_VERSION is set (TELEMETRY.md).
const commitHash = (() => {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
})()
const buildId = [commitHash, Date.now().toString(36)].filter(Boolean).join('-')

export default defineConfig({
  plugins: [react()],
  define: {
    __ORDA_BUILD_ID__: JSON.stringify(buildId),
  },
  server: {
    host: true, // or use '0.0.0.0'
    port: 5173, // or whatever port you prefer
    allowedHosts: ['nontransiently-saunciest-estell.ngrok-free.dev'],
  },
})
