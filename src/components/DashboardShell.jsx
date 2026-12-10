import Sidebar from './Sidebar';

// Layout for vendor, host market and admin pages: sidebar + header (title, subtitle, actions).
export default function DashboardShell({ role, title, subtitle, actions, children }) {
  return (
    <div className="dash">
      <Sidebar role={role} />
      <main className="dash-main">
        <div className="dash-main-inner">
          {(title || actions) && (
            <header className="page-header">
              <div>
                <h1 className="page-title">{title}</h1>
                {subtitle && <p className="page-subtitle">{subtitle}</p>}
              </div>
              {actions && <div className="row" style={{ flexWrap: 'wrap' }}>{actions}</div>}
            </header>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
