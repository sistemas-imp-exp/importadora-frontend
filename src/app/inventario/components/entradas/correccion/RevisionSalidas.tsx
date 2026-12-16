import { useMemo, useState } from "react";
import type { CrearEntradaRequest } from "../../../interfaces/entradas/Entrada";
import type { DependienteApi, ReferenciaLote } from "../../../interfaces/entradas/Correccion";
import type { LoteDisponible } from "../../../utils/lotesDisponibles";
import {
    claveRef, consumoPorLinea, etiquetaExterno, etiquetaLinea, evaluarSalidas, indiceOriginal,
    type Decision, type Evaluacion, type Hallazgo,
} from "../../../utils/correccionEntrada";
import { formatearFechaNumerica } from "../../../../../shared/utils/fechas";
import { formatearKg } from "../../../../../shared/utils/numeros";
import CampoNumero from "../../../../../shared/components/CampoNumero";
import TablaResponsive from "../../../../../shared/components/TablaResponsive";
import SelectorLotesModal from "../../salidas/SelectorLotesModal";

interface Props {
    borrador: CrearEntradaRequest;
    dependientes: DependienteApi[];
    decisiones: Record<number, Decision>;
    onCambiarDecision: (id: number, decision: Decision) => void;
    externos: Record<number, LoteDisponible>;
    lotesExternos: LoteDisponible[] | null;
    onPedirLotesExternos: () => Promise<void>;
    onElegirExterno: (lote: LoteDisponible) => void;
    nombreProducto: (id: number) => string;
    nombreCamara: (id: number | null) => string;
}

const TIPOS: Record<DependienteApi["tipo"], { texto: string; clase: string }> = {
    venta: { texto: "Venta", clase: "bg-primary-subtle text-primary-emphasis border-primary-subtle" },
    retiro: { texto: "Retiro de resguardo", clase: "bg-info-subtle text-info-emphasis border-info-subtle" },
    traslado: { texto: "Traslado", clase: "bg-secondary-subtle text-secondary-emphasis border-secondary-subtle" },
};

const ESTADOS: Record<Evaluacion["estado"], { texto: string; clase: string; icono: string }> = {
    ok: { texto: "Coincide", clase: "bg-success-subtle text-success-emphasis border-success-subtle", icono: "bi-check-circle" },
    cambia: { texto: "Se corrige", clase: "bg-primary-subtle text-primary-emphasis border-primary-subtle", icono: "bi-pencil" },
    revisar: { texto: "Revisa", clase: "bg-warning-subtle text-warning-emphasis border-warning-subtle", icono: "bi-exclamation-triangle" },
    error: { texto: "No coincide", clase: "bg-danger-subtle text-danger-emphasis border-danger-subtle", icono: "bi-x-octagon" },
};

const CLASE_HALLAZGO: Record<Hallazgo["gravedad"], string> = {
    error: "text-danger",
    revisar: "text-warning-emphasis",
    aviso: "text-body-secondary",
};

function fecha(iso: string): string {
    return formatearFechaNumerica(new Date(iso + "T00:00:00"));
}

