import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import PageHeader from "../../../../layouts/components/PageHeader";
import SkeletonTable from "../../../../shared/components/SkeletonTable";
import LoadingButton from "../../../../shared/components/LoadingButton";
import { obtenerMensajeError } from "../../../../shared/utils/apiError";
import { useToastContext } from "../../../../shared/context/ToastProvider";
import { obtenerEmpresas } from "../../services/empresa.service";
import { obtenerProveedores } from "../../services/proveedor.service";
import { obtenerCamaras } from "../../services/camara.service";
import { obtenerProductos } from "../../services/producto.service";
import { obtenerExistencias } from "../../services/existencia.service";
import { enviarCorreccionEntrada, obtenerCorreccionEntrada } from "../../services/entrada.service";
import type { Empresa } from "../../interfaces/empresas/Empresa";
import type { Proveedor } from "../../interfaces/proveedores/Proveedor";
import type { Camara } from "../../interfaces/camaras/Camara";
import type { Producto } from "../../interfaces/productos/Producto";
import type { CrearEntradaRequest } from "../../interfaces/entradas/Entrada";
import type { EstadoCorreccionApi, ResumenCorreccion } from "../../interfaces/entradas/Correccion";
import EntradaForm from "../../components/entradas/EntradaForm";
import RevisionSalidas from "../../components/entradas/correccion/RevisionSalidas";
import ResumenCorreccionView from "../../components/entradas/correccion/ResumenCorreccionView";
import { cambiosParaApi, evaluarSalidas, type Decision } from "../../utils/correccionEntrada";
import { construirLotesDisponibles, type LoteDisponible } from "../../utils/lotesDisponibles";

type Paso = 1 | 2 | 3;

const PASOS: { numero: Paso; titulo: string }[] = [
    { numero: 1, titulo: "Corregir la entrada" },
    { numero: 2, titulo: "Revisar salidas" },
    { numero: 3, titulo: "Confirmar" },
];

/**
 * Las decisiones del paso 2 citan líneas del borrador por índice. Si en el
 * paso 1 se agregan o quitan líneas, los índices se mueven: se remapean por el
 * id de la línea y se descartan los que apuntaban a una línea nueva o quitada.
 */
function remapearDecisiones(
    decisiones: Record<number, Decision>,
    anterior: CrearEntradaRequest | null,
    nuevo: CrearEntradaRequest,
): Record<number, Decision> {
    if (!anterior) return decisiones;
    const resultado: Record<number, Decision> = {};
    for (const [id, decision] of Object.entries(decisiones)) {
        if (decision.accion !== "editar" || !("linea" in decision.lote)) {
            resultado[Number(id)] = decision;
            continue;
        }
        const lineaId = anterior.detalles[decision.lote.linea]?.id;
        const indice = lineaId ? nuevo.detalles.findIndex((l) => l.id === lineaId) : -1;
        if (indice >= 0) resultado[Number(id)] = { ...decision, lote: { linea: indice } };
    }
    return resultado;
}

