// ==========================================================================
// Módulo de Seguimientos de envíos (Skydropx).
// Muestra todos los envíos activos (no entregados) con su estado y los que
// requieren atención (novedad, pendiente más de 2 días, etc.).
// ==========================================================================
import { useEffect, useState } from "react";
import { skydropxApi, remisionesApi, type Envio, type Remision, type Alertas, type AlertaEnvio } from "../api/recursos";

const ESTADO_LABEL: Record<string, { texto: string; color: string }> = {
  pendiente_recoleccion: { texto: "Pendiente recolección", color: "#f59e0b" },
  en_transito:           { texto: "En tránsito",           color: "#3b82f6" },
  entregado:             { texto: "Entregado",             color: "#22c55e" },
  novedad:               { texto: "Novedad",               color: "#ef4444" },
  cancelado:             { texto: "Cancelado",             color: "#6b7280" },
};

const COBRO_LABEL: Record<string, string> = {
  pending:   "Cobro pendiente",
  collected: "Cobrado",
  failed:    "Cobro fallido",
  cancelled: "Cobro cancelado",
};

function diasDesde(fecha: string) {
  return Math.floor((Date.now() - new Date(fecha).getTime()) / 86_400_000);
}

function requiereAtencion(e: Envio) {
  if (e.estado === "novedad") return true;
  if (e.estado === "pendiente_recoleccion" && diasDesde(e.creadoEn) >= 2) return true;
  if (e.estadoCobro === "failed") return true;
  return false;
}

const pesos = (v: number) => "$" + Math.round(Number(v)).toLocaleString("en-US");
const fechaCorta = (s: string) => new Date(s).toLocaleDateString("es-CO");

