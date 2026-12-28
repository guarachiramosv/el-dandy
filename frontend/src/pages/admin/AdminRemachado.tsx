import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Hammer,
  History,
  Layers,
  Nut,
  PackageCheck,
  Pencil,
  Plus,
  Printer,
  RefreshCcw,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import type { RemachadoMedida, RemachadoRemache, RemachadoMovimiento } from "../../types";
import {
  fetchRemachadoSummary,
  fetchMovements,
  createRemachadoMedida,
  createRemachadoRemache,
  updateRemachadoMedida,
  updateRemachadoRemache,
  adjustRemachadoMedidaStock,
  adjustRemachadoRemacheStock,
  type RemachadoSummary,
  type MovementQuery,
} from "../../services/remachado";
import { getErrorMessage } from "../../utils/errors";
import { printHistorialReporte } from "./remachadoReport";
import "./remachadoAdmin.css";

type Item = RemachadoMedida | RemachadoRemache;
type Popup = { action: "add" } | { action: "edit" | "remove"; item: Item };
const rivet = (x: Item): x is RemachadoRemache => "codigo" in x;
const stock = (x: Item) => (rivet(x) ? x.stock : x.stockJuegos);
const minimum = (x: Item) => (rivet(x) ? x.stockMinimo : x.stockMinimoJuegos);
const nameOf = (x: Item) => (rivet(x) ? x.codigo : x.medida);
const description = (x: Item) => (rivet(x) ? x.nombre : x.descripcion);
const units = (x: Item) => (rivet(x) ? "unidades" : "juegos");
const num = (n: number) => n.toLocaleString("es-BO");
const date = (s?: string) =>
  s
    ? new Date(s).toLocaleDateString("es-BO", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "America/La_Paz",
      })
    : "—";
const time = (s: string) =>
  new Date(s).toLocaleTimeString("es-BO", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/La_Paz",
  });
const tabNames = ["Balatas", "Remaches", "Historial general"];
const tabs = [Layers, Nut, History];

