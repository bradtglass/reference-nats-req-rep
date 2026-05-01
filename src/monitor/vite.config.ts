import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(() => {
  const target = process.env.services__requester__https__0 || process.env.services__requester__http__0 || 'http://localhost:5000';
  
  return {
    plugins: [react()],
    server: {
      port: parseInt(process.env.PORT || '5173'),
      proxy: {
        '/api': {
          target: target,
          changeOrigin: true,
          secure: false,
        },
        '/hubs': {
          target: target,
          changeOrigin: true,
          secure: false,
          ws: true
        }
      }
    }
  }
})
