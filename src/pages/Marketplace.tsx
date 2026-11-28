// ==========================================================================
// Panel de Facebook Marketplace (publicación MANUAL asistida).
// Muestra todos los productos de la tienda con precio y existencias reales,
// y qué hacer hoy con cada uno en Marketplace: publicar, renovar (cada 7
// días), actualizar precio, pausar o reactivar. Trae botones para copiar el
// título, el precio y la descripción, y para descargar las fotos. Después de
// hacerlo en Facebook, se marca aquí para llevar el control.
// ==========================================================================
import { useCallback, useEffect, useState } from "react";
import { marketplaceApi, type ItemMarketplace, type ListadoMarketplace } from "../api/recursos";
import { api } from "../api/client";

const pesos = (v: number) => "$" + Math.round(Number(v)).toLocaleString("es-CO");
const fecha = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleDateString("es-CO", { day: "2-digit", month: "short" }) : "—";

const URL_CREAR = "https://www.facebook.com/marketplace/create/item";
const URL_MIS = "https://www.facebook.com/marketplace/you/selling";

const ACCIONES: Record<ItemMarketplace["accion"], { texto: string; color: string; ayuda: string }> = {
  PAUSAR: { texto: "Pausar / marcar vendido", color: "#dc2626", ayuda: "Se agotó en el ERP: márcalo como vendido o bórralo en Marketplace." },
  PRECIO: { texto: "Actualizar precio", color: "#ea580c", ayuda: "El precio cambió: edita la publicación y pon el precio nuevo." },
  RENOVAR: { texto: "Renovar", color: "#2563eb", ayuda: "Lleva 7 días o más: en 'Tus publicaciones' toca Renovar." },
  REACTIVAR: { texto: "Volver a publicar", color: "#7c3aed", ayuda: "Volvió a haber existencias: publícalo de nuevo." },
  PUBLICAR: { texto: "Publicar", color: "#16a34a", ayuda: "Aún no está en Marketplace." },
  OK: { texto: "Al día", color: "#94a3b8", ayuda: "No hay que hacer nada hoy." },
  AGOTADO: { texto: "Agotado", color: "#cbd5e1", ayuda: "Sin existencias: no publicar." },
};

type Filtro = "hoy" | "todos" | "publicados";

