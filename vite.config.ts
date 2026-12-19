import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// WhatsApp e redes só aceitam o endereço completo da imagem. URL é preenchida pelo Netlify.
const shareImage = (mode: string) => {
  const site = loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL || process.env.URL || ''
  return { name: 'share-image', transformIndexHtml: (html: string) => html.replace('%SHARE_IMAGE%', `${site.replace(/\/$/, '')}/compartilhar.png`) }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), shareImage(mode)],
  server: { watch: { ignored: ['**/.local/**'] } },
}))