function RevisionSalidas({
    borrador, dependientes, decisiones, onCambiarDecision, externos, lotesExternos,
    onPedirLotesExternos, onElegirExterno, nombreProducto, nombreCamara,
}: Props) {
    const [eligiendoPara, setEligiendoPara] = useState<DependienteApi | null>(null);
    const [soloPendientes, setSoloPendientes] = useState(false);
    const ctx = useMemo(
        () => ({ borrador, externos, nombreProducto, nombreCamara }),
        [borrador, externos, nombreProducto, nombreCamara],
    );
    const evaluaciones = useMemo(() => evaluarSalidas(dependientes, decisiones, ctx), [dependientes, decisiones, ctx]);
    const consumo = consumoPorLinea(evaluaciones, dependientes);
    const conteo = { error: 0, revisar: 0, cambia: 0, ok: 0 };
    for (const ev of Object.values(evaluaciones)) conteo[ev.estado] += 1;
    const visibles = soloPendientes
        ? dependientes.filter((d) => ["error", "revisar"].includes(evaluaciones[d.id].estado))
        : dependientes;

    function editar(dep: DependienteApi, cambios: Partial<{ lote: ReferenciaLote; cajas: string; total_kilos: string }>) {
        const actual = decisiones[dep.id];
        const ev = evaluaciones[dep.id];
        const original = indiceOriginal(dep, borrador);
        const base = actual?.accion === "editar" ? actual : {
            accion: "editar" as const,
            lote: ev.destino?.ref ?? (original >= 0 ? { linea: original } : { linea: 0 }),
            cajas: String(dep.cajas),
            total_kilos: dep.total_kilos,
        };
        onCambiarDecision(dep.id, { ...base, ...cambios, confirmado: false });
    }

    function cambiarLote(dep: DependienteApi, valor: string) {
        if (valor === "otro") {
            setEligiendoPara(dep);
            if (!lotesExternos) onPedirLotesExternos();
            return;
        }
        const [tipo, numero] = valor.split(":");
        editar(dep, { lote: tipo === "l" ? { linea: Number(numero) } : { id: Number(numero) } });
    }

    function restaurar(dep: DependienteApi) {
        onCambiarDecision(dep.id, { accion: "conservar" });
    }

    /** Las que solo esperan confirmar su cambio de producto (sin errores). */
    const porConfirmar = dependientes.filter((d) => evaluaciones[d.id].estado === "revisar");

    function confirmarTodos() {
        for (const dep of porConfirmar) confirmarCambioProducto(dep);
    }

    function confirmarCambioProducto(dep: DependienteApi) {
        const actual = decisiones[dep.id] ?? { accion: "conservar" };
        if (actual.accion !== "eliminar") onCambiarDecision(dep.id, { ...actual, confirmado: true });
    }

    return (
        <>
            <div className="alert alert-light border small mb-3">
                <i className="bi bi-info-circle me-1" aria-hidden="true"></i>
                Estas son las salidas, retiros de resguardo y traslados que ya salieron de esta entrada. Las que ya no
                concuerdan con la entrada corregida están marcadas: <strong>pásalas al lote correcto</strong>, ajusta
                sus cajas y kilos o <strong>elimínalas</strong>. Nada se guarda hasta confirmar en el paso 3.
            </div>

            {/* Tablero por línea: cuánto entra y cuánto sale de cada una */}
            <div className="card card-outline card-secondary mb-3">
                <div className="card-header"><h3 className="card-title fs-6 fw-bold m-0">Líneas de la entrada corregida</h3></div>
                <div className="card-body p-0">
                    <TablaResponsive>
                        <table className="table table-sm tabla-datos mb-0">
                            <thead>
                                <tr>
                                    <th>Línea</th>
                                    <th className="num">Entran</th>
                                    <th className="num">Salen</th>
                                    <th className="num">Quedan</th>
                                </tr>
                            </thead>
                            <tbody>
                                {borrador.detalles.map((linea, i) => {
                                    const sale = consumo[i] ?? 0;
                                    const queda = Number(linea.total_kilos) - sale;
                                    return (
                                        <tr key={i}>
                                            <td>
                                                {etiquetaLinea(linea, i, ctx)}
                                                {!linea.id && <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle ms-2">Nueva</span>}
                                            </td>
                                            <td className="num">{formatearKg(linea.total_kilos)} kg</td>
                                            <td className="num">{formatearKg(sale)} kg</td>
                                            <td className={`num fw-semibold ${queda < -0.0005 ? "text-danger" : ""}`}>
                                                {queda < -0.0005 && <i className="bi bi-x-octagon me-1" aria-hidden="true"></i>}
                                                {formatearKg(queda)} kg
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </TablaResponsive>
                </div>
            </div>

            <div className="card card-outline card-warning mb-3">
                <div className="card-header d-flex flex-wrap gap-2 align-items-center">
                    <h3 className="card-title fs-6 fw-bold m-0 me-auto">Paso 2 · Salidas de esta entrada</h3>
                    <span className="badge bg-danger-subtle text-danger-emphasis border border-danger-subtle">{conteo.error} no coinciden</span>
                    <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle">{conteo.revisar} por revisar</span>
                    <span className="badge bg-primary-subtle text-primary-emphasis border border-primary-subtle">{conteo.cambia} se corrigen</span>
                    <span className="badge bg-success-subtle text-success-emphasis border border-success-subtle">{conteo.ok} coinciden</span>
                    {porConfirmar.length > 1 && (
                        <button type="button" className="btn btn-sm btn-warning" onClick={confirmarTodos}
                            title="Todas estas salidas realmente fueron del producto corregido">
                            <i className="bi bi-check2-all me-1" aria-hidden="true"></i>Confirmar los {porConfirmar.length} cambios de producto
                        </button>
                    )}
                    <div className="form-check form-switch m-0 ms-2">
                        <input className="form-check-input" type="checkbox" id="solo-pendientes" checked={soloPendientes}
                            onChange={(e) => setSoloPendientes(e.target.checked)} />
                        <label className="form-check-label small" htmlFor="solo-pendientes">Solo pendientes</label>
                    </div>
                </div>
                <div className="card-body p-0">
                    <TablaResponsive alturaMaxima="60vh">
                        <table className="table table-sm tabla-datos align-middle mb-0">
                            <thead>
                                <tr>
                                    <th>Estado</th>
                                    <th>Salida</th>
                                    <th>Cliente / destino</th>
                                    <th>Fecha</th>
                                    <th>Producto</th>
                                    <th style={{ minWidth: "18rem" }}>Sale del lote</th>
                                    <th className="num" style={{ width: "6.5rem" }}>Cajas</th>
                                    <th className="num" style={{ width: "8.5rem" }}>Kilos</th>
                                    <th className="text-end">Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibles.length === 0 && (
                                    <tr><td colSpan={9} className="text-center text-body-secondary py-4">No hay salidas pendientes de revisar.</td></tr>
                                )}
                                {visibles.map((dep) => {
                                    const ev = evaluaciones[dep.id];
                                    const decision = decisiones[dep.id] ?? { accion: "conservar" };
                                    const estado = ESTADOS[ev.estado];
                                    const tipo = TIPOS[dep.tipo];
                                    const valorLote = ev.destino ? claveRef(ev.destino.ref) : "";
                                    return (
                                        <tr key={dep.id} className={ev.eliminar ? "text-decoration-line-through text-body-secondary" : ""}>
                                            <td>
                                                <span className={`badge border ${estado.clase}`}>
                                                    <i className={`bi ${estado.icono} me-1`} aria-hidden="true"></i>
                                                    {ev.eliminar ? "Se elimina" : estado.texto}
                                                </span>
                                                {ev.hallazgos.length > 0 && (
                                                    <ul className="list-unstyled small mb-0 mt-1" style={{ maxWidth: "22rem", textDecoration: "none" }}>
                                                        {ev.hallazgos.map((h, i) => (
                                                            <li key={i} className={CLASE_HALLAZGO[h.gravedad]}>{h.texto}</li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </td>
                                            <td className="text-nowrap">
                                                <span className={`badge border me-1 ${tipo.clase}`}>{tipo.texto}</span>
                                                <div className="fw-semibold">{dep.referencia}</div>
                                                {dep.notas && <div className="small text-body-secondary">{dep.notas}</div>}
                                            </td>
                                            <td>{dep.traslado ? `→ ${dep.traslado.camara_destino}` : dep.cliente ?? "—"}</td>
                                            <td className="text-nowrap">{fecha(dep.fecha)}</td>
                                            <td className="text-nowrap">
                                                {ev.cambiaProducto ? (
                                                    <>
                                                        <span className="text-body-secondary text-decoration-line-through">{dep.producto.nombre}</span>
                                                        <div className="fw-semibold">{ev.destino ? nombreProducto(ev.destino.productoId) : ""}</div>
                                                    </>
                                                ) : dep.producto.nombre}
                                            </td>
                                            <td>
                                                {!ev.eliminar && (
                                                    <select
                                                        className={`form-select form-select-sm ${ev.estado === "error" && !ev.destino ? "is-invalid" : ""}`}
                                                        value={valorLote}
                                                        aria-label={`Lote del que sale ${dep.referencia}`}
                                                        onChange={(e) => cambiarLote(dep, e.target.value)}
                                                    >
                                                        {!ev.destino && <option value="">— Elige el lote —</option>}
                                                        {borrador.detalles.map((linea, i) => (
                                                            <option key={i} value={`l:${i}`}>{etiquetaLinea(linea, i, ctx)}</option>
                                                        ))}
                                                        {Object.values(externos).map((lote) => (
                                                            <option key={lote.entradaDetalleId} value={`e:${lote.entradaDetalleId}`}>{etiquetaExterno(lote)}</option>
                                                        ))}
                                                        <option value="otro">Otro lote (de otra entrada)…</option>
                                                    </select>
                                                )}
                                            </td>
                                            <td className="num">
                                                {!ev.eliminar && (
                                                    <CampoNumero
                                                        className="form-control form-control-sm text-end"
                                                        decimales={0}
                                                        value={decision.accion === "editar" ? decision.cajas : String(dep.cajas)}
                                                        onChange={(v) => editar(dep, { cajas: v })}
                                                        aria-label={`Cajas de ${dep.referencia}`}
                                                    />
                                                )}
                                            </td>
                                            <td className="num">
                                                {!ev.eliminar && (
                                                    <CampoNumero
                                                        className="form-control form-control-sm text-end"
                                                        decimales={3}
                                                        value={decision.accion === "editar" ? decision.total_kilos : dep.total_kilos}
                                                        onChange={(v) => editar(dep, { total_kilos: v })}
                                                        aria-label={`Kilos de ${dep.referencia}`}
                                                    />
                                                )}
                                            </td>
                                            <td className="text-end text-nowrap">
                                                {ev.estado === "revisar" && !ev.eliminar && (
                                                    <button type="button" className="btn btn-sm btn-warning me-1" onClick={() => confirmarCambioProducto(dep)}
                                                        title="La salida realmente fue de este producto">
                                                        <i className="bi bi-check2 me-1" aria-hidden="true"></i>Confirmar
                                                    </button>
                                                )}
                                                {decision.accion !== "conservar" && (
                                                    <button type="button" className="btn btn-sm btn-outline-secondary me-1" onClick={() => restaurar(dep)}
                                                        title="Deshacer lo que cambiaste en esta salida">
                                                        <i className="bi bi-arrow-counterclockwise" aria-hidden="true"></i>
                                                        <span className="visually-hidden">Deshacer</span>
                                                    </button>
                                                )}
                                                {!ev.eliminar && (
                                                    <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => onCambiarDecision(dep.id, { accion: "eliminar" })}
                                                        title={dep.traslado ? "Eliminar el traslado" : "Eliminar esta línea de la salida"}>
                                                        <i className="bi bi-trash" aria-hidden="true"></i>
                                                        <span className="visually-hidden">Eliminar</span>
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </TablaResponsive>
                </div>
            </div>

            <SelectorLotesModal
                show={eligiendoPara !== null}
                lotes={(lotesExternos ?? []).filter((l) => !borrador.detalles.some((d) => d.id === l.entradaDetalleId))}
                yaAgregados={[]}
                titulo={eligiendoPara ? `Lote del que realmente salió ${eligiendoPara.referencia}` : ""}
                seleccionUnica
                onCerrar={() => setEligiendoPara(null)}
                onAgregar={([lote]) => {
                    if (eligiendoPara && lote) {
                        onElegirExterno(lote);
                        editar(eligiendoPara, { lote: { id: lote.entradaDetalleId } });
                    }
                    setEligiendoPara(null);
                }}
            />
        </>
    );
}

export default RevisionSalidas;