export function Marketplace() {
  const [data, setData] = useState<ListadoMarketplace | null>(null);
  const [error, setError] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("hoy");
  const [buscar, setBuscar] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const ciudad = "Medellin"; // Por ahora solo Medellín (prueba)

  const cargar = useCallback(async () => {
    try {
      setError("");
      setData(await marketplaceApi.listar(ciudad));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar.");
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const avisar = (t: string) => {
    setAviso(t);
    setTimeout(() => setAviso(""), 1800);
  };

  const copiar = async (texto: string, que: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      avisar(`${que} copiado`);
    } catch {
      window.prompt(`Copia el ${que.toLowerCase()}:`, texto);
    }
  };

  const marcar = async (slug: string, hecho: "publicado" | "renovado" | "precio" | "pausado") => {
    try {
      await marketplaceApi.registrar(slug, ciudad, hecho);
      avisar("Guardado ✔");
      await cargar();
    } catch (e) {
      alert(e instanceof Error ? e.message : "No se pudo guardar.");
    }
  };

  const items = (data?.datos ?? []).filter((i) => {
    if (buscar && !i.nombre.toLowerCase().includes(buscar.toLowerCase())) return false;
    if (filtro === "hoy") return !["OK", "AGOTADO"].includes(i.accion);
    if (filtro === "publicados") return !!i.publicacion?.activa;
    return true;
  });
  const r = data?.resumen;
  const pendientesHoy = r ? r.PAUSAR + r.PRECIO + r.RENOVAR + r.REACTIVAR + r.PUBLICAR : 0;

  return (
    <div style={{ padding: "16px 20px", maxWidth: 1100 }}>
      <h2 style={{ marginBottom: 4 }}>Facebook Marketplace · Medellín</h2>
      <p style={{ color: "#64748b", marginTop: 0 }}>
        Precios y existencias en vivo del ERP. Haz el cambio en Facebook y márcalo aquí.{" "}
        <a href={URL_MIS} target="_blank" rel="noopener noreferrer">Abrir "Tus publicaciones" ↗</a>
      </p>

      {r && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "12px 0" }}>
          <Chip activo={filtro === "hoy"} onClick={() => setFiltro("hoy")} color="#0f172a">
            Para hoy ({pendientesHoy})
          </Chip>
          <Chip activo={filtro === "publicados"} onClick={() => setFiltro("publicados")} color="#0f172a">
            Publicados ({(data?.datos ?? []).filter((i) => i.publicacion?.activa).length})
          </Chip>
          <Chip activo={filtro === "todos"} onClick={() => setFiltro("todos")} color="#0f172a">
            Todos ({data?.datos.length ?? 0})
          </Chip>
          <span style={{ color: "#64748b", fontSize: 13, alignSelf: "center" }}>
            {r.PAUSAR > 0 && `${r.PAUSAR} pausar · `}
            {r.PRECIO > 0 && `${r.PRECIO} precio · `}
            {r.RENOVAR > 0 && `${r.RENOVAR} renovar · `}
            {r.PUBLICAR > 0 && `${r.PUBLICAR} sin publicar`}
          </span>
        </div>
      )}

      <input
        className="input"
        placeholder="Buscar producto…"
        value={buscar}
        onChange={(e) => setBuscar(e.target.value)}
        style={{ width: "100%", maxWidth: 360, marginBottom: 12, padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1" }}
      />

      {error && <p style={{ color: "#dc2626" }}>{error}</p>}
      {!data && !error && <p>Cargando…</p>}
      {data && items.length === 0 && <p style={{ color: "#64748b" }}>Nada pendiente en este filtro. 🎉</p>}

      <div style={{ display: "grid", gap: 10 }}>
        {items.map((i) => {
          const a = ACCIONES[i.accion];
          const pub = i.publicacion;
          return (
            <div key={i.slug} style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 12, background: "#fff" }}>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                {i.foto ? (
                  <img src={i.foto} alt="" style={{ width: 64, height: 64, objectFit: "contain", borderRadius: 8, background: "#f8fafc", flexShrink: 0 }} />
                ) : (
                  <div style={{ width: 64, height: 64, background: "#f1f5f9", borderRadius: 8, flexShrink: 0 }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <strong>{i.nombre}</strong>
                    <span style={{ ...badge, background: a.color }}>{a.texto}</span>
                  </div>
                  <div style={{ fontSize: 13, color: "#475569", marginTop: 2 }}>
                    {pesos(i.precio)}
                    {i.accion === "PRECIO" && pub?.precioPublicado != null && (
                      <span style={{ color: "#ea580c" }}> (en Marketplace: {pesos(pub.precioPublicado)})</span>
                    )}
                    {" · "}
                    {i.disponible ? "Con existencias" : "Agotado"}
                    {pub && ` · publicado ${fecha(pub.publicadoEn)} · renovado ${fecha(pub.renovadoEn)}`}
                    {pub?.diasDesdeRenovacion != null && ` (hace ${pub.diasDesdeRenovacion} d)`}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>{a.ayuda}</div>
                </div>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {(i.accion === "PUBLICAR" || i.accion === "REACTIVAR") && (
                  <a className="btn-secundario" style={btn} href={URL_CREAR} target="_blank" rel="noopener noreferrer">
                    Abrir Marketplace ↗
                  </a>
                )}
                <button className="btn-secundario" style={btn} onClick={() => copiar(i.titulo, "Título")}>Copiar título</button>
                <button className="btn-secundario" style={btn} onClick={() => copiar(String(i.precio), "Precio")}>Copiar precio</button>
                <button className="btn-secundario" style={btn} onClick={() => copiar(i.descripcion, "Descripción")}>Copiar descripción</button>
                <button className="btn-secundario" style={btn} onClick={() => setAbierto(abierto === i.slug ? null : i.slug)}>
                  {abierto === i.slug ? "Ocultar fotos" : "Fotos"}
                </button>

                <span style={{ flex: 1 }} />

                {(i.accion === "PUBLICAR" || i.accion === "REACTIVAR") && (
                  <button style={{ ...btnOk, background: "#16a34a" }} onClick={() => marcar(i.slug, "publicado")}>✔ Ya lo publiqué</button>
                )}
                {i.accion === "RENOVAR" && (
                  <button style={{ ...btnOk, background: "#2563eb" }} onClick={() => marcar(i.slug, "renovado")}>✔ Ya lo renové</button>
                )}
                {i.accion === "PRECIO" && (
                  <button style={{ ...btnOk, background: "#ea580c" }} onClick={() => marcar(i.slug, "precio")}>✔ Precio actualizado</button>
                )}
                {i.accion === "PAUSAR" && (
                  <button style={{ ...btnOk, background: "#dc2626" }} onClick={() => marcar(i.slug, "pausado")}>✔ Ya lo pausé</button>
                )}
                {i.accion === "OK" && pub?.activa && (
                  <>
                    <button className="btn-secundario" style={btn} onClick={() => marcar(i.slug, "renovado")}>Renové hoy</button>
                    <button className="btn-secundario" style={btn} onClick={() => marcar(i.slug, "pausado")}>Lo quité</button>
                  </>
                )}
              </div>

              {abierto === i.slug && <Fotos slug={i.slug} nombre={i.nombre} />}
            </div>
          );
        })}
      </div>

      {aviso && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "#0f172a", color: "#fff", padding: "8px 16px", borderRadius: 999, fontSize: 14 }}>
          {aviso}
        </div>
      )}
    </div>
  );
}

