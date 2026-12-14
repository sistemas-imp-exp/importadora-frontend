import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import PageHeader from "../../../layouts/components/PageHeader";
import AvisoSoloLectura from "../../../shared/components/AvisoSoloLectura";
import BuscadorTabla from "../../../shared/components/BuscadorTabla";
import ConfirmModal from "../../../shared/components/ConfirmModal";
import DensidadToggle from "../../../shared/components/DensidadToggle";
import Paginacion from "../../../shared/components/Paginacion";
import PorPaginaSelect from "../../../shared/components/PorPaginaSelect";
import SearchableSelect from "../../../shared/components/SearchableSelect";
import SkeletonTable from "../../../shared/components/SkeletonTable";
import { useToastContext } from "../../../shared/context/ToastProvider";
import { useAuth } from "../../../shared/hooks/useAuth";
import { useDensidadTabla } from "../../../shared/hooks/useDensidadTabla";
import { obtenerMensajeError } from "../../../shared/utils/apiError";
import { formatearKg } from "../../../shared/utils/numeros";
import ResguardosTabla from "../components/ResguardosTabla";
import ResumenResguardosTabla from "../components/ResumenResguardosTabla";
import type { ResumenResguardos } from "../interfaces/ResumenResguardos";
import LigarEntregaModal from "../components/LigarEntregaModal";
import RetiroResguardoModal from "../components/RetiroResguardoModal";
import type { CrearRetiroRequest, LigarEntregaRequest, Resguardo, Retiro } from "../interfaces/Resguardo";
import {
    cancelarRetiro, descargarResguardos, descargarResumenResguardos, editarRetiro, ligarEntregas, obtenerClientesConResguardo, obtenerResguardos,
    obtenerResumenResguardos, registrarRetiro, type FiltrosResguardos,
} from "../services/resguardos.service";

interface Props {
    /** Desde qué módulo se abre: decide migas, permiso de escritura y textos. */
    area: "INV" | "CAR";
}

const ESTADOS: { valor: FiltrosResguardos["estado"]; etiqueta: string }[] = [
    { valor: "pendiente", etiqueta: "Por entregar" },
    { valor: "entregado", etiqueta: "Entregados" },
    { valor: "todos", etiqueta: "Todos" },
];

/**
 * Producto vendido que el cliente dejó guardado en nuestras cámaras: lo que
 * falta entregar de cada nota y sus retiros. Inventario y Cartera ven y
 * registran lo mismo; cada retiro avisa al otro área.
 */
