import { NavLink } from 'react-router-dom';

const tabs = [
  { to: '/', label: 'Train', d: 'M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12' },
  { to: '/programs', label: 'Programs', d: 'M5 4h14v16H5zM9 9h6M9 13h6' },
  { to: '/progress', label: 'Progress', d: 'M4 19V5M4 19h16M8 15l4-4 3 3 5-6' },
  {
    to: '/settings',
    label: 'Settings',
    d: 'M12 15a3 3 0 100-6 3 3 0 000 6zM4 12h2M18 12h2M12 4v2M12 18v2',
  },
];

export function TabBar() {
  return (
    <nav className="tabbar" aria-label="Main">
      <div className="tabbar-inner">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={t.d} />
            </svg>
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
