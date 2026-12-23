import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3847',
        changeOrigin: true,
      },
      '/v1': {
        target: 'http://127.0.0.1:3847',
        changeOrigin: true,
      },
      '/mcp': {
        target: 'http://127.0.0.1:3847',
        changeOrigin: true,
      },
    },
  },
})
