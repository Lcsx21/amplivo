import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App'
import './index.css'
import { AuthProvider, BrandStyle, ToastProvider } from './lib/context'
import { isConfigured } from './lib/supabase'

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isConfigured ? (
      <QueryClientProvider client={queryClient}>
        <AuthProvider><ToastProvider><BrowserRouter><BrandStyle /><App /></BrowserRouter></ToastProvider></AuthProvider>
      </QueryClientProvider>
    ) : (
      <main className="mx-auto max-w-lg px-6 py-24">
        <h1 className="text-2xl">Falta conectar o banco de dados</h1>
        <p className="mt-3 text-body">Copie o arquivo .env.example para .env e preencha com os dados do seu projeto no Supabase. Para testar neste computador sem nuvem, rode npm run local.</p>
      </main>
    )}
  </StrictMode>,
)