// Fotos de la ficha (todas las variantes). Cada miniatura abre la foto en
// grande (en el celular: mantener presionado → Guardar imagen).
function Fotos({ slug, nombre }: { slug: string; nombre: string }) {
  const [fotos, setFotos] = useState<string[] | null>(null);
  useEffect(() => {
    api<{ variantes: { fotos: string[] }[] }>(`/publico/catalogo/${encodeURIComponent(slug)}`)
      .then((f) => setFotos([...new Set(f.variantes.flatMap((v) => v.fotos))].slice(0, 10)))
      .catch(() => setFotos([]));
  }, [slug]);

  const descargarTodas = async () => {
    for (const [n, url] of (fotos ?? []).entries()) {
      try {
        const blob = await (await fetch(url)).blob();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${slug}-${n + 1}.${blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg"}`;
        a.click();
        URL.revokeObjectURL(a.href);
        await new Promise((r) => setTimeout(r, 300));
      } catch {
        window.open(url, "_blank");
      }
    }
  };

  if (fotos === null) return <p style={{ fontSize: 13, color: "#64748b" }}>Cargando fotos…</p>;
  if (fotos.length === 0) return <p style={{ fontSize: 13, color: "#64748b" }}>Este producto no tiene fotos.</p>;
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {fotos.map((u) => (
          <a key={u} href={u} target="_blank" rel="noopener noreferrer" title={nombre}>
            <img src={u} alt={nombre} style={{ width: 88, height: 88, objectFit: "contain", borderRadius: 8, border: "1px solid #e2e8f0", background: "#f8fafc" }} />
          </a>
        ))}
      </div>
      <button className="btn-secundario" style={{ ...btn, marginTop: 8 }} onClick={descargarTodas}>
        Descargar todas ({fotos.length})
      </button>
    </div>
  );
}

const btn: React.CSSProperties = { fontSize: 13, padding: "6px 10px", textDecoration: "none" };
const btnOk: React.CSSProperties = { color: "#fff", border: 0, borderRadius: 8, padding: "6px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer" };
const badge: React.CSSProperties = { color: "#fff", borderRadius: 999, padding: "2px 10px", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" };

function Chip({ activo, onClick, color, children }: { activo: boolean; onClick: () => void; color: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      style={{
        border: `1.5px solid ${activo ? color : "#e2e8f0"}`,
        background: activo ? color : "#fff",
        color: activo ? "#fff" : "#334155",
        borderRadius: 999,
        padding: "6px 14px",
        fontSize: 13,
        fontWeight: 600,
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}