function ResguardosView({ area }: Props) {
    const { puedeEditar } = useAuth();
    const editable = puedeEditar(area);
    const modulo = area === "INV" ? { nombre: "Inventario", ruta: "/inventario" } : { nombre: "Cartera", ruta: "/cartera" };
    const { mostrarToast } = useToastContext();
    const [densidad, setDensidad] = useDensidadTabla("resguardos");

    // Los avisos de la campana enlazan con ?busqueda=<folio de la venta>.
    const [searchParams] = useSearchParams();
    const parametroBusqueda = searchParams.get("busqueda") ?? "";
    const [busqueda, setBusqueda] = useState(parametroBusqueda);
    const [estado, setEstado] = useState<FiltrosResguardos["estado"]>(parametroBusqueda ? "todos" : "pendiente");
    const [pagina, setPagina] = useState(1);
    const [parametroPrevio, setParametroPrevio] = useState(parametroBusqueda);
    if (parametroBusqueda !== parametroPrevio) {
        setParametroPrevio(parametroBusqueda);
        setBusqueda(parametroBusqueda);
        setEstado("todos");
        setPagina(1);
    }
    const [porPagina, setPorPagina] = useState(25);
    const [clienteId, setClienteId] = useState<number | "">("");
    const [clientes, setClientes] = useState<{ id: number; nombre: string }[]>([]);

    const [resguardos, setResguardos] = useState<Resguardo[]>([]);
    const [total, setTotal] = useState(0);
    const [kilosPendientes, setKilosPendientes] = useState("0");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [recarga, setRecarga] = useState(0);

    const [retirando, setRetirando] = useState<Resguardo | null>(null);
    const [ligando, setLigando] = useState<Resguardo | null>(null);
    const [cancelando, setCancelando] = useState<Retiro | null>(null);
    const [corrigiendo, setCorrigiendo] = useState<{ resguardo: Resguardo; retiro: Retiro } | null>(null);
    const [procesando, setProcesando] = useState(false);
    // Pestaña: control por nota (con retiros) o resumen por cliente (hoja RESUMEN RESG.).
    const [vista, setVista] = useState<"control" | "resumen">("control");
    const [resumen, setResumen] = useState<ResumenResguardos | null>(null);
    const [errorResumen, setErrorResumen] = useState<string | null>(null);
    const [descargando, setDescargando] = useState<"pdf" | "excel" | null>(null);

    useEffect(() => {
        if (vista !== "resumen") return;
        let cancelado = false;
        obtenerResumenResguardos(clienteId)
            .then((datos) => {
                if (cancelado) return;
                setResumen(datos);
                setErrorResumen(null);
            })
            .catch((err) => !cancelado && setErrorResumen(obtenerMensajeError(err)));
        return () => { cancelado = true; };
    }, [vista, clienteId, recarga]);

    async function descargarResumen(formato: "pdf" | "excel") {
        setDescargando(formato);
        try {
            if (vista === "resumen") await descargarResumenResguardos(clienteId, formato);
            else await descargarResguardos({ estado, clienteId, busqueda }, formato);
        } catch (err) {
            mostrarToast("Error al descargar", obtenerMensajeError(err), "danger");
        } finally {
            setDescargando(null);
        }
    }

    useEffect(() => {
        let cancelado = false;
        const id = setTimeout(() => {
            obtenerResguardos({ pagina, porPagina, busqueda, estado, clienteId })
                .then((datos) => {
                    if (cancelado) return;
                    setResguardos(datos.results);
                    setTotal(datos.count);
                    setKilosPendientes(datos.kilos_pendientes);
                    setError(null);
                })
                .catch((e) => { if (!cancelado) setError(obtenerMensajeError(e)); })
                .finally(() => { if (!cancelado) setLoading(false); });
        }, busqueda ? 300 : 0);
        return () => { cancelado = true; clearTimeout(id); };
    }, [pagina, porPagina, busqueda, estado, clienteId, recarga]);

    useEffect(() => {
        obtenerClientesConResguardo().then(setClientes).catch(() => setClientes([]));
    }, [recarga]);

    const opcionesClientes = useMemo(() => clientes.map((c) => ({ value: c.id, label: c.nombre })), [clientes]);

    async function guardarRetiro(retiro: CrearRetiroRequest) {
        const creado = await registrarRetiro(retiro);
        mostrarToast(
            `Retiro ${creado.folio_retiro} registrado`,
            `Se entregaron ${formatearKg(creado.kilos)} kg. ${area === "INV" ? "Cartera" : "Inventario"} recibió el aviso.`,
            "success",
        );
        setRetirando(null);
        setRecarga((n) => n + 1);
    }

    async function guardarCorreccion(datos: CrearRetiroRequest) {
        if (!corrigiendo) return;
        const corregido = await editarRetiro(corrigiendo.retiro.id, datos);
        mostrarToast(
            `Retiro ${corregido.folio_retiro} corregido`,
            `Ahora entrega ${formatearKg(corregido.kilos)} kg. ${area === "INV" ? "Cartera" : "Inventario"} recibió el aviso.`,
            "success",
        );
        setCorrigiendo(null);
        setRecarga((n) => n + 1);
    }

    async function guardarLiga(datos: LigarEntregaRequest) {
        const creado = await ligarEntregas(datos);
        mostrarToast(
            `Entrega ligada como ${creado.folio_retiro}`,
            `${formatearKg(creado.kilos)} kg de la salida ${creado.folio_de_salida}. ${area === "INV" ? "Cartera" : "Inventario"} recibió el aviso.`,
            "success",
        );
        setLigando(null);
        setRecarga((n) => n + 1);
    }

    async function confirmarCancelacion() {
        if (!cancelando) return;
        setProcesando(true);
        try {
            await cancelarRetiro(cancelando.id);
            mostrarToast(
                "Retiro eliminado",
                cancelando.entrega_ligada
                    ? `${cancelando.folio_retiro}: sus líneas regresan a la salida ${cancelando.folio_de_salida}.`
                    : `${cancelando.folio_retiro}: lo entregado vuelve a quedar pendiente.`,
                "success",
            );
            setCancelando(null);
            setRecarga((n) => n + 1);
        } catch (e) {
            mostrarToast("Error del servidor", obtenerMensajeError(e), "danger");
        } finally {
            setProcesando(false);
        }
    }

    function filtrar(cambio: () => void) {
        cambio();
        setPagina(1);
    }

    const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
    const rango = total > 0 && (
        <div className="card-footer d-flex justify-content-between align-items-center flex-wrap gap-2">
            <small className="text-muted">
                Mostrando {(pagina - 1) * porPagina + 1}-{Math.min(pagina * porPagina, total)} de {total}
            </small>
            <Paginacion pagina={pagina} totalPaginas={totalPaginas} onCambiar={setPagina} />
        </div>
    );

    return (
        <>
            <PageHeader
                title="Resguardos"
                subtitle="Producto vendido que el cliente dejó guardado en nuestras cámaras"
                breadcrumbs={[
                    { label: "Inicio", to: "/" },
                    { label: modulo.nombre, to: modulo.ruta },
                    { label: "Resguardos" },
                ]}
            />

            <div className="container-fluid">
                {!editable && <AvisoSoloLectura area={modulo.nombre} />}

                <div className="alert alert-light border small py-2 d-flex gap-2 align-items-start" role="note">
                    <i className="bi bi-info-circle text-body-secondary mt-1" aria-hidden="true"></i>
                    <span>
                        La venta se registra en Salidas como <strong>Venta en resguardo</strong>: por producto, sin lote ni
                        folio de salida, y se cobra completa. Aquí se registra lo que el cliente se va llevando, de los lotes
                        que haya de ese producto (un retiro puede juntar varios lotes y proveedores).
                    </span>
                </div>

                <ul className="nav nav-tabs mb-0">
                    <li className="nav-item">
                        <button type="button" className={`nav-link ${vista === "control" ? "active" : ""}`}
                            aria-current={vista === "control" ? "page" : undefined} onClick={() => setVista("control")}>
                            <i className="bi bi-list-ul me-1" aria-hidden="true"></i>Control por nota
                        </button>
                    </li>
                    <li className="nav-item">
                        <button type="button" className={`nav-link ${vista === "resumen" ? "active" : ""}`}
                            aria-current={vista === "resumen" ? "page" : undefined} onClick={() => setVista("resumen")}>
                            <i className="bi bi-table me-1" aria-hidden="true"></i>Resumen por cliente
                        </button>
                    </li>
                </ul>

                {vista === "resumen" ? (
                    <div className="card card-outline card-primary rounded-top-0">
                        <div className="card-header d-flex flex-wrap gap-2 align-items-center">
                            <h3 className="card-title mb-0 me-auto">
                                Resumen de resguardos
                                {resumen && (
                                    <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle fw-normal ms-2">
                                        {formatearKg(resumen.kilos)} kg por entregar
                                    </span>
                                )}
                            </h3>
                            <div style={{ minWidth: "14rem" }}>
                                <SearchableSelect
                                    placeholder="Todos los clientes"
                                    options={opcionesClientes}
                                    value={clienteId}
                                    onChange={(v) => setClienteId(v)}
                                />
                            </div>
                            <div className="btn-group btn-group-sm" role="group" aria-label="Descargar resumen">
                                <button type="button" className="btn btn-outline-success" disabled={descargando !== null}
                                    onClick={() => descargarResumen("excel")}>
                                    {descargando === "excel" ? (
                                        <span className="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>
                                    ) : (
                                        <i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>
                                    )}
                                    Excel
                                </button>
                                <button type="button" className="btn btn-outline-danger" disabled={descargando !== null}
                                    onClick={() => descargarResumen("pdf")}>
                                    {descargando === "pdf" ? (
                                        <span className="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>
                                    ) : (
                                        <i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>
                                    )}
                                    PDF
                                </button>
                            </div>
                        </div>
                        {errorResumen ? (
                            <div className="card-body"><div className="alert alert-danger mb-0" role="alert">{errorResumen}</div></div>
                        ) : !resumen ? (
                            <div className="card-body"><SkeletonTable columnas={8} filas={5} /></div>
                        ) : (
                            <div className="card-body p-0"><ResumenResguardosTabla resumen={resumen} /></div>
                        )}
                        <div className="card-footer small text-body-secondary">
                            <i className="bi bi-info-circle me-1" aria-hidden="true"></i>
                            Kilos por entregar a hoy, por nota y producto. Total = kilos × precio de la venta. El proveedor es el de
                            los lotes ya entregados o, si aún no hay entregas, el del control del área al cargar los resguardos.
                        </div>
                    </div>
                ) : (
                <div className="card card-outline card-primary rounded-top-0">
                    <div className="card-header d-flex flex-wrap gap-2 align-items-center">
                        <h3 className="card-title mb-0 me-auto">
                            Resguardos
                            <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle fw-normal ms-2">
                                {formatearKg(kilosPendientes)} kg por entregar
                            </span>
                        </h3>
                        <BuscadorTabla
                            valor={busqueda}
                            onChange={(v) => filtrar(() => setBusqueda(v))}
                            placeholder="Folio, nota, cliente o RES-..."
                        />
                        <div style={{ minWidth: "14rem" }}>
                            <SearchableSelect
                                placeholder="Todos los clientes"
                                options={opcionesClientes}
                                value={clienteId}
                                onChange={(v) => filtrar(() => setClienteId(v))}
                            />
                        </div>
                        <div className="btn-group btn-group-sm" role="group" aria-label="Estado">
                            {ESTADOS.map((e) => (
                                <button key={e.valor} type="button" aria-pressed={estado === e.valor}
                                    className={`btn ${estado === e.valor ? "btn-primary" : "btn-outline-secondary"}`}
                                    onClick={() => filtrar(() => setEstado(e.valor))}>
                                    {e.etiqueta}
                                </button>
                            ))}
                        </div>
                        <PorPaginaSelect valor={porPagina} onChange={(v) => filtrar(() => setPorPagina(v))} />
                        <DensidadToggle valor={densidad} onChange={setDensidad} />
                        <div className="btn-group btn-group-sm" role="group" aria-label="Descargar resguardos">
                            <button type="button" className="btn btn-outline-success" disabled={descargando !== null}
                                title="Descargar en Excel los resguardos con estos filtros (todas las páginas)"
                                onClick={() => descargarResumen("excel")}>
                                {descargando === "excel" ? (
                                    <span className="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>
                                ) : (
                                    <i className="bi bi-file-earmark-excel me-1" aria-hidden="true"></i>
                                )}
                                Excel
                            </button>
                            <button type="button" className="btn btn-outline-danger" disabled={descargando !== null}
                                title="Descargar en PDF los resguardos con estos filtros (todas las páginas)"
                                onClick={() => descargarResumen("pdf")}>
                                {descargando === "pdf" ? (
                                    <span className="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>
                                ) : (
                                    <i className="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>
                                )}
                                PDF
                            </button>
                        </div>
                    </div>

                    {loading ? (
                        <div className="card-body"><SkeletonTable columnas={6} filas={4} /></div>
                    ) : error ? (
                        <div className="card-body"><div className="alert alert-danger mb-0" role="alert">{error}</div></div>
                    ) : (
                        <>
                            <div className="card-body p-0">
                                <ResguardosTabla
                                    resguardos={resguardos}
                                    densidad={densidad}
                                    onRetirar={editable ? setRetirando : undefined}
                                    onLigar={editable ? setLigando : undefined}
                                    onCancelarRetiro={editable ? setCancelando : undefined}
                                    onEditarRetiro={editable ? (resguardo, retiro) => setCorrigiendo({ resguardo, retiro }) : undefined}
                                />
                            </div>
                            {rango}
                        </>
                    )}
                </div>
                )}
            </div>

            {retirando && (
                <RetiroResguardoModal
                    key={retirando.id}
                    resguardo={retirando}
                    onCerrar={() => setRetirando(null)}
                    onRegistrar={guardarRetiro}
                />
            )}

            {corrigiendo && (
                <RetiroResguardoModal
                    key={`corregir-${corrigiendo.retiro.id}`}
                    resguardo={corrigiendo.resguardo}
                    retiro={corrigiendo.retiro}
                    onCerrar={() => setCorrigiendo(null)}
                    onRegistrar={guardarCorreccion}
                />
            )}

            {ligando && (
                <LigarEntregaModal
                    key={ligando.id}
                    resguardo={ligando}
                    onCerrar={() => setLigando(null)}
                    onLigar={guardarLiga}
                />
            )}

            <ConfirmModal
                show={cancelando !== null}
                isLoading={procesando}
                onCancel={() => setCancelando(null)}
                onConfirm={confirmarCancelacion}
            >
                <div className="text-center">
                    <i className="bi bi-exclamation-triangle-fill text-warning fs-1" aria-hidden="true"></i>
                    <h3 className="fs-5 fw-semibold">¿Eliminar el retiro {cancelando?.folio_retiro}?</h3>
                    <p className="small text-body-secondary mt-2">
                        {cancelando?.entrega_ligada ? (
                            <>
                                Se desliga: los {formatearKg(cancelando.kilos)} kg vuelven a quedar pendientes y sus líneas
                                regresan a la salida {cancelando.folio_de_salida} (las existencias no cambian). Se avisa al otro área.
                            </>
                        ) : (
                            <>
                                Los {cancelando ? formatearKg(cancelando.kilos) : ""} kg vuelven a quedar pendientes de entregar y
                                regresan a la existencia de sus lotes. Se avisa al otro área.
                            </>
                        )}
                    </p>
                </div>
            </ConfirmModal>
        </>
    );
}

export default ResguardosView;
