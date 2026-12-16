import type { ResumenCorreccion } from "../../../interfaces/entradas/Correccion";
import { formatearFechaNumerica } from "../../../../../shared/utils/fechas";
import { formatearKg } from "../../../../../shared/utils/numeros";
import TablaResponsive from "../../../../../shared/components/TablaResponsive";

interface Props {
    resumen: ResumenCorreccion;
}

const ACCIONES: Record<ResumenCorreccion["salidas"][number]["accion"], { texto: string; clase: string }> = {
    corregida: { texto: "Se corrige", clase: "bg-primary-subtle text-primary-emphasis border-primary-subtle" },
    eliminada: { texto: "Se elimina", clase: "bg-danger-subtle text-danger-emphasis border-danger-subtle" },
    producto_en_cadena: { texto: "Cambia de producto (traslado)", clase: "bg-warning-subtle text-warning-emphasis border-warning-subtle" },
};

const TIPOS = { venta: "Venta", retiro: "Retiro de resguardo", traslado: "Traslado" } as const;

function fecha(iso: string): string {
    return formatearFechaNumerica(new Date(iso + "T00:00:00"));
}

/** Etiqueta de un cambio de la entrada: los de línea llevan la línea, los de cabecera no. */
function queCambio(c: ResumenCorreccion["entrada"][number]): string {
    if (c.campo === "linea_agregada") return "Línea agregada";
    if (c.campo === "linea_eliminada") return "Línea quitada";
    return c.linea ? `${c.etiqueta} · ${c.linea}` : c.etiqueta;
}

/** Paso 3: cómo queda todo si se confirma (lo calcula el backend sin guardar). */
function ResumenCorreccionView({ resumen }: Props) {
    const salidasEliminadas = resumen.salidas.filter((s) => s.accion === "eliminada").length;
    const salidasCorregidas = resumen.salidas.length - salidasEliminadas;

    return (
        <>
            <div className="row g-3 mb-3">
                {[
                    { titulo: "Cambios en la entrada", valor: resumen.entrada.length, icono: "bi-truck" },
                    { titulo: "Salidas que se corrigen", valor: salidasCorregidas, icono: "bi-pencil" },
                    { titulo: "Salidas que se eliminan", valor: salidasEliminadas, icono: "bi-trash" },
                    { titulo: "Lotes trasladados que se actualizan", valor: resumen.cadena.length, icono: "bi-arrow-left-right" },
                ].map((t) => (
                    <div className="col-6 col-lg-3" key={t.titulo}>
                        <div className="border rounded p-2 h-100 bg-body-tertiary">
                            <div className="small text-body-secondary"><i className={`bi ${t.icono} me-1`} aria-hidden="true"></i>{t.titulo}</div>
                            <div className="fs-4 fw-bold">{t.valor}</div>
                        </div>
                    </div>
                ))}
            </div>

            {resumen.avisos.length > 0 || resumen.cambio_costo || resumen.cambio_empresa ? (
                <div className="alert alert-warning small">
                    <ul className="mb-0 ps-3">
                        {resumen.avisos.map((a, i) => <li key={i}>{a}</li>)}
                        {resumen.cambio_costo && <li>Cambia el costo de un lote con ventas: se avisa a Cartera para revisar la utilidad.</li>}
                        {resumen.cambio_empresa && <li>Cambia la empresa: sus ventas pasan a la cartera de la otra empresa.</li>}
                    </ul>
                </div>
            ) : null}

            <h6 className="fw-bold border-bottom pb-2">Entrada</h6>
            {resumen.entrada.length === 0 ? (
                <p className="small text-body-secondary">Sin cambios en la entrada.</p>
            ) : (
                <TablaResponsive>
                    <table className="table table-sm tabla-datos mb-3">
                        <thead><tr><th>Qué cambia</th><th>Antes</th><th>Después</th></tr></thead>
                        <tbody>
                            {resumen.entrada.map((c, i) => (
                                <tr key={i}>
                                    <td>{queCambio(c)}</td>
                                    <td className="text-body-secondary">{c.antes || "—"}</td>
                                    <td className="fw-semibold">{c.despues || "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </TablaResponsive>
            )}

            <h6 className="fw-bold border-bottom pb-2">Salidas, retiros y traslados</h6>
            {resumen.salidas.length === 0 ? (
                <p className="small text-body-secondary">Ninguna salida cambia.</p>
            ) : (
                <TablaResponsive>
                    <table className="table table-sm tabla-datos mb-3">
                        <thead><tr><th>Salida</th><th>Cliente</th><th>Fecha</th><th>Qué pasa</th><th>Antes</th><th>Después</th></tr></thead>
                        <tbody>
                            {resumen.salidas.map((s, i) => (
                                <tr key={i}>
                                    <td className="text-nowrap"><span className="small text-body-secondary">{TIPOS[s.tipo]}</span><div className="fw-semibold">{s.referencia}</div></td>
                                    <td>{s.cliente || "—"}</td>
                                    <td className="text-nowrap">{fecha(s.fecha)}</td>
                                    <td><span className={`badge border ${ACCIONES[s.accion].clase}`}>{ACCIONES[s.accion].texto}</span></td>
                                    <td className="text-body-secondary small">{s.antes || "—"}</td>
                                    <td className="fw-semibold small">{s.despues || "—"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </TablaResponsive>
            )}

            {resumen.cadena.length > 0 && (
                <>
                    <h6 className="fw-bold border-bottom pb-2">Lotes trasladados a otras cámaras</h6>
                    <ul className="small mb-3">
                        {resumen.cadena.map((c, i) => (
                            <li key={i}>{c.lote} en {c.camara}: se actualiza {c.campos.join(", ").toLowerCase()}.</li>
                        ))}
                    </ul>
                </>
            )}

            <h6 className="fw-bold border-bottom pb-2">Existencias de los lotes involucrados</h6>
            <TablaResponsive>
                <table className="table table-sm tabla-datos mb-0">
                    <thead><tr><th>Lote</th><th className="num">Total</th><th className="num">Disponible antes</th><th className="num">Disponible después</th></tr></thead>
                    <tbody>
                        {resumen.existencias.map((e) => (
                            <tr key={e.lote_id}>
                                <td>
                                    {e.lote}
                                    {!e.de_esta_entrada && <span className="badge text-bg-light border ms-2">Otra entrada</span>}
                                </td>
                                <td className="num">{formatearKg(e.total_kilos)} kg</td>
                                <td className="num text-body-secondary">{e.antes === null ? "—" : `${formatearKg(e.antes)} kg`}</td>
                                <td className="num fw-semibold">{formatearKg(e.despues)} kg</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </TablaResponsive>
        </>
    );
}

export default ResumenCorreccionView;