export default function AdminRemachado() {
  const [data, setData] = useState<RemachadoSummary>();
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState("");
  const [showStock, setShowStock] = useState(false);
  const [popup, setPopup] = useState<Popup>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const rem = tab === 1;
  const list: Item[] = data ? (rem ? data.remaches : data.medidas) : [];
  const item = list.find((x) => x.id === selected);
  const filtered = list.filter(
    (x) =>
      [nameOf(x), description(x), x.medida].join(" ").toLowerCase().includes(search.trim().toLowerCase()) &&
      (!filter || (filter === "zero" ? stock(x) === 0 : stock(x) <= minimum(x))),
  );
  const busy = saving || loading;
  useEffect(() => {
    let active = true;
    fetchRemachadoSummary()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((e) => {
        if (active) setError(getErrorMessage(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  function refresh() {
    setError("");
    setLoading(true);
    setRevision((r) => r + 1);
  }
  function open(id = "", add = false) {
    setSelected(id);
    setShowStock(add);
    setError("");
    setNotice("");
  }
  function changeTab(t: number) {
    setTab(t);
    setSearch("");
    setFilter("");
    open();
  }
  function dialog(next?: Popup) {
    setError("");
    setNotice("");
    setPopup(next);
  }
  async function save(operation: () => Promise<Item>, message: string, focus = false) {
    if (busy) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await operation();
      setPopup(undefined);
      if (focus) open(result.id);
      setNotice(message);
      refresh();
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }
  const addStock = (x: Item, qty: number, notas: string) =>
    save(
      () =>
        rivet(x)
          ? adjustRemachadoRemacheStock(x.id, { cantidad: qty, notas })
          : adjustRemachadoMedidaStock(x.id, { cantidadJuegos: qty, notas }),
      qty > 0 ? "Ingreso registrado." : "Ajuste registrado.",
      true,
    );
  function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!popup) return;
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? "").trim();
    const number = (key: string) => Number(text(key));
    if (popup.action === "remove") {
      const x = popup.item;
      const payload = { activo: false, motivo: text("motivo") };
      return save(
        () => (rivet(x) ? updateRemachadoRemache(x.id, payload) : updateRemachadoMedida(x.id, payload)),
        "Se retiró la ficha del catálogo. Su historial sigue disponible.",
      );
    }
    const id = popup.action === "edit" ? popup.item.id : null;
    const message = id ? "Cambios guardados." : "Ficha creada. Se registró el stock inicial.";
    if (rem) {
      const values = {
        codigo: text("codigo"),
        nombre: text("nombre"),
        medida: text("medida") || null,
        stockMinimo: number("min"),
      };
      return save(
        () =>
          id
            ? updateRemachadoRemache(id, values)
            : createRemachadoRemache({ ...values, stock: number("initial") }),
        message,
        !id,
      );
    }
    const values = {
      medida: text("medida"),
      descripcion: text("descripcion") || null,
      stockMinimoJuegos: number("min"),
      precioJuego: number("price"),
      precioMedioJuego: number("half"),
      remachesPorJuego: number("wholeCount"),
      remachesPorMedioJuego: number("halfCount"),
    };
    return save(
      () =>
        id
          ? updateRemachadoMedida(id, values)
          : createRemachadoMedida({ ...values, stockJuegos: number("initial") }),
      message,
      !id,
    );
  }
  return (
    <div className="riv space-y-5">
      {item && (
        <button disabled={busy} className="riv-link" onClick={() => open()}>
          <ArrowLeft /> Remachado / {tabNames[tab]}
        </button>
      )}
      <div className="riv-row">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Hammer className="text-primary" />
            {item ? (showStock ? "Agregar stock" : "Historial de movimientos") : "Remachado"}
          </h2>
          <p className="mt-1 text-sm text-gray-400">
            {item
              ? [nameOf(item), description(item), tabNames[tab]].filter(Boolean).join(" · ")
              : "Inventario y movimientos de taller"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            disabled={busy}
            className="btn-secondary"
            onClick={() => {
              setNotice("");
              refresh();
            }}
          >
            <RefreshCcw className={loading ? "animate-spin" : ""} />
            Actualizar
          </button>
          {tab === 2 ? (
            <button
              disabled={!data || busy}
              className="btn-secondary"
              onClick={() => data && printHistorialReporte(data)}
            >
              <Printer />
              Imprimir últimos 100
            </button>
          ) : item ? (
            showStock ? (
              <button disabled={busy} className="btn-secondary" onClick={() => dialog({ action: "edit", item })}>
                <Pencil />
                Editar ficha
              </button>
            ) : (
              <button disabled={busy} className="btn-primary" onClick={() => open(item.id, true)}>
                <Plus />
                Agregar stock
              </button>
            )
          ) : (
            <button disabled={busy} className="btn-primary" onClick={() => dialog({ action: "add" })}>
              <Plus />
              {rem ? "Nuevo remache" : "Nueva medida"}
            </button>
          )}
        </div>
      </div>
      {!item && (
        <div className="riv-tabs">
          {tabs.map((Icon, j) => (
            <button key={j} disabled={busy} aria-pressed={tab === j} onClick={() => changeTab(j)}>
              <Icon />
              {tabNames[j]}
            </button>
          ))}
        </div>
      )}
      {notice && (
        <p role="status" className="text-green-300">
          {notice}
        </p>
      )}
      {!popup && error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      {!data && loading && <p>Cargando remachado…</p>}
      {data && tab !== 2 && (
        <div className="riv-stats">
          <div>
            <Boxes />
            <span>
              <small>{item ? "Stock actual" : rem ? "Tipos de remache" : "Medidas de balata"}</small>
              {item ? num(stock(item)) + " " + units(item) : list.length}
            </span>
          </div>
          <div>
            <PackageCheck />
            <span>
              <small>{item ? "Última venta" : rem ? "Unidades en stock" : "Juegos en stock"}</small>
              {item ? date(item.ultimaVenta) : num(list.reduce((s, x) => s + stock(x), 0))}
            </span>
          </div>
          <div>
            <TriangleAlert />
            <span>
              <small>{item ? "Último ingreso" : "En mínimo o sin stock"}</small>
              {item ? date(item.ultimoIngreso) : list.filter((x) => stock(x) <= minimum(x)).length}
            </span>
          </div>
        </div>
      )}
      {data && (item || tab === 2) ? (
        <div
          className={item && showStock ? "grid items-start gap-5 xl:grid-cols-[minmax(320px,0.85fr)_1.15fr]" : ""}
        >
          {item && showStock && (
            <StockForm key={item.id} item={item} busy={busy} cancel={() => open()} submit={addStock} />
          )}
          <Movements
            key={(item?.id || "all") + revision}
            item={item}
            expand={item && showStock ? () => open(item.id) : undefined}
          />
        </div>
      ) : (
        data && (
          <section className="glass-panel">
            <div className="flex flex-wrap gap-3 p-4">
              <SearchBox
                value={search}
                set={setSearch}
                placeholder={rem ? "Buscar código, nombre o medida…" : "Buscar medida o descripción…"}
              />
              <select
                className="premium-input sm:max-w-56"
                aria-label="Filtrar stock"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">Todo el stock</option>
                <option value="low">En mínimo o sin stock</option>
                <option value="zero">Sin stock</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th>{rem ? "Remache" : "Medida"}</th>
                    <th>Stock</th>
                    {rem ? (
                      <th>Medida</th>
                    ) : (
                      <>
                        <th>Remaches</th>
                        <th>Juego / medio</th>
                      </>
                    )}
                    <th>Última venta</th>
                    <th className="text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <strong>{nameOf(x)}</strong>
                        <small>{description(x)}</small>
                      </td>
                      <td>
                        <span
                          className={
                            "riv-badge " +
                            (!stock(x)
                              ? "text-red-300"
                              : stock(x) <= minimum(x)
                                ? "text-amber-300"
                                : "text-emerald-300")
                          }
                        >
                          {stock(x)
                            ? num(stock(x)) + " " + (rivet(x) ? "uds." : stock(x) === 1 ? "juego" : "juegos")
                            : "Agotado"}
                        </span>
                        <small>Mín. {num(minimum(x))}</small>
                      </td>
                      {rivet(x) ? (
                        <td>{x.medida || "—"}</td>
                      ) : (
                        <>
                          <td>
                            {x.remachesPorJuego} / {x.remachesPorMedioJuego}
                          </td>
                          <td className="whitespace-nowrap">
                            Bs {num(x.precioJuego)}{" "}
                            <span className="text-gray-400">/ Bs {num(x.precioMedioJuego)}</span>
                          </td>
                        </>
                      )}
                      <td>
                        {date(x.ultimaVenta)}
                        <small>{x.ultimaVenta && time(x.ultimaVenta)}</small>
                      </td>
                      <td>
                        <fieldset disabled={busy} className="riv-actions">
                          <button onClick={() => open(x.id, true)}>
                            <Plus />
                            Stock
                          </button>
                          <button onClick={() => open(x.id)}>
                            <History />
                            Historial
                          </button>
                          <button
                            title="Editar"
                            aria-label={"Editar " + nameOf(x)}
                            onClick={() => dialog({ action: "edit", item: x })}
                          >
                            <Pencil />
                          </button>
                          <button
                            title="Eliminar"
                            aria-label={"Eliminar " + nameOf(x)}
                            onClick={() => dialog({ action: "remove", item: x })}
                          >
                            <Trash2 />
                          </button>
                        </fieldset>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="p-4 text-sm text-gray-400">
              {filtered.length ? filtered.length + " de " + list.length : "Sin resultados"}
            </p>
          </section>
        )
      )}
      {tab === 2 && data && (
        <details className="glass-panel p-4">
          <summary className="cursor-pointer font-semibold">Trabajos recientes ({data.trabajos.length})</summary>
          <div className="mt-3 overflow-x-auto">
            <table>
              <thead>
                <tr>
                  {["Fecha", "Medida", "Trabajo", "Materiales", "Accesorios", "Total"].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.trabajos.map((t) => (
                  <tr key={t.id}>
                    <td>
                      {date(t.createdAt)} · {time(t.createdAt)}
                    </td>
                    <td>{t.medida?.medida}</td>
                    <td>{t.tipoTrabajo === "MEDIO_JUEGO" ? "½ juego" : "1 juego"}</td>
                    <td>
                      {t.cantidadBalatas} balatas / {t.cantidadRemaches} remaches
                    </td>
                    <td>
                      Resortes: {t.cantidadResortes} · Gomas: {t.cantidadGomas} · Seguros: {t.cantidadSeguros}
                    </td>
                    <td>Bs {num(t.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {popup && (
        <Editor popup={popup} rem={rem} busy={busy} error={error} close={() => dialog()} save={saveForm} />
      )}
    </div>
  );
}

function SearchBox({ value, set, placeholder }: { value: string; set: (s: string) => void; placeholder: string }) {
  return (
    <label className="relative min-w-48 max-w-md flex-1">
      <Search className="absolute left-3 top-3 text-gray-400" />
      <input
        className="premium-input pl-10"
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        maxLength={120}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}

function StockForm({
  item,
  busy,
  cancel,
  submit,
}: {
  item: Item;
  busy: boolean;
  cancel: () => void;
  submit: (x: Item, n: number, note: string) => void;
}) {
  const [quantity, setQuantity] = useState("");
  const [remove, setRemove] = useState(false);
  const [note, setNote] = useState("");
  const step = rivet(item) ? 1 : 0.5;
  const delta = Number(quantity) * (remove ? -1 : 1);
  const next = stock(item) + delta;
  const valid =
    Number(quantity) > 0 && Number.isSafeInteger(delta / step) && next >= 0 && (!remove || !!note.trim());
  return (
    <form
      className="glass-panel space-y-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) submit(item, delta, note.trim());
      }}
    >
      <div className="riv-row">
        <h3>{remove ? "Ajustar stock" : "Registrar ingreso"}</h3>
        <button
          type="button"
          className="riv-link"
          disabled={busy}
          onClick={() => {
            setRemove(!remove);
            setQuantity("");
            setNote("");
          }}
        >
          {remove ? "Volver a ingreso" : "Descontar por ajuste"}
        </button>
      </div>
      <label>
        Cantidad a {remove ? "descontar" : "agregar"} ({units(item)})
        <input
          autoFocus
          type="number"
          className="premium-input text-lg"
          placeholder="0"
          step={step}
          min={step}
          required
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {(rivet(item) ? [10, 50, 100] : [0.5, 1, 2, 5]).map((q) => (
          <button
            className="btn-secondary px-3 py-1.5"
            key={q}
            type="button"
            onClick={() => setQuantity(String((Number(quantity) || 0) + q))}
          >
            + {num(q)}
          </button>
        ))}
      </div>
      <label>
        {remove ? "Motivo del ajuste" : "Comprobante o nota"}
        <input
          className="premium-input"
          placeholder={remove ? "Indica el motivo" : "Ej. Compra #245"}
          maxLength={300}
          required={remove}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="riv-row rounded-lg bg-black/30 p-4 text-xl font-bold">
        <div>
          <small>Actual</small>
          {num(stock(item))}
        </div>
        <ArrowRight />
        <div className={remove ? "text-amber-300" : "text-emerald-300"}>
          <small>Nuevo stock</small>
          {num(next)}
        </div>
      </div>
      {next < 0 && <p className="text-red-300">No hay suficientes existencias.</p>}
      <div className="riv-row">
        <button type="button" disabled={busy} onClick={cancel} className="btn-secondary">
          Cancelar
        </button>
        <button disabled={busy || !valid} className="btn-primary">
          {remove ? "Confirmar descuento" : "Guardar ingreso"}
        </button>
      </div>
    </form>
  );
}

function Editor({
  popup,
  rem,
  busy,
  error,
  close,
  save,
}: {
  popup: Popup;
  rem: boolean;
  busy: boolean;
  error: string;
  close: () => void;
  save: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const x = popup.action === "add" ? undefined : popup.item;
  const m = x && !rivet(x) ? x : undefined,
    r = x && rivet(x) ? x : undefined;
  const removing = popup.action === "remove";
  const field = (title: string, name: string, value?: string | null, max = 80, required = true) => (
    <label>
      {title}
      <input
        className="premium-input"
        name={name}
        required={required}
        maxLength={max}
        pattern={required ? ".*[^ ].*" : undefined}
        defaultValue={value || ""}
      />
    </label>
  );
  const number = (title: string, name: string, value: number | undefined, step = 1, min = 0) => (
    <label>
      {title}
      <input
        className="premium-input"
        type="number"
        required
        name={name}
        step={step}
        min={min}
        defaultValue={value}
      />
    </label>
  );
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      aria-labelledby="riv-title"
      className="m-auto max-h-[90dvh] w-[94%] max-w-xl overflow-y-auto rounded-xl border border-gray-700 bg-[#171a1e] p-6 text-white backdrop:bg-black/75"
    >
      <form onSubmit={save} className="space-y-5">
        <div className="riv-row">
          <h3 id="riv-title">
            {removing ? "Eliminar del catálogo" : (x ? "Editar " : "Agregar ") + (rem ? "remache" : "medida")}
          </h3>
          <button type="button" aria-label="Cerrar" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {removing && x ? (
          <>
            <p>
              {nameOf(x)} · {description(x)}
            </p>
            <p className="rounded-lg bg-amber-500/10 p-3 text-amber-200">
              Se ocultará del catálogo con {num(stock(x))} {units(x)}. Se conservarán las ventas y los movimientos.
              El código o medida seguirá reservado.
            </p>
            {field("Motivo de eliminación", "motivo", "", 240)}
          </>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {rem ? (
                <>
                  {field("Código", "codigo", r?.codigo, 40)}
                  {field("Nombre", "nombre", r?.nombre, 120)}
                  <div className="sm:col-span-2">{field("Medida", "medida", r?.medida, 80, false)}</div>
                </>
              ) : (
                <>
                  {field("Medida", "medida", m?.medida)}
                  {field("Descripción", "descripcion", m?.descripcion, 200, false)}
                </>
              )}
              {x ? (
                <label>
                  Stock actual
                  <input disabled className="premium-input text-gray-400" value={num(stock(x)) + " " + units(x)} />
                </label>
              ) : (
                number(rem ? "Unidades iniciales" : "Juegos iniciales", "initial", 0, rem ? 1 : 0.5)
              )}
              {number("Stock mínimo", "min", x ? minimum(x) : rem ? 20 : 1, rem ? 1 : 0.5)}
              {!rem && (
                <>
                  {number("Precio por juego (Bs)", "price", m?.precioJuego, 0.01, 0.01)}
                  {number("Precio por medio juego (Bs)", "half", m?.precioMedioJuego, 0.01, 0.01)}
                  {number("Remaches por juego", "wholeCount", m?.remachesPorJuego ?? 8)}
                  {number("Remaches por medio juego", "halfCount", m?.remachesPorMedioJuego ?? 4)}
                </>
              )}
            </div>
            <small>
              {x
                ? "Para modificar existencias, usá el botón + Stock."
                : "El stock inicial quedará registrado en el historial."}
            </small>
          </>
        )}
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
        <div className="riv-row border-t border-gray-700 pt-4">
          <button className="btn-secondary" disabled={busy} type="button" onClick={close}>
            Cancelar
          </button>
          <button className={removing ? "btn-danger" : "btn-primary"} disabled={busy}>
            {busy ? "Guardando…" : removing ? "Confirmar eliminación" : x ? "Guardar cambios" : "Agregar"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

const kinds = [
  ["", "Todos"],
  ["TRABAJO", "Ventas"],
  ["INGRESO", "Ingresos"],
  ["AJUSTE", "Otros"],
] as const;
function kind(m: RemachadoMovimiento) {
  if (m.tipo === "TRABAJO" || m.tipo === "VENTA") return "Venta";
  if (m.notas?.startsWith("Creacion de ")) return "Alta";
  if (m.tipo === "INGRESO") return "Ingreso";
  if (m.notas?.startsWith("Eliminación:")) return "Eliminación";
  return m.notas?.startsWith("Edicion de ") ? "Edición" : "Ajuste";
}
function Movements({ item, expand }: { item?: Item; expand?: () => void }) {
  const [type, setType] = useState<MovementQuery["tipo"]>();
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<RemachadoMovimiento[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const medidaId = item && !rivet(item) ? item.id : undefined,
    remacheId = item && rivet(item) ? item.id : undefined;
  function restart() {
    setCursor(undefined);
    setRows([]);
    setNext(null);
    setLoading(true);
    setError("");
  }
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        fetchMovements(
          { medidaId, remacheId, tipo: type, search: search.trim() || undefined, cursor },
          controller.signal,
        )
          .then((result) => {
            if (controller.signal.aborted) return;
            setRows((prev) => (cursor ? [...prev, ...result.items] : result.items));
            setNext(result.next);
          })
          .catch((e) => {
            if (!controller.signal.aborted) setError(getErrorMessage(e));
          })
          .finally(() => {
            if (!controller.signal.aborted) setLoading(false);
          });
      },
      search && !cursor ? 250 : 0,
    );
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [medidaId, remacheId, type, search, cursor, retry]);
  return (
    <section className="glass-panel">
      <div className="space-y-3 p-4">
        {item && (
          <div className="riv-row">
            <h3>Historial de {nameOf(item)}</h3>
            {expand && (
              <button className="riv-link" onClick={expand}>
                Ver todo <ArrowRight />
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {!item && (
            <SearchBox
              value={search}
              placeholder="Buscar artículo, responsable o nota…"
              set={(v) => {
                if (v !== search) {
                  restart();
                  setSearch(v);
                }
              }}
            />
          )}
          <div className="riv-filters">
            {kinds.map(([key, title]) => (
              <button
                key={key}
                aria-pressed={(type || "") === key}
                onClick={() => {
                  if ((type || "") !== key) {
                    restart();
                    setType(key || undefined);
                  }
                }}
              >
                {title}
              </button>
            ))}
          </div>
        </div>
      </div>
      {item ? (
        <div className="divide-y divide-gray-800 px-5">
          {rows.map((m) => (
            <div key={m.id} className="riv-row py-3">
              <div>
                <strong
                  className={
                    m.tipo === "TRABAJO"
                      ? "text-blue-300"
                      : m.tipo === "INGRESO"
                        ? "text-emerald-300"
                        : "text-orange-300"
                  }
                >
                  {kind(m)}
                </strong>{" "}
                · {date(m.createdAt)} · {time(m.createdAt)}
                <small>
                  {m.notas} · {m.usuario?.nombre || "Sin usuario"}
                </small>
              </div>
              <div className="text-right">
                <strong>
                  {m.cantidad > 0 ? "+" : ""}
                  {num(m.cantidad)}
                </strong>
                <small>
                  {num(m.stockAnterior)} → {num(m.stockNuevo)}
                </small>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                {[
                  "Fecha y hora",
                  "Artículo",
                  "Movimiento",
                  "Detalle",
                  "Responsable",
                  "Antes",
                  "Cambio",
                  "Después",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td>
                    {date(m.createdAt)}
                    <small>{time(m.createdAt)}</small>
                  </td>
                  <td>
                    {m.medida?.medida || m.remache?.codigo || "—"}
                    <small>{m.remache?.nombre}</small>
                  </td>
                  <td>
                    <span
                      className={
                        "riv-badge " +
                        (m.tipo === "TRABAJO"
                          ? "text-blue-300"
                          : m.tipo === "INGRESO"
                            ? "text-emerald-300"
                            : "text-amber-300")
                      }
                    >
                      {kind(m)}
                    </span>
                  </td>
                  <td>{m.notas || "—"}</td>
                  <td>{m.usuario?.nombre || "—"}</td>
                  <td>{num(m.stockAnterior)}</td>
                  <td>
                    {m.cantidad > 0 ? "+" : ""}
                    {num(m.cantidad)}
                  </td>
                  <td>{num(m.stockNuevo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="p-4 text-sm text-gray-400">
        {loading ? (
          "Cargando movimientos…"
        ) : error ? (
          <>
            <p role="alert" className="text-red-300">
              {error}
            </p>
            <button
              className="riv-link"
              onClick={() => {
                setLoading(true);
                setError("");
                setRetry((r) => r + 1);
              }}
            >
              Reintentar
            </button>
          </>
        ) : next ? (
          <button
            className="btn-secondary"
            onClick={() => {
              setLoading(true);
              setCursor(next);
            }}
          >
            Ver movimientos anteriores
          </button>
        ) : !rows.length ? (
          "Sin movimientos para este filtro."
        ) : (
          "Fin del historial"
        )}
      </div>
    </section>
  );
}
