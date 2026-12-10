import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AuthProvider, useAuth } from './lib/auth'
import { configured } from './lib/supabase'
import Layout from './components/Layout'
import { Alert, Loading } from './components/ui'
import Login from './routes/Login'
import ChangePin from './routes/ChangePin'
import MemberDashboard from './routes/MemberDashboard'
import LoanRequest from './routes/LoanRequest'
import TreasurerHome from './routes/treasurer/TreasurerHome'
import Members from './routes/treasurer/Members'
import Contributions from './routes/treasurer/Contributions'
import Loans from './routes/treasurer/Loans'
import Settings from './routes/treasurer/Settings'

function Gate({ children }: { children: ReactNode }) {
  const { session, member, loading, error, signOut } = useAuth()
  if (!configured) return <div className="center"><Alert>لم تُضبط متغيرات Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).</Alert></div>
  if (loading) return <div className="center"><Loading /></div>
  if (!session) return <Login />
  if (error) return <div className="center"><Alert>{error}</Alert></div>
  if (!member || member.status !== 'active') return (
    <div className="center card narrow">
      <Alert>حسابك غير مرتبط بعضوية نشطة في الصندوق. تواصل مع أمين الصندوق.</Alert>
      <button onClick={signOut}>خروج</button>
    </div>
  )
  if (member.must_change_pin) return <ChangePin />
  return <>{children}</>
}

function TreasurerOnly({ children }: { children: ReactNode }) {
  const { member } = useAuth()
  return member?.role === 'treasurer' ? <>{children}</> : <Navigate to="/" replace />
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Gate>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<MemberDashboard />} />
              <Route path="loan" element={<LoanRequest />} />
              <Route path="t" element={<TreasurerOnly><TreasurerHome /></TreasurerOnly>} />
              <Route path="t/members" element={<TreasurerOnly><Members /></TreasurerOnly>} />
              <Route path="t/contributions" element={<TreasurerOnly><Contributions /></TreasurerOnly>} />
              <Route path="t/loans" element={<TreasurerOnly><Loans /></TreasurerOnly>} />
              <Route path="t/settings" element={<TreasurerOnly><Settings /></TreasurerOnly>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Gate>
      </BrowserRouter>
    </AuthProvider>
  )
}
