import PageHeader from "../../../../layouts/components/PageHeader";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { actualizarSalida, crearSalida, descargarSalidasExcel, eliminarSalida, obtenerSalidas } from "../../services/salida.service";
import { obtenerClientes } from "../../services/cliente.service";
import { obtenerCamaras } from "../../services/camara.service";
import { obtenerProductos } from "../../services/producto.service";
import type { Producto } from "../../interfaces/productos/Producto";
import VentaResguardoForm from "../../components/salidas/VentaResguardoForm";
import { obtenerExistencias } from "../../services/existencia.service";
import { referenciaSalida, type SalidaApi, type CrearSalidaRequest } from "../../interfaces/salidas/Salida";
import type { Cliente } from "../../interfaces/clientes/Cliente";
import type { Camara } from "../../interfaces/camaras/Camara";
import type { ExistenciaApi } from "../../interfaces/existencias/Existencia";
import SalidaForm from "../../components/salidas/SalidaForm";
import SalidasTable from "../../components/salidas/SalidasTable";
import SkeletonTable from "../../../../shared/components/SkeletonTable";
import ConfirmModal from "../../../../shared/components/ConfirmModal";
import BuscadorTabla from "../../../../shared/components/BuscadorTabla";
import Paginacion from "../../../../shared/components/Paginacion";
import PorPaginaSelect from "../../../../shared/components/PorPaginaSelect";
import DensidadToggle from "../../../../shared/components/DensidadToggle";
import BotonDescargaExcel from "../../../../shared/components/BotonDescargaExcel";
import { useDensidadTabla } from "../../../../shared/hooks/useDensidadTabla";
import { obtenerMensajeError } from "../../../../shared/utils/apiError";
import { useToastContext } from "../../../../shared/context/ToastProvider";
import { useAuth } from "../../../../shared/hooks/useAuth";
import AvisoSoloLectura from "../../../../shared/components/AvisoSoloLectura";

