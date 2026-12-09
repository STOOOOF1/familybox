import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// BASE_PATH يُضبط في GitHub Pages إلى /familybox/ ، ومحليًا يبقى /
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
})
