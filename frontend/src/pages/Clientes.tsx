import type React from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Edit, Eye, Plus, Search, Star, Trash2, UserRound, X } from "lucide-react";
import { CreditAccount, Customer } from "../types";
import { addCreditPayment, createCustomer, deleteCustomer, fetchCustomerById, fetchCustomers, updateCustomer, type CustomerInput } from "../services/customers";
import { getCurrentUser } from "../services/auth";
import { getErrorMessage } from "../utils/errors";

const emptyForm: CustomerInput = {
  nombre: "",
  telefono: "",
  email: "",
  empresa: "",
  ciudad: "",
  nit: "",
  direccion: "",
  notas: "",
  activo: true,
};

const money = (value: number) =>
  `Bs ${value.toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const moneyInputPattern = /^[0-9]*([.,][0-9]{0,2})?$/;
const parseMoneyInput = (value: string) => Number(value.trim().replace(",", "."));

const formatDateOnly = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("es-BO", { timeZone: "America/La_Paz" }) : "-";

export default function Clientes() {
  const user = getCurrentUser();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<"CREATE" | "EDIT" | "VIEW" | null>(null);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [form, setForm] = useState<CustomerInput>(emptyForm);
  const [paymentAccount, setPaymentAccount] = useState<CreditAccount | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"EFECTIVO" | "QR">("EFECTIVO");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCustomers(await fetchCustomers(search, true));
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCustomers();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCustomers]);

  const filtered = useMemo(() =>
    customers.filter(customer => (customer.saldoPendiente ?? 0) > 0), [customers]);

  const openCreate = () => {
    setSelected(null);
    setForm(emptyForm);
    setModalMode("CREATE");
  };

  const openEdit = (customer: Customer) => {
    setSelected(customer);
    setForm({
      nombre: customer.nombre,
      telefono: customer.telefono || "",
      email: customer.email || "",
      empresa: customer.empresa || "",
      ciudad: customer.ciudad || "",
      nit: customer.nit || "",
      direccion: customer.direccion || "",
      notas: customer.notas || "",
      activo: customer.activo,
    });
    setModalMode("EDIT");
  };

  const openView = async (customer: Customer) => {
    setOpening(customer.id);
    setError(null);
    try {
      setSelected(await fetchCustomerById(customer.id));
      setModalMode("VIEW");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setOpening(null);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      if (modalMode === "EDIT" && selected) {
        const updated = await updateCustomer(selected.id, form);
        setCustomers(prev => prev.map(item => item.id === updated.id ? updated : item));
      } else {
        const created = await createCustomer(form);
        setCustomers(prev => [created, ...prev]);
      }
      setModalMode(null);
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    }
  };

  const handleDelete = async (customer: Customer) => {
    if (user?.role !== "ADMIN") return;
    if (customer.saldoPendiente) return setError("El cliente todavía tiene saldo pendiente.");
    const archive = customer.cantidadCompras || customer.cuentas?.length;
    if (!confirm(archive ? `¿Archivar a ${customer.nombre}? Se conservarán sus ventas y pagos.` :
      `¿Eliminar definitivamente a ${customer.nombre}?`)) return;
    try {
      await deleteCustomer(customer.id);
      setCustomers(prev => prev.filter(item => item.id !== customer.id));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const openPayment = (account: CreditAccount) => {
    setError(null);
    setPaymentAccount(account);
    setError(null);
    setPaymentAmount("");
    setPaymentMethod("EFECTIVO");
    setPaymentNotes("");
  };

  const handleCreditPayment = async () => {
    setError(null);
    if (!user?.id) return setError("Debes iniciar sesion nuevamente.");
    if (!paymentAccount) return;
    const monto = parseMoneyInput(paymentAmount);
    if (!Number.isFinite(monto) || monto <= 0) return setError("Ingresa un monto de pago mayor a cero.");

    setSavingPayment(true);
    try {
      const updatedAccount = await addCreditPayment(paymentAccount.id, {
        monto,
        metodoPago: paymentMethod,
        usuarioId: user.id,
        notas: paymentNotes.trim() || null,
      });
      const updateCustomerAccount = (customer: Customer): Customer => {
        if (customer.id !== updatedAccount.clienteId) return customer;
        const cuentas = (customer.cuentas || []).map((account) =>
          account.id === updatedAccount.id ? updatedAccount : account,
        );
        const saldoPendiente = cuentas.reduce((sum, account) => sum + (account.saldo || 0), 0);
        return { ...customer, cuentas, saldoPendiente };
      };
      setCustomers((prev) => prev.map(updateCustomerAccount));
      setSelected((customer) => customer ? updateCustomerAccount(customer) : customer);
      setPaymentAccount(null);
      setPaymentAmount("");
      setPaymentNotes("");
    } catch (err: unknown) {
      setError(getErrorMessage(err));
    } finally {
      setSavingPayment(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <UserRound className="text-primary" /> {user?.role === "SELLER" ? "Clientes y créditos" : "Clientes"}
          </h2>
          <p className="text-gray-400 text-sm mt-1">Solo clientes con saldo pendiente.</p>
        </div>
        {user?.role === "ADMIN" && <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus size={18} /> Nuevo Cliente
        </button>}
      </div>

      {error && <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-red-200">{error}</div>}

      <div className="glass-panel p-4 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 w-5 h-5" />
          <input
            className="premium-input pl-10"
            placeholder="Buscar por nombre, empresa, NIT, telefono o ciudad..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && loadCustomers()}
          />
        </div>
        <button onClick={loadCustomers} className="btn-secondary">Buscar</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Metric title="Clientes con deuda" value={filtered.length} />
        <Metric title="Total pendiente" value={money(filtered.reduce((sum, c) => sum + (c.saldoPendiente ?? 0), 0))} />
      </div>

      <div className="glass-panel">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-grafito-800/80 border-b border-gray-700 text-sm uppercase text-gray-400">
              <tr>
                <th className="p-4">Cliente</th>
                <th className="p-4">Contacto</th>
                <th className="p-4">Ciudad / NIT</th>
                <th className="p-4 text-right">Total gastado</th>
                <th className="p-4 text-right">Saldo</th>
                <th className="p-4">Estado</th>
                <th className="p-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {loading ? (
                <tr><td className="p-6 text-gray-400" colSpan={7}>Cargando clientes...</td></tr>
              ) : !filtered.length ? (
                <tr><td colSpan={7} className="p-6 text-gray-400">{search ? "No hay clientes con deuda para esta búsqueda." : "No hay saldos pendientes."}</td></tr>
              ) : filtered.map(customer => (
                <tr key={customer.id} className="hover:bg-grafito-800/50">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                        <Building2 size={18} />
                      </div>
                      <div>
                        <p className="font-semibold text-white">{customer.nombre}</p>
                        <p className="text-sm text-gray-400">{customer.empresa || "Sin empresa"}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-4 text-gray-300">
                    <p>{customer.telefono || "Sin telefono"}</p>
                    <p className="text-sm text-gray-500">{customer.email || "Sin email"}</p>
                  </td>
                  <td className="p-4 text-gray-300">
                    <p>{customer.ciudad || "Sin ciudad"}</p>
                    <p className="text-sm text-gray-500">NIT {customer.nit || "-"}</p>
                  </td>
                  <td className="p-4 text-right font-semibold text-primary-light">Bs {(customer.totalGastado || 0).toLocaleString()}</td>
                  <td className={`p-4 text-right font-semibold ${(customer.saldoPendiente || 0) > 0 ? "text-red-300" : "text-gray-300"}`}>
                    Bs {(customer.saldoPendiente || 0).toLocaleString()}
                  </td>
                  <td className="p-4">
                    {customer.clienteFrecuente ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-yellow-500/30 bg-yellow-500/10 px-2 py-1 text-xs text-yellow-300">
                        <Star size={13} /> Frecuente
                      </span>
                    ) : (
                      <span className="rounded-full border border-gray-600 px-2 py-1 text-xs text-gray-400">Regular</span>
                    )}
                  </td>
                  <td className="p-4">
                    <div className="flex justify-end gap-1">
                      <button disabled={!!opening} onClick={() => openView(customer)} className="btn-secondary flex items-center gap-2">
                        <Eye size={16} />{opening === customer.id ? "Abriendo…" : customer.saldoPendiente ? "Ver y cobrar" : "Ver"}
                      </button>
                      {user?.role === "ADMIN" && <button onClick={() => openEdit(customer)} className="p-2 text-gray-400 hover:text-white hover:bg-grafito-700 rounded-lg"><Edit size={16} /></button>}
                      {user?.role === "ADMIN" && <button title={customer.cantidadCompras ? "Archivar cliente" : "Eliminar cliente"} onClick={() => handleDelete(customer)} className="p-2 text-gray-400 hover:text-accent hover:bg-accent/10 rounded-lg"><Trash2 size={16} /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalMode && (
        <CustomerModal
          mode={modalMode}
          customer={selected}
          form={form}
          setForm={setForm}
          onPayCredit={openPayment}
          onClose={() => setModalMode(null)}
          onSubmit={handleSubmit}
        />
      )}
      {paymentAccount && (
        <CreditPaymentModal
          error={error}
          customerName={selected?.nombre || ""}
          account={paymentAccount}
          amount={paymentAmount}
          method={paymentMethod}
          notes={paymentNotes}
          saving={savingPayment}
          onAmountChange={setPaymentAmount}
          onMethodChange={setPaymentMethod}
          onNotesChange={setPaymentNotes}
          onClose={() => { setError(null); setPaymentAccount(null); }}
          onConfirm={handleCreditPayment}
        />
      )}
    </div>
  );
}

function Metric({ title, value }: { title: string; value: string | number }) {
  return (
    <div className="glass-panel p-4">
      <p className="text-sm text-gray-400">{title}</p>
      <p className="text-2xl font-bold text-white mt-1">{value}</p>
    </div>
  );
}

function CustomerModal({
  mode,
  customer,
  form,
  setForm,
  onPayCredit,
  onClose,
  onSubmit,
}: {
  mode: "CREATE" | "EDIT" | "VIEW";
  customer: Customer | null;
  form: CustomerInput;
  setForm: React.Dispatch<React.SetStateAction<CustomerInput>>;
  onPayCredit: (account: CreditAccount) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const readonly = mode === "VIEW";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border border-gray-700 bg-grafito-800 shadow-premium">
        <div className="flex items-center justify-between border-b border-gray-700 p-5">
          <h3 className="text-xl font-bold text-white">{mode === "CREATE" ? "Nuevo Cliente" : mode === "EDIT" ? "Editar Cliente" : "Detalle Cliente"}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X size={22} /></button>
        </div>

        {readonly && customer ? (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-1 space-y-3">
              <Info label="Nombre" value={customer.nombre} />
              <Info label="Empresa" value={customer.empresa} />
              <Info label="Telefono" value={customer.telefono} />
              <Info label="Email" value={customer.email} />
              <Info label="Ciudad" value={customer.ciudad} />
              <Info label="NIT" value={customer.nit} />
              <Info label="Direccion" value={customer.direccion} />
              <Info label="Notas" value={customer.notas} />
            </div>
            <div className="lg:col-span-2 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <Metric title="Compras" value={customer.cantidadCompras || 0} />
                <Metric title="Gastado" value={`Bs ${(customer.totalGastado || 0).toLocaleString()}`} />
                <Metric title="Deuda" value={`Bs ${(customer.saldoPendiente || 0).toLocaleString()}`} />
              </div>
              <h4 className="font-semibold text-white">Créditos y abonos</h4>
              {!customer.cuentas?.length && <p className="text-gray-400">Sin créditos registrados.</p>}
              {customer.cuentas?.map(account => (
                <article key={account.id} className="space-y-3 rounded-xl border border-gray-700 p-4 text-sm text-gray-300">
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong className="text-white">Venta #{account.ventaId.slice(-8)} · {formatDateOnly(account.createdAt)}</strong>
                    <span>{account.venta?.sucursal?.nombre}</span>
                  </div>
                  {account.venta?.detalles?.map(item => (
                    <div key={item.id} className="flex justify-between gap-2">
                      <span>{item.cantidad} × {item.descripcion || item.producto?.descripcion || "Servicio"}</span>
                      <span>{money(item.subtotal)}</span>
                    </div>
                  ))}
                  <div className="flex flex-wrap justify-between gap-3 rounded-lg bg-grafito-900 p-3">
                    <span>Total<br/>{money(account.montoTotal)}</span>
                    <span className="text-green-300">Pagado<br/>{money(account.montoPagado)}</span>
                    <strong className="text-primary-light">Saldo<br/>{money(account.saldo)}</strong>
                  </div>
                  {!account.pagos?.length && <p>Sin pagos registrados.</p>}
                  {account.pagos?.map(payment => (
                    <div key={payment.id} className="flex justify-between gap-2 border-b border-gray-700 pb-2">
                      <div>{payment.notas === "Adelanto en efectivo al realizar la venta" ? "Anticipo" : "Pago"} · {formatDateOnly(payment.createdAt)} · {payment.metodoPago}
                        <p className="text-gray-400">Recibió {payment.usuario?.nombre || "—"} {payment.usuario && (payment.usuario.role === "ADMIN" ? "· Administración" : "· Vendedor")}</p>
                        {payment.notas && <p className="break-words text-xs">{payment.notas}</p>}
                      </div>
                      <span className="text-green-300">{money(payment.monto)}</span>
                    </div>
                  ))}
                  {account.saldo > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{account.estado} · Vence {formatDateOnly(account.fechaVencimiento)}</span>
                      <button type="button" onClick={() => onPayCredit(account)} className="btn-primary">Registrar cobro</button>
                    </div>
                  ) : <strong className="text-green-300">Cuenta saldada</strong>}
                </article>
              ))}
              <div className="rounded-xl border border-gray-700 overflow-hidden">
                <div className="bg-grafito-900/60 p-3 font-semibold text-white">Ultimos pedidos</div>
                {(customer.ultimosPedidos || customer.ventas || []).length === 0 ? (
                  <p className="p-4 text-gray-400">Sin compras registradas.</p>
                ) : (
                  <div className="divide-y divide-gray-800">
                    {(customer.ultimosPedidos || customer.ventas || []).map((sale) => (
                      <div key={sale.id} className="p-3 flex justify-between text-gray-300">
                        <span>{new Date(sale.createdAt).toLocaleDateString()} · {sale.tipoVenta}</span>
                        <span className="text-primary-light font-semibold">Bs {sale.total.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Nombre" value={form.nombre} onChange={v => setForm(f => ({ ...f, nombre: v }))} required />
              <Field label="Telefono" value={form.telefono || ""} onChange={v => setForm(f => ({ ...f, telefono: v }))} />
              <Field label="Email" type="email" value={form.email || ""} onChange={v => setForm(f => ({ ...f, email: v }))} />
              <Field label="Empresa" value={form.empresa || ""} onChange={v => setForm(f => ({ ...f, empresa: v }))} />
              <Field label="Ciudad" value={form.ciudad || ""} onChange={v => setForm(f => ({ ...f, ciudad: v }))} />
              <Field label="NIT" value={form.nit || ""} onChange={v => setForm(f => ({ ...f, nit: v }))} />
              <Field label="Direccion" value={form.direccion || ""} onChange={v => setForm(f => ({ ...f, direccion: v }))} />
              <Field label="Notas" value={form.notas || ""} onChange={v => setForm(f => ({ ...f, notas: v }))} />
            </div>
            <div className="flex justify-end gap-3 border-t border-gray-700 pt-4">
              <button type="button" onClick={onClose} className="btn-secondary">Cancelar</button>
              <button type="submit" className="btn-primary">Guardar</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function Field({ label, value, onChange, type = "text", required = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-gray-300">{label}</span>
      <input className="premium-input" type={type} value={value} onChange={(e) => onChange(e.target.value)} required={required} />
    </label>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="rounded-lg border border-gray-700 bg-grafito-900/40 p-3">
      <p className="text-xs uppercase text-gray-500">{label}</p>
      <p className="text-gray-100 mt-1">{value || "-"}</p>
    </div>
  );
}

function CreditPaymentModal({
  error, customerName,
  account,
  amount,
  method,
  notes,
  saving,
  onAmountChange,
  onMethodChange,
  onNotesChange,
  onClose,
  onConfirm,
}: {
  error: string | null;
  customerName: string;
  account: CreditAccount;
  amount: string;
  method: "EFECTIVO" | "QR";
  notes: string;
  saving: boolean;
  onAmountChange: (value: string) => void;
  onMethodChange: (value: "EFECTIVO" | "QR") => void;
  onNotesChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const receiver = getCurrentUser();
  const received = Math.round(parseMoneyInput(amount) * 100);
  const remaining = Math.round(account.saldo * 100) - received;
  const valid = received > 0 && remaining >= 0;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={saving ? undefined : onClose} />
      <div className="relative max-h-[90vh] overflow-y-auto w-full max-w-md rounded-2xl border border-gray-700 bg-grafito-800 shadow-premium">
        <div className="flex items-center justify-between border-b border-gray-700 p-5">
          <div>
            <h3 className="text-xl font-bold text-white">{receiver?.role === "ADMIN" ? "Cobro directo" : "Registrar cobro"} · {customerName}</h3>
            <p className="text-sm text-gray-400">Saldo pendiente {money(account.saldo || 0)}</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="text-gray-400 hover:text-white disabled:opacity-50">
            <X size={22} />
          </button>
        </div>
        <div className="space-y-4 p-5">
          <label className="block text-sm text-gray-300">
            <span className="mb-1 block">Monto recibido (Bs)</span>
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(event) => {
                const value = event.target.value;
                if (moneyInputPattern.test(value)) onAmountChange(value);
              }}
              className="premium-input"
            />
          </label>
          <div className="flex justify-between gap-2 text-sm">
            <button type="button" className="text-primary-light" onClick={() => onAmountChange(account.saldo.toFixed(2))}>Cobrar todo</button>
            <strong>{remaining < 0 ? "Excede el saldo" : valid ? "Nuevo saldo " + money(remaining / 100) : ""}</strong>
          </div>
          <p className="text-sm text-gray-300">Venta #{account.ventaId.slice(-8)} · {account.venta?.sucursal?.nombre} · Recibe {receiver?.nombre}</p>
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            {(["EFECTIVO", "QR"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onMethodChange(item)}
                className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                  method === item
                    ? "border-primary/60 bg-primary/15 text-primary-light"
                    : "border-gray-700 bg-grafito-900 text-gray-300 hover:border-gray-500"
                }`}
              >
                {item === "EFECTIVO" ? "Efectivo" : "QR"}
              </button>
            ))}
          </div>
          <label className="block text-sm text-gray-300">
            <span className="mb-1 block">Nota opcional</span>
            <textarea value={notes} onChange={(event) => onNotesChange(event.target.value)} className="premium-input min-h-20" />
          </label>
        </div>
        <div className="flex flex-col-reverse gap-3 border-t border-gray-700 p-5 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary disabled:opacity-50">Cancelar</button>
          <button type="button" onClick={onConfirm} disabled={saving || !valid} className="btn-primary disabled:opacity-60">
            {saving ? "Guardando..." : remaining === 0 ? "Saldar cuenta" : "Registrar abono"}
          </button>
        </div>
      </div>
    </div>
  );
}