export function Seguimientos() {
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [cargando, setCargando] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<"todos" | "activos" | "entregados" | "atencion">("activos");
  const [modalRegistrar, setModalRegistrar] = useState(false);
  const [busquedaRemision, setBusquedaRemision] = useState("");
  const [remisionesFound, setRemisionesFound] = useState<Remision[]>([]);
  const [remisionSel, setRemisionSel] = useState<Remision | null>(null);
  const [formTracking, setFormTracking] = useState("");
  const [formCarrier, setFormCarrier] = useState("coordinadora");
  const [guardando, setGuardando] = useState(false);
  const [errorReg, setErrorReg] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    setError(null);
    try {
      setEnvios(await skydropxApi.seguimientos());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error cargando seguimientos.");
    } finally {
      setCargando(false);
    }
  }

  async function sincronizar() {
    setSincronizando(true);
    setError(null);
    try {
      const r = await skydropxApi.sincronizar();
      if (r.yaEnCurso) {
        setError("Ya hay una sincronización en curso. Espera un momento y usa Refrescar.");
      } else {
        setError("Sincronización lanzada en segundo plano. Los envíos se actualizan en 1–2 min; usa Refrescar para ver los cambios.");
        // Refresco automático tras un tiempo prudente (el sync corre en el servidor).
        setTimeout(() => { void cargar(); }, 90000);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al sincronizar.");
    } finally { setSincronizando(false); }
  }

  async function actualizarTodos() {
    setActualizando(true);
    try {
      await skydropxApi.actualizarEstados();
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error actualizando estados.");
    } finally {
      setActualizando(false);
    }
  }

  async function buscarRemision(q: string) {
    setBusquedaRemision(q);
    setRemisionSel(null);
    if (q.length < 2) { setRemisionesFound([]); return; }
    try {
      const res = await remisionesApi.listar({ buscar: q, pagina: 1, tam: 8 });
      setRemisionesFound(res.datos);
    } catch { setRemisionesFound([]); }
  }

  async function registrarGuia() {
    if (!remisionSel || !formTracking.trim()) return;
    setGuardando(true);
    setErrorReg(null);
    try {
      await skydropxApi.registrar({ remisionId: remisionSel.id, tracking: formTracking.trim(), carrier: formCarrier });
      setModalRegistrar(false);
      setBusquedaRemision(""); setRemisionesFound([]); setRemisionSel(null);
      setFormTracking(""); setFormCarrier("coordinadora");
      await cargar();
    } catch (e) {
      setErrorReg(e instanceof Error ? e.message : "Error al registrar.");
    } finally { setGuardando(false); }
  }

  useEffect(() => { cargar(); }, []);

  const activos     = envios.filter((e) => e.estado !== "entregado" && e.estado !== "cancelado");
  const entregados  = envios.filter((e) => e.estado === "entregado");
  const conAtencion = activos.filter(requiereAtencion).length;
  const visibles =
    filtro === "atencion"   ? activos.filter(requiereAtencion) :
    filtro === "activos"    ? activos :
    filtro === "entregados" ? entregados :
    envios;

  return (
    <div className="pagina">
      <div className="pagina-header">
        <h1>Seguimientos de envíos</h1>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn-secundario" onClick={cargar} disabled={cargando}>
            {cargando ? "Cargando…" : "Refrescar"}
          </button>
          <button className="btn-secundario" onClick={actualizarTodos} disabled={actualizando}>
            {actualizando ? "Actualizando…" : "Actualizar estados desde Skydropx"}
          </button>
          <button className="btn-secundario" onClick={sincronizar} disabled={sincronizando}>
            {sincronizando ? "Sincronizando…" : "Sincronizar desde Skydropx"}
          </button>
          <button className="btn-primario" style={{ width: "auto" }} onClick={() => setModalRegistrar(true)}>
            Registrar guía
          </button>
        </div>
      </div>

      {error && <div className="alerta-error">{error}</div>}

      {/* Vigía de envíos: alertas por demora + resumen IA */}
      <VigiaEnvios onActualizado={cargar} />

      {/* Resumen rápido */}
      <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        <TarjetaResumen titulo="Activos" valor={activos.length} color="#3b82f6" />
        <TarjetaResumen titulo="Entregados" valor={entregados.length} color="#22c55e" />
        <TarjetaResumen titulo="Requieren atención" valor={conAtencion} color="#ef4444" />
        <TarjetaResumen titulo="En tránsito" valor={activos.filter((e) => e.estado === "en_transito").length} color="#3b82f6" />
        <TarjetaResumen titulo="Pendiente recolección" valor={activos.filter((e) => e.estado === "pendiente_recoleccion").length} color="#f59e0b" />
      </div>

      {/* Filtros */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <button className={filtro === "activos"    ? "btn-primario" : "btn-secundario"} style={{ width: "auto" }} onClick={() => setFiltro("activos")}>
          Activos ({activos.length})
        </button>
        <button className={filtro === "entregados" ? "btn-primario" : "btn-secundario"} style={{ width: "auto" }} onClick={() => setFiltro("entregados")}>
          Entregados ({entregados.length})
        </button>
        <button className={filtro === "atencion"   ? "btn-primario" : "btn-secundario"} style={{ width: "auto" }} onClick={() => setFiltro("atencion")}>
          Requieren atención ({conAtencion})
        </button>
        <button className={filtro === "todos"      ? "btn-primario" : "btn-secundario"} style={{ width: "auto" }} onClick={() => setFiltro("todos")}>
          Todos ({envios.length})
        </button>
      </div>

      {cargando ? (
        <p className="muted">Cargando…</p>
      ) : visibles.length === 0 ? (
        <p className="muted">
          {filtro === "atencion"   ? "Ningún envío requiere atención." :
           filtro === "entregados" ? "No hay envíos entregados." :
           filtro === "activos"    ? "No hay envíos activos." :
           "No hay envíos registrados."}
        </p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="tabla">
            <thead>
              <tr>
                <th></th>
                <th>Fecha guía</th>
                <th>Remisión</th>
                <th>Destinatario</th>
                <th>Ciudad destino</th>
                <th>Origen</th>
                <th>Transportadora</th>
                <th>Tracking</th>
                <th>Estado</th>
                <th>Contraentrega</th>
                <th>Cobro</th>
                <th>Días</th>
                <th>Guía</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((e) => {
                const alerta = requiereAtencion(e);
                const est = ESTADO_LABEL[e.estado] ?? { texto: e.estado, color: "#6b7280" };
                const fechaRef = e.fechaSkydropx ?? e.creadoEn;
                const dias = diasDesde(fechaRef);
                // Datos del destinatario: primero la remisión vinculada, luego los campos de Skydropx
                const nombreDestinatario = e.remision?.cliente.nombre ?? e.destinatarioNombre ?? "—";
                const ciudadDestino      = e.remision?.cliente.ciudad ?? e.destinatarioCiudad ?? "—";
                const telefonoDestinatario = e.remision?.cliente.whatsapp ?? e.remision?.cliente.telefono ?? null;
                const origen             = e.remision?.sede.nombre ?? e.origenCiudad ?? "—";
                return (
                  <tr key={e.id} style={{ background: alerta ? "rgba(239,68,68,0.06)" : undefined }}>
                    <td style={{ textAlign: "center", fontSize: 16 }}>
                      {alerta ? "⚠️" : ""}
                    </td>
                    <td style={{ fontSize: 13, whiteSpace: "nowrap" }}>
                      {fechaCorta(fechaRef)}
                    </td>
                    <td style={{ fontWeight: 600, fontSize: 13 }}>
                      {e.remision?.documento ?? <span className="muted" style={{ fontWeight: 400 }}>Sin remisión</span>}
                    </td>
                    <td>
                      {nombreDestinatario}
                      {telefonoDestinatario && (
                        <><br /><span className="muted" style={{ fontSize: 12 }}>{telefonoDestinatario}</span></>
                      )}
                    </td>
                    <td>{ciudadDestino}</td>
                    <td style={{ fontSize: 13 }}>{origen}</td>
                    <td style={{ textTransform: "capitalize", fontSize: 13 }}>{e.carrier || "—"}</td>
                    <td style={{ fontFamily: "monospace", fontSize: 12 }}>{e.tracking || "—"}</td>
                    <td>
                      <span style={{
                        background: est.color + "22",
                        color: est.color,
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 12,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                      }}>
                        {est.texto}
                      </span>
                    </td>
                    <td style={{ textAlign: "right", fontSize: 13 }}>
                      {e.montoContraentrega ? pesos(e.montoContraentrega) : "—"}
                    </td>
                    <td>
                      {e.estadoCobro ? (
                        <span style={{ fontSize: 12, color: e.estadoCobro === "collected" ? "#22c55e" : e.estadoCobro === "failed" ? "#ef4444" : "#f59e0b" }}>
                          {COBRO_LABEL[e.estadoCobro] ?? e.estadoCobro}
                        </span>
                      ) : "—"}
                    </td>
                    <td style={{ textAlign: "center", fontSize: 13, color: dias >= 5 ? "#ef4444" : dias >= 3 ? "#f59e0b" : undefined }}>
                      {dias}d
                    </td>
                    <td>
                      {e.guiaUrl ? (
                        <a href={e.guiaUrl} target="_blank" rel="noreferrer" style={{ color: "var(--primario)", fontSize: 13 }}>
                          PDF
                        </a>
                      ) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal registrar guía existente */}
      {modalRegistrar && (
        <div className="modal-fondo" onClick={() => setModalRegistrar(false)}>
          <div className="modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginBottom: 16 }}>Registrar guía existente</h3>

            {errorReg && <div className="alerta-error" style={{ marginBottom: 12 }}>{errorReg}</div>}

            <label className="campo-label">Buscar remisión</label>
            <input
              className="campo-input"
              placeholder="Número o nombre del cliente…"
              value={busquedaRemision}
              onChange={(e) => buscarRemision(e.target.value)}
            />
            {remisionesFound.length > 0 && !remisionSel && (
              <div style={{ border: "1px solid var(--borde,#ddd)", borderRadius: 6, marginBottom: 12, maxHeight: 160, overflowY: "auto" }}>
                {remisionesFound.map((r) => (
                  <div
                    key={r.id}
                    style={{ padding: "8px 12px", cursor: "pointer" }}
                    onClick={() => { setRemisionSel(r); setBusquedaRemision(r.documento); setRemisionesFound([]); }}
                  >
                    <strong>{r.documento}</strong> — {r.cliente}
                  </div>
                ))}
              </div>
            )}
            {remisionSel && (
              <p style={{ fontSize: 13, color: "var(--muted,#888)", marginBottom: 12 }}>
                Seleccionada: <strong>{remisionSel.documento}</strong> — {remisionSel.cliente}
              </p>
            )}

            <label className="campo-label">Número de tracking</label>
            <input className="campo-input" placeholder="Ej. 58101068018" value={formTracking} onChange={(e) => setFormTracking(e.target.value)} />

            <label className="campo-label">Transportadora</label>
            <select className="campo-input" value={formCarrier} onChange={(e) => setFormCarrier(e.target.value)}>
              <option value="coordinadora">Coordinadora</option>
              <option value="interrapidisimo">Interrapidísimo</option>
              <option value="servientrega">Servientrega</option>
              <option value="tcc">TCC</option>
              <option value="deprisa">Deprisa</option>
              <option value="envia">Envia</option>
            </select>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 16 }}>
              <button className="btn-secundario" onClick={() => setModalRegistrar(false)}>Cancelar</button>
              <button className="btn-primario" style={{ width: "auto" }} onClick={registrarGuia} disabled={guardando || !remisionSel || !formTracking.trim()}>
                {guardando ? "Guardando…" : "Registrar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------
// Vigía de envíos: tarjeta con el resumen IA + las guías que requieren acción.
// --------------------------------------------------------------------------
const SEV_COLOR: Record<AlertaEnvio["severidad"], string> = {
  alta: "#ef4444", media: "#f59e0b", ok: "#22c55e",
};

function haceCuanto(iso: string | null): string {
  if (!iso) return "nunca";
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

function VigiaEnvios({ onActualizado }: { onActualizado?: () => void }) {
  const [alertas, setAlertas] = useState<Alertas | null>(null);
  const [cargando, setCargando] = useState(true);
  const [regenerando, setRegenerando] = useState(false);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      setAlertas(await skydropxApi.alertas());
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudieron cargar las alertas.");
    } finally {
      setCargando(false);
    }
  }

  async function regenerar() {
    setRegenerando(true);
    setErr(null);
    try {
      setAlertas(await skydropxApi.regenerarAlertas());
      onActualizado?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Error al actualizar las alertas.");
    } finally {
      setRegenerando(false);
    }
  }

  // Acción manual por guía: cambiar estado o descartar del vigía.
  async function accionEnvio(id: string, cambios: { estado?: string; descartado?: boolean }) {
    setProcesandoId(id);
    setErr(null);
    try {
      await skydropxApi.actualizarEnvio(id, cambios);
      await cargar();        // re-clasifica las alertas
      onActualizado?.();     // refresca la tabla principal
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo actualizar la guía.");
    } finally {
      setProcesandoId(null);
    }
  }

  useEffect(() => { cargar(); }, []);

  // Guías que requieren acción: demorados + novedades, lo más urgente primero.
  const accionables: AlertaEnvio[] = alertas
    ? [...alertas.novedades, ...alertas.demoradosRecoleccion, ...alertas.demoradosTransito].sort(
        (a, b) => (b.severidad === "alta" ? 1 : 0) - (a.severidad === "alta" ? 1 : 0) || b.dias - a.dias
      )
    : [];
  const [verTodas, setVerTodas] = useState(false);
  const visibles = verTodas ? accionables : accionables.slice(0, 10);

  return (
    <div style={{
      background: "var(--superficie)", border: "1px solid var(--borde,#ddd)",
      borderRadius: 12, padding: 18, marginBottom: 20,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
        <h2 style={{ fontSize: 18, margin: 0 }}>🚚 Vigía de envíos</h2>
        {alertas && (
          <span className="muted" style={{ fontSize: 12 }}>
            Resumen IA {haceCuanto(alertas.resumenIAEn)}
          </span>
        )}
        <button
          className="btn-secundario"
          style={{ width: "auto", marginLeft: "auto" }}
          onClick={regenerar}
          disabled={regenerando}
          title="Refresca estados desde Skydropx y regenera el resumen con IA (puede tardar ~30s)."
        >
          {regenerando ? "Revisando guías…" : "Actualizar ahora"}
        </button>
      </div>

      {err && <div className="alerta-error" style={{ marginBottom: 12 }}>{err}</div>}

      {cargando ? (
        <p className="muted" style={{ margin: 0 }}>Cargando alertas…</p>
      ) : !alertas ? null : (
        <>
          {/* Chips de conteo */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            <Chip color="#ef4444" texto="Sin recoger" n={alertas.conteos.demoradosRecoleccion} />
            <Chip color="#ef4444" texto="Novedades" n={alertas.conteos.novedades} />
            <Chip color="#f59e0b" texto="Demorados en tránsito" n={alertas.conteos.demoradosTransito} />
            <Chip color="#3b82f6" texto="En tránsito (ok)" n={alertas.conteos.enTransito} />
            <Chip color="#22c55e" texto="Entregados recientes" n={alertas.conteos.entregadosRecientes} />
          </div>

          {/* Briefing IA */}
          {alertas.resumenIA ? (
            <div style={{
              background: "var(--fondo,#f8f9fa)", border: "1px solid var(--borde,#eee)",
              borderRadius: 10, padding: "12px 16px", marginBottom: 14, whiteSpace: "pre-wrap",
              fontSize: 14, lineHeight: 1.5,
            }}>
              {alertas.resumenIA}
            </div>
          ) : (
            <p className="muted" style={{ fontSize: 13, marginTop: 0, marginBottom: 14 }}>
              El resumen con IA se activa al configurar <code>ANTHROPIC_API_KEY</code> en el servidor.
              Mientras tanto, estas son las guías que requieren acción:
            </p>
          )}

          {/* Guías accionables */}
          {accionables.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>✅ Ninguna guía requiere acción. Todo al día.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {visibles.map((a) => (
                <div key={a.id} style={{
                  display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
                  padding: "8px 12px", borderRadius: 8,
                  background: a.severidad === "alta" ? "rgba(239,68,68,0.06)" : "rgba(245,158,11,0.06)",
                }}>
                  <span style={{ width: 8, height: 8, borderRadius: 999, background: SEV_COLOR[a.severidad], flexShrink: 0 }} />
                  <span style={{ fontWeight: 600, minWidth: 44 }}>{a.dias}d</span>
                  <span style={{ fontSize: 12, color: SEV_COLOR[a.severidad], fontWeight: 600, textTransform: "uppercase", minWidth: 110 }}>
                    {a.estado === "novedad" ? "Novedad" : a.estado === "en_transito" ? "En tránsito" : "Sin recoger"}
                  </span>
                  <span style={{ flex: 1, minWidth: 180 }}>
                    {a.destinatario ?? "—"} <span className="muted">· {a.ciudad ?? "—"}</span>
                  </span>
                  <span style={{ fontSize: 13, textTransform: "capitalize" }}>{a.carrier || "—"}</span>
                  <span style={{ fontSize: 12 }}>{a.documento ?? <span className="muted">sin remisión</span>}</span>
                  {a.guiaUrl && (
                    <a href={a.guiaUrl} target="_blank" rel="noreferrer" style={{ color: "var(--primario)", fontSize: 13 }}>PDF</a>
                  )}
                  {/* Acciones manuales */}
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
                    <select
                      className="campo-input"
                      style={{ width: "auto", padding: "4px 8px", fontSize: 12, height: "auto" }}
                      value=""
                      disabled={procesandoId === a.id}
                      onChange={(e) => { if (e.target.value) accionEnvio(a.id, { estado: e.target.value }); }}
                      title="Cambiar el estado a mano (el sync no lo revierte)"
                    >
                      <option value="">Cambiar a…</option>
                      <option value="en_transito">En tránsito</option>
                      <option value="entregado">Entregado</option>
                      <option value="pendiente_recoleccion">Pendiente recolección</option>
                      <option value="cancelado">Cancelado</option>
                    </select>
                    <button
                      className="btn-secundario"
                      style={{ width: "auto", padding: "4px 10px", fontSize: 12 }}
                      disabled={procesandoId === a.id}
                      onClick={() => accionEnvio(a.id, { descartado: true })}
                      title="Quitar esta guía del vigía (no la borra; sigue en la tabla de abajo)"
                    >
                      {procesandoId === a.id ? "…" : "Descartar"}
                    </button>
                  </div>
                </div>
              ))}
              {accionables.length > 10 && (
                <button className="btn-secundario" style={{ width: "auto", alignSelf: "flex-start", marginTop: 4 }} onClick={() => setVerTodas((v) => !v)}>
                  {verTodas ? "Ver menos" : `Ver todas (${accionables.length})`}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Chip({ color, texto, n }: { color: string; texto: string; n: number }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      background: color + "18", color, borderRadius: 999, padding: "4px 12px",
      fontSize: 13, fontWeight: 600,
    }}>
      <b style={{ fontSize: 15 }}>{n}</b> {texto}
    </span>
  );
}

function TarjetaResumen({ titulo, valor, color }: { titulo: string; valor: number; color: string }) {
  return (
    <div style={{
      background: "var(--superficie)", border: "1px solid var(--borde,#ddd)",
      borderRadius: 10, padding: "12px 20px", minWidth: 140, textAlign: "center",
    }}>
      <div style={{ fontSize: 28, fontWeight: 700, color }}>{valor}</div>
      <div style={{ fontSize: 13, color: "var(--muted,#888)" }}>{titulo}</div>
    </div>
  );
}
