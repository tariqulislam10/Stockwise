import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { api } from "./api.js";

const titleCopy = {
  Products: ["Products", "A clear view of every item, price, and stock level."],
  Categories: ["Categories", "Keep your catalog organized and easy to browse."],
  Customers: ["Customers", "Build a useful record of the people who buy from you."],
  Stock: ["Stock movements", "Follow every adjustment from arrival to dispatch."],
  Sales: ["Sales", "Review orders and keep each sale connected to inventory."],
  Payments: ["Payments", "See payments recorded against your sales."],
  Reports: ["Reports & exports", "Download clean, current records for your business."],
  Team: ["People & access", "Manage your team and their workspace roles."],
};

const endpoints = {
  Products: "/products",
  Categories: "/categories",
  Customers: "/customers",
  Stock: "/stock",
  Sales: "/sales",
  Payments: "/payments",
  Team: "/users",
};

const singularNames = {
  Products: "product",
  Categories: "category",
  Customers: "customer",
  Stock: "movement",
  Sales: "sale",
  Payments: "payment",
  Team: "person",
};

const money = (value) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const shortDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";

export default function WorkspaceSection({
  section,
  user,
  onError,
  onChanged,
  refresh,
}) {
  const [rows, setRows] = useState([]);
  const [reportData, setReportData] = useState({ products: [], sales: [], stock: [] });
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [choices, setChoices] = useState({ products: [], categories: [], customers: [], sales: [] });
  const [saving, setSaving] = useState(false);

  const canEdit =
    (["ADMIN", "VENDOR"].includes(user.role) &&
      ["Products", "Categories", "Customers", "Stock", "Sales", "Payments"].includes(section)) ||
    (user.role === "ADMIN" && section === "Team");
  const canDelete = user.role === "ADMIN" && ["Products", "Categories", "Customers"].includes(section);

  useEffect(() => {
    setQuery("");
  }, [section]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    onError("");

    const load = async () => {
      try {
        if (section === "Reports") {
          const products = await api("/products");
          const [sales, stock] = user.role === "USER"
            ? [[], []]
            : await Promise.all([api("/sales"), api("/stock")]);
          if (active) {
            setReportData({ products, sales, stock });
            setRows(products);
          }
        } else {
          const result = await api(endpoints[section]);
          if (active) setRows(result);
        }
      } catch (error) {
        if (active) {
          setRows([]);
          setLoadError(error.message || "Could not load this section.");
          onError(error.message || "Could not load this section.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [section, refresh, user.role]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => JSON.stringify(row).toLowerCase().includes(needle));
  }, [rows, query]);

  async function loadChoices(targetSection) {
    try {
      const next = {};
      if (["Stock", "Sales"].includes(targetSection)) next.products = await api("/products");
      if (targetSection === "Products") next.categories = await api("/categories");
      if (targetSection === "Sales") next.customers = await api("/customers");
      if (targetSection === "Payments") next.sales = await api("/sales");
      setChoices((current) => ({ ...current, ...next }));
    } catch (error) {
      onError(error.message || "Could not load form options.");
    }
  }

  function openCreate() {
    setEditing(null);
    setForm(defaultForm(section));
    setModal(true);
    loadChoices(section);
  }

  function openEdit(row) {
    setEditing(row);
    loadChoices(section);
    setForm({
      sku: row.sku || "",
      name: row.name || "",
      description: row.description || "",
      price: row.price ?? "",
      costPrice: row.costPrice ?? "0",
      reorderLevel: row.reorderLevel ?? "5",
      categoryId: row.categoryId || "",
      email: row.email || "",
      phone: row.phone || "",
      role: row.role || "USER",
      active: row.active ?? true,
    });
    setModal(true);
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    onError("");
    try {
      let payload = { ...form };
      if (section === "Products") {
        payload = {
          ...payload,
          price: Number(payload.price),
          costPrice: Number(payload.costPrice || 0),
          reorderLevel: Number(payload.reorderLevel || 0),
          categoryId: payload.categoryId || null,
        };
      } else if (section === "Stock") {
        payload = { productId: payload.productId, kind: payload.kind, quantity: Number(payload.quantity), note: payload.note };
      } else if (section === "Sales") {
        payload = { customerId: payload.customerId || null, items: [{ productId: payload.productId, quantity: Number(payload.quantity) }] };
      } else if (section === "Payments") {
        payload = { saleId: payload.saleId, amount: Number(payload.amount), method: payload.method, reference: payload.reference || undefined };
      } else if (section === "Customers") {
        payload = {
          ...payload,
          email: payload.email || (editing ? null : ""),
          phone: payload.phone || (editing ? null : undefined),
        };
      } else if (section === "Team" && !editing) {
        payload = { ...payload, role: payload.role || "USER" };
      }

      const endpoint = endpoints[section];
      const response = await api(editing ? `${endpoint}/${editing.id}` : endpoint, {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      setModal(false);
      setEditing(null);
      setForm({});
      onChanged();
      if (!editing && response && section !== "Sales") setRows((current) => [response, ...current]);
    } catch (error) {
      onError(error.message || "Could not save this record.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(row) {
    if (!window.confirm(`Delete ${row.name || row.sku || "this record"}?`)) return;
    try {
      await api(`${endpoints[section]}/${row.id}`, { method: "DELETE" });
      setRows((current) => current.filter((item) => item.id !== row.id));
      onChanged();
    } catch (error) {
      onError(error.message || "Could not delete this record.");
    }
  }

  function exportExcel(records, filename) {
    if (!records.length) {
      onError("There are no records to export yet.");
      return;
    }
    const sheet = XLSX.utils.json_to_sheet(records);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Stockwise report");
    XLSX.writeFile(book, `stockwise-${filename}.xlsx`);
  }

  const [heading, description] = titleCopy[section] || [section, "Manage your workspace records."];
  const showSearch = section !== "Reports";

  return (
    <>
      <div className="page-head workspace-page-head">
        <div>
          <span className="eyebrow">WORKSPACE / {section.toUpperCase()}</span>
          <h1>{heading}</h1>
          <p>{description}</p>
        </div>
      <div className="workspace-head-actions">
          {section === "Reports" && (
            <button className="secondary-button" onClick={() => window.print()}>
              <span aria-hidden="true">▧</span> Save as PDF
            </button>
          )}
          {canEdit && section !== "Reports" && (
            <button className="primary-button" onClick={openCreate}>
              <span aria-hidden="true">＋</span> Add {singularNames[section]}
            </button>
          )}
        </div>
      </div>

      {section === "Reports" ? (
        <ReportsPanel data={reportData} role={user.role} onExport={exportExcel} />
      ) : (
        <section className="panel data-panel workspace-data-panel">
          <div className="data-toolbar">
            <div className="data-toolbar-copy">
              <h2>{section === "Stock" ? "Movement history" : `${heading} list`}</h2>
              <p>{loading ? "Syncing the latest records…" : `${filtered.length} ${filtered.length === 1 ? "record" : "records"}`}</p>
            </div>
            <div className="data-toolbar-controls">
              {showSearch && (
                <label className="search workspace-search">
                  <span aria-hidden="true">⌕</span>
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${section.toLowerCase()}…`} aria-label={`Search ${section.toLowerCase()}`} />
                </label>
              )}
              <button className="secondary-button compact-button" onClick={() => onChanged()} disabled={loading}>
                <span aria-hidden="true">↻</span> Refresh
              </button>
            </div>
          </div>
          {loading ? (
            <div className="table-loading"><span className="loading-spinner" /> Loading {section.toLowerCase()}…</div>
          ) : loadError ? (
            <div className="empty-state"><div className="empty-illustration error-illustration"><span aria-hidden="true">!</span></div><h3>We couldn’t load this section</h3><p>{loadError}</p><button className="secondary-button" onClick={() => onChanged()}>Try again</button></div>
          ) : filtered.length ? (
            <div className="table-scroll workspace-table-scroll">
              <table className="workspace-table">
                <thead><tr>{tableHeaders(section).map((label) => <th key={label}>{label}</th>)}{(canEdit || canDelete) && <th className="actions-heading">ACTIONS</th>}</tr></thead>
                <tbody>{filtered.map((row) => <tr key={row.id}>{renderCells(section, row)}{(canEdit || canDelete) && <td className="row-actions">{canEdit && ["Products", "Categories", "Customers", "Team"].includes(section) && <button className="row-action" onClick={() => openEdit(row)} aria-label={`Edit ${row.name || row.email}`}>Edit</button>}{canDelete && <button className="row-action danger-action" onClick={() => remove(row)} aria-label={`Delete ${row.name || row.sku}`}>Delete</button>}</td>}</tr>)}</tbody>
              </table>
            </div>
          ) : (
            <EmptyState section={section} query={query} canEdit={canEdit} onCreate={openCreate} />
          )}
          {!loading && filtered.length > 0 && <div className="table-foot workspace-table-foot"><span>Showing {filtered.length} of {rows.length} records</span><span>Updated moments ago</span></div>}
        </section>
      )}

      {modal && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false); }}>
          <form className="modal workspace-modal" onSubmit={save}>
            <div className="modal-head">
              <div><span className="eyebrow">{editing ? "UPDATE RECORD" : "NEW RECORD"}</span><h2>{editing ? `Edit ${singularNames[section]}` : `Add ${section === "Stock" ? "stock movement" : section === "Team" ? "team member" : singularNames[section]}`}</h2></div>
              <button type="button" className="close-button" onClick={() => setModal(false)} aria-label="Close dialog">×</button>
            </div>
            <FormFields section={section} form={form} setForm={setForm} choices={choices} editing={Boolean(editing)} />
            <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModal(false)}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Create record"}</button></div>
          </form>
        </div>
      )}
    </>
  );
}

function defaultForm(section) {
  if (section === "Products") return { sku: "", name: "", description: "", price: "", costPrice: "0", quantity: "0", reorderLevel: "5", categoryId: "" };
  if (section === "Stock") return { productId: "", kind: "IN", quantity: "1", note: "" };
  if (section === "Sales") return { customerId: "", productId: "", quantity: "1" };
  if (section === "Payments") return { saleId: "", amount: "", method: "Cash", reference: "" };
  if (section === "Team") return { name: "", email: "", password: "", role: "USER" };
  return {};
}

function tableHeaders(section) {
  const headers = {
    Products: ["PRODUCT", "SKU", "CATEGORY", "ON HAND", "UNIT PRICE", "STOCK STATUS"],
    Categories: ["CATEGORY", "DESCRIPTION", "PRODUCTS", "ADDED"],
    Customers: ["CUSTOMER", "EMAIL", "PHONE", "TOTAL SALES", "ADDED"],
    Stock: ["PRODUCT", "MOVEMENT", "QUANTITY", "NOTE", "RECORDED BY", "DATE"],
    Sales: ["REFERENCE", "CUSTOMER", "ITEMS", "TOTAL", "PAYMENT", "DATE"],
    Payments: ["SALE", "CUSTOMER", "METHOD", "AMOUNT", "REFERENCE", "DATE"],
    Team: ["TEAM MEMBER", "EMAIL", "ROLE", "STATUS", "JOINED"],
  };
  return headers[section] || [];
}

function renderCells(section, row) {
  if (section === "Products") {
    const low = row.quantity <= row.reorderLevel;
    return <><td><div className="record-primary"><span className="record-icon product-record-icon">◫</span><span><b>{row.name}</b><small>{row.description || "Inventory item"}</small></span></div></td><td className="mono-cell">{row.sku}</td><td>{row.category?.name || "Uncategorized"}</td><td className="number-cell">{row.quantity}</td><td className="strong-cell">{money(row.price)}</td><td><span className={`status-chip ${low ? "status-warn" : "status-good"}`}><i />{row.quantity === 0 ? "Out of stock" : low ? "Low stock" : "In stock"}</span></td></>;
  }
  if (section === "Categories") return <><td><div className="record-primary"><span className="record-icon category-record-icon">▤</span><b>{row.name}</b></div></td><td className="secondary-cell">{row.description || "No description added"}</td><td><span className="count-chip">{row._count?.products ?? 0} items</span></td><td>{shortDate(row.createdAt)}</td></>;
  if (section === "Customers") return <><td><div className="record-primary"><span className="avatar table-avatar">{(row.name || "?").slice(0, 1).toUpperCase()}</span><b>{row.name}</b></div></td><td>{row.email || "—"}</td><td>{row.phone || "—"}</td><td><span className="count-chip">{row._count?.sales ?? 0}</span></td><td>{shortDate(row.createdAt)}</td></>;
  if (section === "Stock") return <><td><div className="record-primary"><span className="record-icon product-record-icon">◫</span><span><b>{row.product?.name || "Deleted product"}</b><small>{row.product?.sku || "—"}</small></span></div></td><td><span className={`movement-chip ${row.kind === "IN" ? "movement-in" : "movement-out"}`}>{row.kind === "IN" ? "↙ Stock in" : "↗ Stock out"}</span></td><td className="number-cell">{row.kind === "IN" ? "+" : "−"}{row.quantity}</td><td className="secondary-cell">{row.note || "—"}</td><td>{row.user?.name || "—"}</td><td>{shortDate(row.createdAt)}</td></>;
  if (section === "Sales") return <><td className="mono-cell">{row.reference}</td><td>{row.customer?.name || "Walk-in customer"}</td><td><span className="count-chip">{row.items?.length ?? 0} items</span></td><td className="strong-cell">{money(row.total)}</td><td><span className={`status-chip ${row.paymentStatus === "PAID" ? "status-good" : "status-warn"}`}><i />{row.paymentStatus === "PAID" ? "Paid" : "Pending"}</span></td><td>{shortDate(row.createdAt)}</td></>;
  if (section === "Payments") return <><td className="mono-cell">{row.sale?.reference || "Sale"}</td><td>{row.sale?.customer?.name || "Walk-in customer"}</td><td><span className="method-chip">{row.method}</span></td><td className="strong-cell">{money(row.amount)}</td><td className="secondary-cell">{row.reference || "—"}</td><td>{shortDate(row.createdAt)}</td></>;
  return <><td><div className="record-primary"><span className="avatar table-avatar">{(row.name || "?").slice(0, 1).toUpperCase()}</span><b>{row.name}</b></div></td><td>{row.email}</td><td><span className="role-pill">{row.role}</span></td><td><span className={`status-chip ${row.active ? "status-good" : "status-neutral"}`}><i />{row.active ? "Active" : "Inactive"}</span></td><td>{shortDate(row.createdAt)}</td></>;
}

function EmptyState({ section, query, canEdit, onCreate }) {
  const copy = query
    ? [`No ${section.toLowerCase()} found`, "Try a different search or clear the search field."]
    : {
        Products: ["Your catalog is ready for its first item", "Add a product to track pricing, stock levels, and reorder points."],
        Categories: ["Give your catalog some structure", "Create categories to group related products together."],
        Customers: ["Your customer list starts here", "Add customer details so each sale can be connected to a person."],
        Stock: ["No stock activity yet", "Record an incoming shipment or an outgoing adjustment to start the ledger."],
        Sales: ["No sales recorded yet", "Create a sale and Stockwise will deduct the items from inventory."],
        Payments: ["No payments recorded yet", "Record a payment against a sale to keep payment status current."],
        Team: ["Your team list is empty", "Add a teammate and choose the right workspace role."],
      }[section] || ["Nothing to show yet", "New records will appear here when they are available."];
  return <div className="empty-state"><div className="empty-illustration"><span>{query ? "⌕" : sectionIcon(section)}</span><i /><i /></div><h3>{copy[0]}</h3><p>{copy[1]}</p>{canEdit && !query && <button className="primary-button" onClick={onCreate}><span aria-hidden="true">＋</span> Add first {singularNames[section]}</button>}</div>;
}

function sectionIcon(section) {
  return { Products: "◫", Categories: "▤", Customers: "♙", Stock: "↕", Sales: "↗", Payments: "$", Team: "♧" }[section] || "▧";
}

function ReportsPanel({ data, role, onExport }) {
  const products = data.products || [];
  const lowStock = products.filter((product) => product.quantity <= product.reorderLevel);
  const inventoryRows = products.map((product) => ({ SKU: product.sku, Product: product.name, Category: product.category?.name || "Uncategorized", Quantity: product.quantity, "Reorder level": product.reorderLevel, "Unit price": Number(product.price), "Inventory value": Number(product.price) * product.quantity }));
  const salesRows = (data.sales || []).map((sale) => ({ Reference: sale.reference, Customer: sale.customer?.name || "Walk-in customer", Date: shortDate(sale.createdAt), Items: sale.items?.length ?? 0, Total: Number(sale.total), Status: sale.paymentStatus }));
  const movementRows = (data.stock || []).map((movement) => ({ Product: movement.product?.name || "Deleted product", SKU: movement.product?.sku || "", Type: movement.kind, Quantity: movement.quantity, Note: movement.note || "", Date: shortDate(movement.createdAt) }));
  const cards = [
    { icon: "◫", tone: "green", title: "Inventory snapshot", description: "Current product quantities, reorder points, and stock value.", count: `${products.length} products`, records: inventoryRows, name: "inventory" },
    { icon: "↗", tone: "amber", title: "Sales performance", description: "Sales totals, customers, item counts, and payment status.", count: `${(data.sales || []).length} sales`, records: salesRows, name: "sales", restricted: role === "USER" },
    { icon: "↕", tone: "blue", title: "Stock movement log", description: "A dated record of stock received and stock dispatched.", count: `${(data.stock || []).length} movements`, records: movementRows, name: "stock-movements", restricted: role === "USER" },
  ];
  return <>
    <div className="report-summary-grid"><div className="report-summary-card"><span className="report-summary-icon green">◫</span><div><small>ACTIVE CATALOG</small><strong>{products.length}</strong><span>products tracked</span></div></div><div className="report-summary-card"><span className="report-summary-icon amber">!</span><div><small>REORDER WATCH</small><strong>{lowStock.length}</strong><span>items at or below reorder level</span></div></div><div className="report-summary-card"><span className="report-summary-icon blue">$</span><div><small>INVENTORY VALUE</small><strong>{money(products.reduce((sum, product) => sum + Number(product.price) * product.quantity, 0))}</strong><span>based on current unit prices</span></div></div></div>
    <div className="report-section-title"><div><span className="eyebrow">DOWNLOAD CENTER</span><h2>Business reports</h2><p>Export a spreadsheet or prepare a print-friendly report.</p></div></div>
    <div className="report-grid polished-report-grid">{cards.map((card) => <article className="report-card polished-report-card" key={card.name}><div className={`report-card-icon ${card.tone}`}>{card.icon}</div><span className="report-record-count">{card.count}</span><h2>{card.title}</h2><p>{card.restricted ? "Sales and stock reports are available to admin and vendor accounts." : card.description}</p><button className="text-button report-export-button" disabled={card.restricted} onClick={() => onExport(card.records, card.name)}>Export Excel <span>↗</span></button></article>)}</div>
  </>;
}

function FormFields({ section, form, setForm, choices, editing }) {
  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  const text = (name, label, options = {}) => <label className="field" key={name}>{label}<input value={form[name] ?? ""} onChange={(event) => set(name, event.target.value)} type={options.type || "text"} min={options.min} minLength={options.minLength} step={options.step} autoComplete={options.autoComplete} required={options.required !== false} placeholder={options.placeholder || ""} /></label>;
  const select = (name, label, options, required = true) => <label className="field" key={name}>{label}<select value={form[name] ?? ""} onChange={(event) => set(name, event.target.value)} required={required}><option value="">{required ? `Choose ${label.toLowerCase()}` : "No customer selected"}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
  if (section === "Products") return <><div className="form-row">{text("name", "Product name")}{text("sku", "SKU")}</div>{text("description", "Description", { required: false })}<div className="form-row">{text("price", "Unit price", { type: "number", min: 0, step: "0.01" })}{text("costPrice", "Cost price", { type: "number", min: 0, step: "0.01" })}</div>{!editing && <div className="form-row">{text("quantity", "Opening quantity", { type: "number", min: 0, step: 1 })}{text("reorderLevel", "Reorder level", { type: "number", min: 0, step: 1 })}</div>}{editing && text("reorderLevel", "Reorder level", { type: "number", min: 0, step: 1 })}{select("categoryId", "Category", choices.categories.map((category) => ({ value: category.id, label: category.name })), false)}</>;
  if (section === "Categories") return <>{text("name", "Category name")}{text("description", "Description", { required: false })}</>;
  if (section === "Customers") return <>{text("name", "Customer name")}<div className="form-row">{text("email", "Email address", { type: "email", required: false })}{text("phone", "Phone number", { required: false })}</div></>;
  if (section === "Stock") return <>{select("productId", "Product", choices.products.map((product) => ({ value: product.id, label: `${product.name} · ${product.quantity} in stock` })))}<div className="form-row">{select("kind", "Movement", [{ value: "IN", label: "Stock in" }, { value: "OUT", label: "Stock out" }])}{text("quantity", "Quantity", { type: "number", min: 1, step: 1 })}</div>{text("note", "Note", { required: false })}</>;
  if (section === "Sales") return <>{select("productId", "Product", choices.products.map((product) => ({ value: product.id, label: `${product.name} · ${product.quantity} available` })))}<div className="form-row">{select("customerId", "Customer", choices.customers.map((customer) => ({ value: customer.id, label: customer.name })), false)}{text("quantity", "Quantity", { type: "number", min: 1, step: 1 })}</div></>;
  if (section === "Payments") return <>{select("saleId", "Sale", choices.sales.map((sale) => ({ value: sale.id, label: `${sale.reference} · ${money(sale.total)}` })))}<div className="form-row">{text("amount", "Amount", { type: "number", min: 0.01, step: "0.01" })}{text("method", "Payment method", { placeholder: "Cash, bank transfer…" })}</div>{text("reference", "Payment reference", { required: false })}</>;
  if (section === "Team") return <>{text("name", "Full name")}{text("email", "Email address", { type: "email", autoComplete: "email" })}{!editing && text("password", "Temporary password", { type: "password", minLength: 10, autoComplete: "new-password", placeholder: "At least 10 characters" })}{select("role", "Role", [{ value: "USER", label: "User · View workspace" }, { value: "VENDOR", label: "Vendor · Manage inventory" }, { value: "ADMIN", label: "Admin · Full access" }])}</>;
  return null;
}
