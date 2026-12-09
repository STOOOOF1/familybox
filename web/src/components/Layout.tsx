import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/auth'

export default function Layout() {
  const { member, signOut } = useAuth()
  const tr = member?.role === 'treasurer'
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} /> صندوق العائلة</div>
        <nav>
          <NavLink to="/" end>لوحتي</NavLink>
          <NavLink to="/loan">طلب قرض</NavLink>
          {tr && <>
            <NavLink to="/t" end>الإدارة</NavLink>
            <NavLink to="/t/members">الأعضاء</NavLink>
            <NavLink to="/t/contributions">الأقساط</NavLink>
            <NavLink to="/t/loans">القروض</NavLink>
            <NavLink to="/t/settings">الإعدادات</NavLink>
          </>}
        </nav>
        <div className="who"><span>{member?.full_name}</span><button className="link" onClick={signOut}>خروج</button></div>
      </header>
      <main className="container"><Outlet /></main>
    </div>
  )
}
