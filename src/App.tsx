import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { LiveChat } from './components/LiveChat'
import { Button, ButtonLink, Empty, Logo, Spinner } from './components/ui'
import { useAuth } from './lib/context'
import { errorText, supabase } from './lib/supabase'
import type { Role } from './lib/types'
import { captureCode } from './lib/code'
import { ForgotPassword, Login, ResetPassword, Signup } from './pages/public/Auth'
import Case from './pages/public/Case'
import Home from './pages/public/Home'
import Legal from './pages/public/Legal'
import ProposalPage from './pages/public/ProposalPage'

const ClientArea = lazy(() => import('./pages/client/ClientArea'))
const AdminArea = lazy(() => import('./pages/admin/AdminArea'))
const CantinaDemo = lazy(() => import('./pages/public/demo/Cantina'))

const FullSpinner = () => <div role="status" aria-label="Carregando" className="grid min-h-dvh place-items-center text-muted"><Spinner className="size-6" /></div>

/** Conveniência de navegação. A proteção real dos dados está nas políticas do banco. */
function Guard({ role, children }: { role: Role; children: ReactNode }) {
  const { user, profile, loading, error } = useAuth()
  const { pathname, search } = useLocation()
  if (loading) return <FullSpinner />
  if (!user) return <Navigate to={`/entrar?voltar=${encodeURIComponent(pathname + search)}`} replace />
  if (!profile) return (
    <main className="grid min-h-dvh place-items-center">
      <Empty title="Não foi possível abrir a sua conta" action={<Button variant="secondary" onClick={() => supabase.auth.signOut()}>Sair</Button>}>{errorText(error)}</Empty>
    </main>
  )
  if (profile.role !== role) return <Navigate to={profile.role === 'admin' ? '/admin' : '/app'} replace />
  return <Suspense fallback={<FullSpinner />}>{children}</Suspense>
}

export default function App() {
  const { search } = useLocation()
  useEffect(() => captureCode(search), [search])
  return (
    <>
    <Routes>
      <Route index element={<Home />} />
      <Route path="entrar" element={<Login />} />
      <Route path="cadastro" element={<Signup />} />
      <Route path="recuperar-senha" element={<ForgotPassword />} />
      <Route path="redefinir-senha" element={<ResetPassword />} />
      <Route path="projetos/:id" element={<Case />} />
      <Route path="proposta/:token" element={<ProposalPage />} />
      <Route path="exemplos/cantina" element={<Suspense fallback={<FullSpinner />}><CantinaDemo /></Suspense>} />
      <Route path="termos" element={<Legal kind="terms" />} />
      <Route path="privacidade" element={<Legal kind="privacy" />} />
      <Route path="contrato" element={<Legal kind="contract" />} />
      <Route path="app/*" element={<Guard role="client"><ClientArea /></Guard>} />
      <Route path="admin/*" element={<Guard role="admin"><AdminArea /></Guard>} />
      <Route path="*" element={
        <main className="grid min-h-dvh place-items-center"><div className="text-center"><Logo /><Empty title="Página não encontrada" action={<ButtonLink to="/">Ir para o início</ButtonLink>}>O endereço pode ter mudado ou sido digitado errado.</Empty></div></main>
      } />
    </Routes>
    <LiveChat />
    </>
  )
}
