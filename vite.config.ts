import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base: './' — чтобы сайт работал по адресу вида https://<логин>.github.io/<репозиторий>/
export default defineConfig({
  base: './',
  plugins: [react()],
})
