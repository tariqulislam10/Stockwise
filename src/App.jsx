import { useEffect, useState } from "react";
import { api, setToken } from "./api.js";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import WorkspaceSection from "./WorkspaceSection.jsx";

const money = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Number(n));
const nav = [
  { label: "Overview", icon: "▦", roles: ["ADMIN", "USER", "VENDOR"] },
  { label: "Products", icon: "◫", roles: ["ADMIN", "USER", "VENDOR"] },
  { label: "Categories", icon: "▤", roles: ["ADMIN", "USER", "VENDOR"] },
  { label: "Customers", icon: "♙", roles: ["ADMIN", "VENDOR"] },
  { label: "Stock", icon: "↕", roles: ["ADMIN", "VENDOR"] },
  { label: "Sales", icon: "↗", roles: ["ADMIN", "VENDOR"] },
  { label: "Payments", icon: "$", roles: ["ADMIN", "VENDOR"] },
  { label: "Reports", icon: "▧", roles: ["ADMIN", "USER", "VENDOR"] },
  { label: "Team", icon: "♧", roles: ["ADMIN"] },
];

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("stockwise-user") || "null");
    } catch {
      return null;
    }
  });
  const [section, setSection] = useState("Overview");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [notifications, setNotifications] = useState(0);
  const [theme, setTheme] = useState(
    () => localStorage.getItem("stockwise-theme") || "light",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("stockwise-theme", theme);
  }, [theme]);
  useEffect(() => {
    const handler = (e) => setSection(e.detail);
    document.addEventListener("go-section", handler);
    return () => document.removeEventListener("go-section", handler);
  }, []);
  const logout = () => {
    setToken(null);
    localStorage.removeItem("stockwise-user");
    setUser(null);
  };
  useEffect(() => {
    if (!user) return;
    api("/notifications")
      .then((rows) => setNotifications(rows.filter((n) => !n.readAt).length))
      .catch(() => {});
  }, [user, refresh]);
  if (!user)
    return (
      <Login
        theme={theme}
        onToggleTheme={() => setTheme((value) => value === "dark" ? "light" : "dark")}
        onLogin={(u) => {
          setUser(u);
          localStorage.setItem("stockwise-user", JSON.stringify(u));
        }}
      />
    );
  const activeNav = nav.filter((item) => item.roles.includes(user.role));
  return (
    <div className="layout min-h-screen">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">S</span>
          <span>
            stockwise<small>INVENTORY CLOUD</small>
          </span>
        </div>
        <div className="workspace">
          <span className="workspace-dot" /> Acme workspace{" "}
          <span className="chevron">⌄</span>
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav>
          {activeNav.map((item) => (
            <button
              className={`nav-item ${section === item.label ? "selected" : ""}`}
              key={item.label}
              onClick={() => {
                setSection(item.label);
                setError("");
              }}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
              {item.label === "Overview" && notifications > 0 && (
                <i className="unread-dot" />
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-box">
            <div className="help-icon">?</div>
            <div>
              <b>Need a hand?</b>
              <small>Visit our help center</small>
            </div>
            <span>↗</span>
          </div>
          <button className="profile" onClick={logout}>
            <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div className="profile-copy">
              <b>{user.name}</b>
              <small>{user.role.toLowerCase()}</small>
            </div>
            <span className="logout">Log out</span>
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="crumb">
            Workspace <span>/</span> <b>{section}</b>
          </div>
          <div className="top-actions">
            <span className="date-label">
              {new Date().toLocaleDateString("en-US", {
                weekday: "short",
                month: "short",
                day: "numeric",
              })}
            </span>
            <button
              className="theme-toggle"
              type="button"
              title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              onClick={() => setTheme((value) => value === "dark" ? "light" : "dark")}
            >
              <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
              <span className="theme-label">{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
            <button
              className="icon-button"
              title="Notifications"
              onClick={() => setSection("Overview")}
            >
              ♧{notifications > 0 && <i />}
            </button>
            <div className="avatar avatar-small">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>
        <div className="content mx-auto w-full">
          {error && (
            <div className="toast-error">
              {error}
              <button onClick={() => setError("")}>×</button>
            </div>
          )}
          {section === "Overview" ? (
            <Dashboard user={user} refresh={refresh} />
          ) : (
            <WorkspaceSection
              section={section}
              user={user}
              onError={setError}
              onChanged={() => setRefresh((n) => n + 1)}
              refresh={refresh}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function Login({ onLogin, theme, onToggleTheme }) {
  const [email, setEmail] = useState("admin@stockwise.dev");
  const [password, setPassword] = useState("Stockwise123!");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const d = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setToken(d.token);
      onLogin(d.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page min-h-screen">
      <div className="login-panel">
        <button className="theme-toggle login-theme-toggle" type="button" onClick={onToggleTheme} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
          <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
          <span className="theme-label">{theme === "dark" ? "Light" : "Dark"}</span>
        </button>
        <div className="brand">
          <span className="brand-mark">S</span>
          <span>
            stockwise<small>INVENTORY CLOUD</small>
          </span>
        </div>
        <div className="login-copy">
          <span className="eyebrow">WELCOME BACK</span>
          <h1>
            Make inventory
            <br />
            feel effortless.
          </h1>
          <p>One clear view of your products, orders, and stock.</p>
        </div>
        <form onSubmit={submit} className="login-form">
          <label>
            Email address
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="primary-button wide" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"} <span>→</span>
          </button>
          <p className="demo-note">Demo: admin@stockwise.dev / Stockwise123!</p>
        </form>
        <div className="login-foot">
          © 2026 Stockwise · Inventory, simplified
        </div>
      </div>
      <div className="login-art">
        <div className="art-grid" />
        <div className="quote-card">
          <span className="quote-mark">“</span>
          <p>
            Know what you have.
            <br />
            Know what you need.
          </p>
          <div className="quote-line" />
          <small>YOUR INVENTORY, IN SYNC</small>
        </div>
        <div className="art-bottom">
          <span>Stock clarity for growing teams.</span>
          <span>01 — 03</span>
        </div>
      </div>
    </div>
  );
}

function Dashboard({ user, refresh }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    setBusy(true);
    api("/dashboard")
      .then(setData)
      .catch(() => {})
      .finally(() => setBusy(false));
  }, [refresh]);
  const metrics = data?.metrics ?? {
    inventoryValue: 0,
    productCount: 0,
    salesTotal: 0,
    lowStock: 0,
    movement: 0,
  };
  return (
    <>
      <div className="page-head flex">
        <div>
          <span className="eyebrow">OVERVIEW</span>
          <h1>
            Good {new Date().getHours() < 12 ? "morning" : "afternoon"},{" "}
            {user.name.split(" ")[0]} <span className="wave">✳</span>
          </h1>
          <p>Here’s what’s happening with your inventory today.</p>
        </div>
        <div className="head-actions">
          <button className="secondary-button" onClick={() => window.print()}>
            ↧ <span>Export report</span>
          </button>
          <div className="range-chip">◷ &nbsp; Last 30 days &nbsp;⌄</div>
        </div>
      </div>
      <div className="metric-grid grid">
        {[
          [
            "Inventory value",
            money(metrics.inventoryValue),
            "↗",
            "Across all active products",
          ],
          [
            "Products in stock",
            metrics.productCount.toLocaleString(),
            "◫",
            `${metrics.lowStock} items need attention`,
          ],
          [
            "Sales this month",
            money(metrics.salesTotal),
            "↗",
            "Based on recorded sales",
          ],
          [
            "Stock movements",
            metrics.movement.toLocaleString(),
            "↕",
            "Total logged adjustments",
          ],
        ].map((m, i) => (
          <div className="metric-card" key={m[0]}>
            <div className="metric-label">
              {m[0]}
              <span className={`metric-icon tone-${i}`}>{m[2]}</span>
            </div>
            <strong>{busy ? "—" : m[1]}</strong>
            <div className="metric-foot">
              <span
                className={
                  i === 1 && metrics.lowStock > 0 ? "warning-text" : "muted"
                }
              >
                {i === 1 && metrics.lowStock > 0
                  ? "● " + metrics.lowStock + " low stock"
                  : "↗ Healthy activity"}
              </span>
              <span>{m[3]}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="panel-head">
            <div>
              <h2>Sales overview</h2>
              <p>Revenue from recorded sales</p>
            </div>
            <button className="select-button">This month⌄</button>
          </div>
          <div className="chart-legend">
            <span />
            <b>Revenue</b>
          </div>
          <div className="chart-wrap">
            {data?.chart?.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.chart}>
                  <defs>
                    <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor="#146b50"
                        stopOpacity={0.18}
                      />
                      <stop offset="95%" stopColor="#146b50" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e9edef" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: "#85918d" }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: "#85918d" }}
                    tickFormatter={(v) => `$${v}`}
                  />
                  <Tooltip formatter={(v) => money(Number(v))} />
                  <Area
                    type="monotone"
                    dataKey="amount"
                    stroke="#167552"
                    strokeWidth={2.5}
                    fill="url(#fill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="empty-chart">
                Sales activity will appear here once you record a sale.
              </div>
            )}
          </div>
        </section>
        <section className="panel stock-panel">
          <div className="panel-head">
            <div>
              <h2>Stock health</h2>
              <p>Items that may need a reorder</p>
            </div>
            <span className="pill pill-warn">{metrics.lowStock} low</span>
          </div>
          <div className="stock-health">
            <div
              className="donut"
              style={{
                "--value": `${Math.max(0, 100 - Math.min(100, metrics.lowStock * 8))}%`,
              }}
            >
              <div>
                <b>{metrics.productCount}</b>
                <small>products</small>
              </div>
            </div>
            <div className="health-legend">
              <span>
                <i className="green-dot" />
                Healthy stock{" "}
                <b>{Math.max(0, metrics.productCount - metrics.lowStock)}</b>
              </span>
              <span>
                <i className="amber-dot" />
                Low stock <b>{metrics.lowStock}</b>
              </span>
              <span>
                <i className="red-dot" />
                Out of stock <b>—</b>
              </span>
            </div>
          </div>
          <button
            className="text-button"
            onClick={() =>
              document.dispatchEvent(
                new CustomEvent("go-section", { detail: "Products" }),
              )
            }
          >
            Review inventory <span>→</span>
          </button>
        </section>
      </div>
      <section className="panel recent-panel">
        <div className="panel-head">
          <div>
            <h2>Recent sales</h2>
            <p>Your latest completed activity</p>
          </div>
          <button
            className="text-button"
            onClick={() =>
              document.dispatchEvent(
                new CustomEvent("go-section", { detail: "Sales" }),
              )
            }
          >
            View all sales →
          </button>
        </div>
        <table>
          <thead>
            <tr>
              <th>REFERENCE</th>
              <th>CUSTOMER</th>
              <th>DATE</th>
              <th>AMOUNT</th>
              <th>STATUS</th>
            </tr>
          </thead>
          <tbody>
            {data?.recentSales?.length ? (
              data.recentSales.map((s) => (
                <tr key={s.id}>
                  <td className="strong-cell">{s.reference}</td>
                  <td>{s.customer?.name ?? "Walk-in customer"}</td>
                  <td>{new Date(s.createdAt).toLocaleDateString()}</td>
                  <td className="strong-cell">{money(s.total)}</td>
                  <td>
                    <span
                      className={`pill ${s.paymentStatus === "PAID" ? "pill-green" : "pill-neutral"}`}
                    >
                      {s.paymentStatus === "PAID" ? "Paid" : "Pending"}
                    </span>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="table-empty">
                  No sales recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