function SalidasView() {
    const { puedeEditar } = useAuth();
    const editable = puedeEditar("INV");
    const [salidas, setSalidas] = useState<SalidaApi[]>([]);
    const [clientes, setClientes] = useState<Cliente[]>([]);
    const [camaras, setCamaras] = useState<Camara[]>([]);
    const [existencias, setExistencias] = useState<ExistenciaApi[]>([]);
    const [productos, setProductos] = useState<Producto[]>([]);
    // Tipo de la salida nueva: de cámara (por lote, con folio) o venta en resguardo (por producto).
    const [tipoNueva, setTipoNueva] = useState<"camara" | "resguardo">("camara");
    const [total, setTotal] = useState(0);
    // Los avisos de Cartera enlazan con ?busqueda=<folio>.
    const [searchParams] = useSearchParams();
    const parametroBusqueda = searchParams.get("busqueda") ?? "";
    const [busqueda, setBusqueda] = useState(parametroBusqueda);
    // La búsqueda con la que se cargó el listado (la tabla filtra líneas con ella).
    const [busquedaCargada, setBusquedaCargada] = useState("");
    const [pagina, setPagina] = useState(1);
    // Llegar con otro folio estando ya en Salidas (p. ej. desde la campana).
    const [parametroPrevio, setParametroPrevio] = useState(parametroBusqueda);
    if (parametroBusqueda !== parametroPrevio) {
        setParametroPrevio(parametroBusqueda);
        setBusqueda(parametroBusqueda);
        setPagina(1);
    }
    const [porPagina, setPorPagina] = useState(25);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [salidaEditando, setSalidaEditando] = useState<SalidaApi | null>(null);
    const [salidaEliminar, setSalidaEliminar] = useState<SalidaApi | null>(null);
    const [eliminando, setEliminando] = useState(false);

    const { mostrarToast } = useToastContext();
    const [densidad, setDensidad] = useDensidadTabla("salidas");

    // El listado depende de página y búsqueda; los catálogos y las existencias
    // no, así que se cargan por separado para no repetirlos en cada página.
    useEffect(() => {
        const id = setTimeout(() => { cargarListado(); }, busqueda ? 300 : 0);
        return () => clearTimeout(id);
    }, [pagina, porPagina, busqueda]);

    useEffect(() => {
        cargarApoyo();
    }, [salidaEditando]);

    async function cargarListado() {
        try {
            const datos = await obtenerSalidas({ pagina, porPagina, busqueda });
            setSalidas(datos.results);
            setBusquedaCargada(busqueda);
            setTotal(datos.count);
            setError(null);
        } catch (error) {
            const mensaje = obtenerMensajeError(error);
            setError(mensaje);
            mostrarToast("Error al cargar", mensaje, "danger");
        } finally {
            setLoading(false);
        }
    }

    async function cargarApoyo() {
        try {
            const [datosClientes, datosCamaras, datosExistencias, datosProductos] = await Promise.all([
                obtenerClientes(),
                obtenerCamaras(),
                // Solo los lotes con existencia (más los de la salida en edición):
                // antes esta pantalla bajaba todas las entradas para armar el modal.
                obtenerExistencias(salidaEditando?.id),
                obtenerProductos(),
            ]);
            setClientes(datosClientes);
            setCamaras(datosCamaras);
            setExistencias(datosExistencias);
            setProductos(datosProductos);
        } catch (error) {
            mostrarToast("Error al cargar", obtenerMensajeError(error), "danger");
        }
    }

    async function cargar() {
        await Promise.all([cargarListado(), cargarApoyo()]);
    }

    function buscar(texto: string) {
        setBusqueda(texto);
        setPagina(1);
    }

    async function guardarSalida(salida: CrearSalidaRequest) {
        try {
            if (salidaEditando) {
                await actualizarSalida(salidaEditando.id, salida);
                mostrarToast("Salida actualizada", "Los cambios fueron guardados correctamente.", "success");
                setSalidaEditando(null);
            } else {
                await crearSalida(salida);
                mostrarToast("Salida creada", "La salida fue registrada correctamente.", "success");
            }
            await cargar();
        } catch (error) {
            mostrarToast("Error del servidor", obtenerMensajeError(error), "danger");
            throw error;
        }
    }

    async function confirmarEliminar() {
        if (!salidaEliminar) return;
        try {
            setEliminando(true);
            await eliminarSalida(salidaEliminar.id);
            mostrarToast("Salida eliminada", "La salida fue eliminada correctamente.", "success");
            setSalidaEliminar(null);
            await cargar();
        } catch (error) {
            mostrarToast("Error del servidor", obtenerMensajeError(error), "danger");
        } finally {
            setEliminando(false);
        }
    }

    return (
        <>
            <PageHeader
                title="Salidas"
                subtitle="Despacho de mercancía"
                breadcrumbs={[
                    { label: "Inicio", to: "/" },
                    { label: "Inventario", to: "/inventario" },
                    { label: "Salidas" }
                ]}
            />

            <div className="container-fluid">

                {!editable && <AvisoSoloLectura area="Inventario" />}
                {loading ? (
                    <SkeletonTable columnas={4} filas={3} />
                ) : error ? (
                    <div className="alert alert-danger" role="alert">{error}</div>
                ) : (
                    <>
                        {editable && !salidaEditando && (
                            <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
                                <span className="small fw-semibold text-uppercase text-body-secondary" id="tipo-salida">Tipo de salida</span>
                                <div className="btn-group btn-group-sm" role="group" aria-labelledby="tipo-salida">
                                    <button type="button" aria-pressed={tipoNueva === "camara"}
                                        className={`btn ${tipoNueva === "camara" ? "btn-primary" : "btn-outline-secondary"}`}
                                        onClick={() => setTipoNueva("camara")}>
                                        <i className="bi bi-box-arrow-up me-1" aria-hidden="true"></i>Salida de cámara
                                    </button>
                                    <button type="button" aria-pressed={tipoNueva === "resguardo"}
                                        className={`btn ${tipoNueva === "resguardo" ? "btn-primary" : "btn-outline-secondary"}`}
                                        onClick={() => setTipoNueva("resguardo")}>
                                        <i className="bi bi-safe me-1" aria-hidden="true"></i>Venta en resguardo
                                    </button>
                                </div>
                            </div>
                        )}
                        {editable && ((salidaEditando ? salidaEditando.es_resguardo : tipoNueva === "resguardo") ? (
                            <VentaResguardoForm
                                key={salidaEditando?.id ?? "nueva-resguardo"}
                                clientes={clientes}
                                productos={productos}
                                existencias={existencias}
                                salida={salidaEditando}
                                onGuardar={guardarSalida}
                                onCancelar={() => setSalidaEditando(null)}
                            />
                        ) : (
                            <SalidaForm
                                key={salidaEditando?.id ?? "nueva"}
                                clientes={clientes}
                                existencias={existencias}
                                salida={salidaEditando}
                                onGuardar={guardarSalida}
                                onCancelar={() => setSalidaEditando(null)}
                            />
                        ))}

                        <div className="card card-outline card-primary">
                            <div className="card-header d-flex flex-wrap gap-2 align-items-center">
                                <h3 className="card-title mb-0 me-auto">Salidas registradas</h3>
                                <BuscadorTabla
                                    valor={busqueda}
                                    onChange={buscar}
                                    placeholder="Buscar por folio, cliente, nota, producto o recibo..."
                                />
                                <PorPaginaSelect valor={porPagina} onChange={(v) => { setPorPagina(v); setPagina(1); }} />
                                <DensidadToggle valor={densidad} onChange={setDensidad} />
                                <BotonDescargaExcel
                                    onDescargar={() => descargarSalidasExcel(busqueda)}
                                    titulo={busqueda.trim() ? "Descargar en Excel las salidas que coinciden con la búsqueda" : "Descargar todas las salidas en Excel"}
                                    disabled={total === 0}
                                />
                            </div>

                            {total > 0 && (
                                <div className="card-footer border-top-0 border-bottom d-flex justify-content-between align-items-center flex-wrap gap-2">
                                    <small className="text-muted">
                                        Mostrando {(pagina - 1) * porPagina + 1}-{Math.min(pagina * porPagina, total)} de {total}
                                    </small>
                                    <Paginacion
                                        pagina={pagina}
                                        totalPaginas={Math.max(1, Math.ceil(total / porPagina))}
                                        onCambiar={setPagina}
                                    />
                                </div>
                            )}

                            <div className="card-body p-0">
                                <SalidasTable
                                    salidas={salidas}
                                    camaras={camaras}
                                    busqueda={busquedaCargada}
                                    densidad={densidad}
                                    variasPaginas={total > porPagina}
                                    onEditar={editable ? setSalidaEditando : undefined}
                                    onEliminar={editable ? setSalidaEliminar : undefined}
                                />
                            </div>

                            {total > 0 && (
                                <div className="card-footer d-flex justify-content-between align-items-center flex-wrap gap-2">
                                    <small className="text-muted">
                                        Mostrando {(pagina - 1) * porPagina + 1}-{Math.min(pagina * porPagina, total)} de {total}
                                    </small>
                                    <Paginacion
                                        pagina={pagina}
                                        totalPaginas={Math.max(1, Math.ceil(total / porPagina))}
                                        onCambiar={setPagina}
                                    />
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>

            <ConfirmModal
                show={salidaEliminar !== null}
                isLoading={eliminando}
                onCancel={() => setSalidaEliminar(null)}
                onConfirm={confirmarEliminar}
            >
                <div className="text-center">
                    <i className="bi bi-exclamation-triangle-fill text-warning fs-1"></i>
                    <h3 className="text-slate-900 text-base font-semibold dark:text-slate-50">
                        ¿Eliminar la salida {salidaEliminar ? referenciaSalida(salidaEliminar) : ""}?
                    </h3>
                    <p className="text-slate-600 text-sm mt-2 leading-relaxed dark:text-slate-400">
                        Se eliminan también todas sus líneas, y las cajas que descontaban vuelven a estar disponibles en sus lotes de origen.
                    </p>
                </div>
            </ConfirmModal>
        </>
    );
}

export default SalidasView;