function CorregirEntradaView() {
    const { id } = useParams();
    const entradaId = Number(id);
    const navigate = useNavigate();
    const { mostrarToast } = useToastContext();

    const [estado, setEstado] = useState<EstadoCorreccionApi | null>(null);
    const [empresas, setEmpresas] = useState<Empresa[]>([]);
    const [proveedores, setProveedores] = useState<Proveedor[]>([]);
    const [camaras, setCamaras] = useState<Camara[]>([]);
    const [productos, setProductos] = useState<Producto[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [cargando, setCargando] = useState(true);

    const [paso, setPaso] = useState<Paso>(1);
    const [borrador, setBorrador] = useState<CrearEntradaRequest | null>(null);
    const [decisiones, setDecisiones] = useState<Record<number, Decision>>({});
    const [externos, setExternos] = useState<Record<number, LoteDisponible>>({});
    const [lotesExternos, setLotesExternos] = useState<LoteDisponible[] | null>(null);
    const [resumen, setResumen] = useState<ResumenCorreccion | null>(null);
    const [motivo, setMotivo] = useState("");
    const [enviando, setEnviando] = useState(false);
    const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
    const [conflicto, setConflicto] = useState(false);

    // Se carga una sola vez: la corrección trabaja sobre esa foto (su `version`).
    useEffect(() => {
        let vigente = true;
        Promise.all([
            obtenerCorreccionEntrada(entradaId), obtenerEmpresas(), obtenerProveedores(), obtenerCamaras(), obtenerProductos(),
        ])
            .then(([datos, e, pv, c, pr]) => {
                if (!vigente) return;
                setEstado(datos);
                setEmpresas(e);
                setProveedores(pv);
                setCamaras(c);
                setProductos(pr);
            })
            .catch((err) => { if (vigente) setError(obtenerMensajeError(err)); })
            .finally(() => { if (vigente) setCargando(false); });
        return () => { vigente = false; };
    }, [entradaId]);

    // Cerrar o recargar la pestaña a medio corregir no guarda nada; solo se avisa.
    useEffect(() => {
        if (!borrador) return;
        const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); };
        window.addEventListener("beforeunload", avisar);
        return () => window.removeEventListener("beforeunload", avisar);
    }, [borrador]);

    const nombreProducto = useCallback((pid: number) => {
        const p = productos.find((x) => x.id === pid);
        return p ? `${p.talla} ${p.tipo}`.trim() : "—";
    }, [productos]);
    const nombreCamara = useCallback(
        (cid: number | null) => (cid ? camaras.find((c) => c.id === cid)?.nombre ?? "—" : "Venta directa"),
        [camaras],
    );

    function cancelar() {
        navigate("/inventario/entradas");
    }

    async function siguienteDesdeEntrada(nuevo: CrearEntradaRequest) {
        setDecisiones((actual) => remapearDecisiones(actual, borrador, nuevo));
        setBorrador(nuevo);
        setResumen(null);
        setErrorEnvio(null);
        setPaso(2);
        window.scrollTo({ top: 0 });
    }

    async function pedirLotesExternos() {
        try {
            setLotesExternos(construirLotesDisponibles(await obtenerExistencias()));
        } catch (err) {
            mostrarToast("Error al cargar lotes", obtenerMensajeError(err), "danger");
        }
    }

    function cuerpo(confirmar: boolean) {
        if (!estado || !borrador) throw new Error("Sin borrador");
        return {
            version: estado.version,
            motivo: motivo.trim(),
            confirmar,
            fecha: borrador.fecha,
            empresa_id: borrador.empresa_id,
            es_internacional: borrador.es_internacional,
            detalles: borrador.detalles,
            salidas: cambiosParaApi(estado.dependientes, decisiones),
        };
    }

    function manejarErrorEnvio(err: unknown) {
        if (axios.isAxiosError(err) && err.response?.status === 409) setConflicto(true);
        setErrorEnvio(obtenerMensajeError(err));
    }

    async function verResumen() {
        setEnviando(true);
        setErrorEnvio(null);
        try {
            setResumen(await enviarCorreccionEntrada(entradaId, cuerpo(false)));
            setPaso(3);
            window.scrollTo({ top: 0 });
        } catch (err) {
            manejarErrorEnvio(err);
        } finally {
            setEnviando(false);
        }
    }

    async function confirmar() {
        if (!motivo.trim()) {
            setErrorEnvio("Escribe el motivo de la corrección.");
            return;
        }
        setEnviando(true);
        setErrorEnvio(null);
        try {
            await enviarCorreccionEntrada(entradaId, cuerpo(true));
            mostrarToast("Entrada corregida", "La entrada y sus salidas se corrigieron. Quedó registro en Auditoría de entradas.", "success");
            setBorrador(null);
            navigate("/inventario/entradas");
        } catch (err) {
            manejarErrorEnvio(err);
        } finally {
            setEnviando(false);
        }
    }

    const evaluaciones = estado && borrador
        ? evaluarSalidas(estado.dependientes, decisiones, { borrador, externos, nombreProducto, nombreCamara })
        : {};
    const bloqueos = Object.values(evaluaciones).filter((e) => e.estado === "error" || e.estado === "revisar").length;

    return (
        <>
            <PageHeader
                title={`Corregir entrada #${entradaId}`}
                subtitle="Entrada con salidas: se corrige junto con sus salidas"
                breadcrumbs={[
                    { label: "Inicio", to: "/" },
                    { label: "Inventario", to: "/inventario" },
                    { label: "Entradas", to: "/inventario/entradas" },
                    { label: "Corregir" },
                ]}
            />
            <div className="container-fluid">
                {cargando ? (
                    <SkeletonTable columnas={5} filas={4} />
                ) : error || !estado ? (
                    <div className="alert alert-danger">
                        {error ?? "No se pudo cargar la entrada."} <Link to="/inventario/entradas">Volver a Entradas</Link>
                    </div>
                ) : !estado.puede_corregir ? (
                    <div className="alert alert-warning">
                        <i className="bi bi-lock-fill me-1" aria-hidden="true"></i>
                        Solo un supervisor de Inventario puede corregir una entrada que ya tiene salidas.{" "}
                        <Link to="/inventario/entradas">Volver a Entradas</Link>
                    </div>
                ) : (
                    <>
                        <ol className="list-unstyled d-flex flex-wrap gap-2 mb-3" aria-label="Pasos de la corrección">
                            {PASOS.map((p) => (
                                <li key={p.numero}
                                    className={`badge border fs-6 fw-normal ${paso === p.numero ? "bg-primary text-white border-primary" : paso > p.numero ? "bg-success-subtle text-success-emphasis border-success-subtle" : "text-bg-light"}`}
                                    aria-current={paso === p.numero ? "step" : undefined}>
                                    {paso > p.numero && <i className="bi bi-check-lg me-1" aria-hidden="true"></i>}
                                    {p.numero}. {p.titulo}
                                </li>
                            ))}
                        </ol>

                        {conflicto && (
                            <div className="alert alert-danger d-flex flex-wrap align-items-center gap-2">
                                <span className="me-auto">
                                    <i className="bi bi-exclamation-octagon me-1" aria-hidden="true"></i>
                                    Mientras corregías, alguien registró o cambió algo de esta entrada. No se guardó nada.
                                    Vuelve a empezar con los datos al día.
                                </span>
                                <button type="button" className="btn btn-sm btn-danger" onClick={() => window.location.reload()}>
                                    Volver a empezar
                                </button>
                            </div>
                        )}

                        {/* El paso 1 se oculta (no se desmonta) para conservar lo capturado al regresar. */}
                        <div className={paso === 1 ? "" : "d-none"}>
                            {estado.dependientes.length > 0 && (
                                <div className="alert alert-info small">
                                    <i className="bi bi-info-circle me-1" aria-hidden="true"></i>
                                    Esta entrada ya tiene {estado.dependientes.length} salida(s), retiro(s) o traslado(s). Corrige aquí
                                    la entrada con los datos buenos (puedes cambiar productos, cantidades, agregar o quitar líneas);
                                    en el siguiente paso corriges las salidas que ya no concuerden. Nada se guarda hasta confirmar.
                                </div>
                            )}
                            <EntradaForm
                                empresas={empresas}
                                proveedores={proveedores}
                                camaras={camaras}
                                productos={productos}
                                entrada={estado.entrada}
                                onGuardar={siguienteDesdeEntrada}
                                onCancelar={cancelar}
                                modoCorreccion
                            />
                        </div>

                        {paso === 2 && borrador && (
                            <>
                                <RevisionSalidas
                                    borrador={borrador}
                                    dependientes={estado.dependientes}
                                    decisiones={decisiones}
                                    onCambiarDecision={(depId, decision) => setDecisiones((a) => ({ ...a, [depId]: decision }))}
                                    externos={externos}
                                    lotesExternos={lotesExternos}
                                    onPedirLotesExternos={pedirLotesExternos}
                                    onElegirExterno={(lote) => setExternos((a) => ({ ...a, [lote.entradaDetalleId]: lote }))}
                                    nombreProducto={nombreProducto}
                                    nombreCamara={nombreCamara}
                                />
                                {errorEnvio && <div className="alert alert-danger small">{errorEnvio}</div>}
                                <div className="d-flex flex-wrap justify-content-end gap-2 mb-4">
                                    <button type="button" className="btn btn-outline-secondary me-auto" onClick={() => setPaso(1)}>
                                        <i className="bi bi-arrow-left me-1"></i> Regresar a la entrada
                                    </button>
                                    <button type="button" className="btn btn-outline-secondary" onClick={cancelar}>Cancelar corrección</button>
                                    <span title={bloqueos ? `Faltan ${bloqueos} salida(s) por corregir o confirmar` : undefined}>
                                        {enviando ? (
                                            <LoadingButton isLoading text="Revisando..." onClick={() => Promise.resolve()} />
                                        ) : (
                                            <button type="button" className="btn btn-primary" disabled={bloqueos > 0} onClick={verResumen}>
                                                Siguiente: ver resumen <i className="bi bi-arrow-right ms-1"></i>
                                            </button>
                                        )}
                                    </span>
                                </div>
                            </>
                        )}

                        {paso === 3 && resumen && (
                            <div className="card card-outline card-success mb-4">
                                <div className="card-header">
                                    <h3 className="card-title fs-6 fw-bold m-0">Paso 3 · Así quedará todo si confirmas</h3>
                                </div>
                                <div className="card-body">
                                    <ResumenCorreccionView resumen={resumen} />
                                    <div className="mt-4">
                                        <label className="form-label small text-uppercase fw-semibold text-body-secondary" htmlFor="motivo-correccion">
                                            Motivo de la corrección <span className="text-danger">*</span>
                                        </label>
                                        <textarea
                                            id="motivo-correccion"
                                            className={`form-control ${errorEnvio && !motivo.trim() ? "is-invalid" : ""}`}
                                            rows={2}
                                            maxLength={200}
                                            placeholder="Ej. El almacén mandó el producto equivocado: era 70-80 FREEZADO"
                                            value={motivo}
                                            onChange={(e) => setMotivo(e.target.value)}
                                        />
                                        <div className="form-text">Queda en Auditoría de entradas junto con quién corrigió y todo lo que cambió.</div>
                                    </div>
                                    {errorEnvio && <div className="alert alert-danger small mt-3 mb-0">{errorEnvio}</div>}
                                </div>
                                <div className="card-footer d-flex flex-wrap justify-content-end gap-2">
                                    <button type="button" className="btn btn-outline-secondary me-auto" onClick={() => setPaso(2)}>
                                        <i className="bi bi-arrow-left me-1"></i> Regresar a las salidas
                                    </button>
                                    <button type="button" className="btn btn-outline-secondary" onClick={cancelar}>Cancelar corrección</button>
                                    {enviando ? (
                                        <LoadingButton isLoading text="Guardando..." onClick={() => Promise.resolve()} />
                                    ) : (
                                        <button type="button" className="btn btn-success" onClick={confirmar}>
                                            <i className="bi bi-check2-circle me-1"></i> Confirmar corrección
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </>
    );
}

export default CorregirEntradaView;
