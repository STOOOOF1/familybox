import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import Icon, { type IconName } from './Icon'

type Item = { to: string; label: string; icon: IconName; end?: boolean }

const memberItems: Item[] = [
  { to: '/', label: 'لوحتي', icon: 'home', end: true },
  { to: '/loan', label: 'طلب قرض', icon: 'hand' },
]
const treasurerItems: Item[] = [
  { to: '/t', label: 'الإدارة', icon: 'chart', end: true },
  { to: '/t/members', label: 'الأعضاء', icon: 'users' },
  { to: '/t/contributions', label: 'الأقساط', icon: 'calendar' },
  { to: '/t/loans', label: 'القروض', icon: 'coins' },
  { to: '/t/settings', label: 'الإعدادات', icon: 'settings' },
]
// عناصر قائمة «المزيد» على الجوال لأمين الصندوق
const moreItems: Item[] = [...memberItems, treasurerItems[4]]

const logo = `${import.meta.env.BASE_URL}favicon.svg`

function SideLink({ item }: { item: Item }) {
  return (
    <NavLink to={item.to} end={item.end} className="side-link">
      <Icon name={item.icon} size={20} /><span>{item.label}</span>
    </NavLink>
  )
}

export default function Layout() {
  const { member, signOut } = useAuth()
  const tr = member?.role === 'treasurer'
  const roleLabel = tr ? 'أمين الصندوق' : 'عضو'
  const { pathname } = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => { setMoreOpen(false) }, [pathname])
  useEffect(() => {
    if (!moreOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMoreOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moreOpen])

  const tabs: Item[] = tr ? treasurerItems.slice(0, 4) : memberItems
  const moreActive = tr && moreItems.some((i) => (i.end ? pathname === i.to : pathname.startsWith(i.to)))

  return (
    <div className="app">
      {/* شريط جانبي — الشاشات المتوسطة والكبيرة */}
      <aside className="sidebar" aria-label="القائمة الرئيسية">
        <div className="brand side-brand">
          <img src={logo} alt="" width={34} height={34} />
          <span>صندوق العائلة</span>
        </div>
        <nav className="side-nav">
          {memberItems.map((i) => <SideLink key={i.to} item={i} />)}
          {tr && <>
            <div className="side-group">إدارة الصندوق</div>
            {treasurerItems.map((i) => <SideLink key={i.to} item={i} />)}
          </>}
        </nav>
        <div className="side-foot">
          <div className="who">
            <span className="avatar"><Icon name="user" size={18} /></span>
            <span className="who-txt">
              <strong>{member?.full_name}</strong>
              <small>{roleLabel}</small>
            </span>
          </div>
          <button className="side-logout" onClick={signOut}>
            <Icon name="logout" size={18} /><span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* ترويسة الجوال */}
      <header className="topbar">
        <div className="brand">
          <img src={logo} alt="" width={28} height={28} />
          <span>صندوق العائلة</span>
        </div>
        <div className="who">
          <span className="who-txt">
            <strong>{member?.full_name}</strong>
            <small>{roleLabel}</small>
          </span>
          <button className="icon-btn" onClick={signOut} aria-label="تسجيل الخروج" title="تسجيل الخروج">
            <Icon name="logout" size={20} />
          </button>
        </div>
      </header>

      <main className="container"><Outlet /></main>

      {/* شريط التبويبات السفلي — الجوال */}
      <nav className="tabbar" aria-label="التنقل">
        {tabs.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.end} className="tab">
            <Icon name={i.icon} size={22} /><span>{i.label}</span>
          </NavLink>
        ))}
        {tr && (
          <button type="button" className={`tab${moreActive || moreOpen ? ' active' : ''}`}
            aria-expanded={moreOpen} aria-haspopup="menu" onClick={() => setMoreOpen((v) => !v)}>
            <Icon name="list" size={22} /><span>المزيد</span>
          </button>
        )}
      </nav>

      {tr && moreOpen && <>
        <div className="sheet-backdrop" onClick={() => setMoreOpen(false)} />
        <div className="sheet" role="menu" aria-label="المزيد">
          <div className="sheet-h">
            <strong>المزيد</strong>
            <button className="icon-btn" onClick={() => setMoreOpen(false)} aria-label="إغلاق"><Icon name="x" size={20} /></button>
          </div>
          {moreItems.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.end} className="side-link" role="menuitem">
              <Icon name={i.icon} size={20} /><span>{i.label}</span>
            </NavLink>
          ))}
        </div>
      </>}
    </div>
  )
}
