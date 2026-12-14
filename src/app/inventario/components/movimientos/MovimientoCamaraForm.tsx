import { useMemo, useState } from "react";
import CampoNumero from "../../../../shared/components/CampoNumero";
import LoadingButton from "../../../../shared/components/LoadingButton";
import SelectorLotesModal from "../salidas/SelectorLotesModal";
import { construirLotesDisponibles, type LoteDisponible } from "../../utils/lotesDisponibles";
import { calcularTotales, construirFilas } from "../../utils/existencias";
import ExistenciasTable from "../existencias/ExistenciasTable";
import type { CrearMovimientoCamaraRequest } from "../../interfaces/movimientos/MovimientoCamara";
import type { ExistenciaApi } from "../../interfaces/existencias/Existencia";
import type { Camara } from "../../interfaces/camaras/Camara";

interface MovimientoCamaraFormProps {
    camaras: Camara[];
    existencias: ExistenciaApi[];
    onGuardar: (movimiento: CrearMovimientoCamaraRequest) => Promise<void>;
}

function formVacio() {
    return {
        entrada_detalle_origen: "" as number | "", camara_destino: "" as number | "", fecha: "", cajas: "", total_kilos: "",
        recibo_destino: "", folio_salida: "",
    };
}

function MovimientoCamaraForm({ camaras, existencias, onGuardar }: MovimientoCamaraFormProps) {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [form, setForm] = useState(formVacio());
    const [mostrarSelector, setMostrarSelector] = useState(false);

    // Mismos lotes y buscador que Salidas (factura, recibo, lote, talla, tipo,
    // proveedor, cámara). La foto de existencias ya excluye los lotes agotados;
    // aquí solo se descartan los de venta directa, que al no estar en una cámara
    // no se pueden trasladar.
    const lotesDisponibles: LoteDisponible[] = useMemo(
        () => construirLotesDisponibles(existencias).filter((lote) => lote.camaraOrigen !== null),
        [existencias]
    );

    const loteSeleccionado = lotesDisponibles.find((l) => l.entradaDetalleId === form.entrada_detalle_origen) ?? null;
    // Toda la información del lote elegido, con la misma tabla de Existencias.
    const filasLote = useMemo(
        () => construirFilas(existencias.filter((e) => e.detalle_id === form.entrada_detalle_origen)),
        [existencias, form.entrada_detalle_origen]
    );

    function actualizar(cambios: Partial<ReturnType<typeof formVacio>>) {
        setForm((actual) => {
            const nuevo = { ...actual, ...cambios };
            if ("entrada_detalle_origen" in cambios || "cajas" in cambios) {
                const lote = lotesDisponibles.find((l) => l.entradaDetalleId === nuevo.entrada_detalle_origen);
                const cajas = Number(nuevo.cajas);
                const peso = lote?.pesoPorCaja ? Number(lote.pesoPorCaja) : NaN;
                if (cajas > 0 && peso > 0) {
                    nuevo.total_kilos = (cajas * peso).toFixed(3);
                }
                // Si cambia el lote de origen, la cámara destino elegida podría ya no ser válida.
                if ("entrada_detalle_origen" in cambios && nuevo.camara_destino === lote?.camaraOrigen) {
                    nuevo.camara_destino = "";
                }
            }
            return nuevo;
        });
    }

    function validar(): string | null {
        if (!form.entrada_detalle_origen) return "Seleccione el lote de origen.";
        if (!form.camara_destino) return "Seleccione la cámara destino.";
        if (!form.fecha) return "La fecha es obligatoria.";
        if (!form.cajas || Number(form.cajas) <= 0) return "Ingrese las cajas a mover.";
        if (!form.total_kilos || Number(form.total_kilos) <= 0) return "Ingrese el total de kilos.";
        return null;
    }

    async function guardar(e: React.FormEvent) {
        e.preventDefault();
        setError(null);

        const mensaje = validar();
        if (mensaje) {
            setError(mensaje);
            return;
        }

        const payload: CrearMovimientoCamaraRequest = {
            entrada_detalle_origen: Number(form.entrada_detalle_origen),
            camara_destino: Number(form.camara_destino),
            fecha: form.fecha,
            cajas: Number(form.cajas),
            total_kilos: Number(form.total_kilos),
            ...(form.recibo_destino.trim() ? { recibo_destino: form.recibo_destino.trim() } : {}),
            ...(form.folio_salida.trim() ? { folio_salida: form.folio_salida.trim() } : {}),
        };

        setIsLoading(true);
        try {
            await onGuardar(payload);
            setForm(formVacio());
        } catch {
            // El error ya se muestra vía toast en la vista; el formulario conserva los datos para corregir.
        } finally {
            setIsLoading(false);
        }
    }

    return (
        <div className="card card-outline card-primary mb-3">
            <div className="card-header">
                <h3 className="card-title fs-6 fw-bold m-0">Registrar movimiento entre cámaras</h3>
            </div>

            <form onSubmit={guardar}>
                <div className="card-body">
                    <div className="row g-2 align-items-end">
                        <div className="col-12 col-md-2">
                            <label className="form-label small fw-bold">Lote de origen <span className="text-danger">*</span></label>
                            <button
                                type="button"
                                className="btn btn-outline-secondary btn-sm w-100 text-start text-truncate"
                                onClick={() => setMostrarSelector(true)}
                                title={loteSeleccionado ? "Cambiar el lote de origen" : "Buscar por factura, recibo, lote, talla..."}
                            >
                                <i className="bi bi-search me-1" aria-hidden="true"></i>
                                {loteSeleccionado
                                    ? `${loteSeleccionado.productoNombre} — lote ${loteSeleccionado.loteProveedor}`
                                    : "Buscar lote…"}
                            </button>
                        </div>
                        <div className="col-12 col-sm-6 col-md-2">
                            <label className="form-label small fw-bold">Cámara destino <span className="text-danger">*</span></label>
                            <select
                                className="form-select form-select-sm"
                                value={form.camara_destino}
                                onChange={(e) => actualizar({ camara_destino: e.target.value === "" ? "" : Number(e.target.value) })}
                            >
                                <option value="">Selecciona...</option>
                                {camaras
                                    .filter((c) => c.id !== loteSeleccionado?.camaraOrigen)
                                    .map((c) => (
                                        <option key={c.id} value={c.id} disabled={!c.activo}>{c.nombre}</option>
                                    ))}
                            </select>
                        </div>
                        <div className="col-12 col-sm-6 col-md-1">
                            <label className="form-label small fw-bold">Fecha <span className="text-danger">*</span></label>
                            <input
                                type="date"
                                className="form-control form-control-sm"
                                value={form.fecha}
                                onChange={(e) => actualizar({ fecha: e.target.value })}
                            />
                        </div>
                        <div className="col-6 col-sm-3 col-md-1">
                            <label className="form-label small fw-bold">Cajas <span className="text-danger">*</span></label>
                            <CampoNumero
                                decimales={0}
                                className="form-control form-control-sm text-end"
                                value={form.cajas}
                                onChange={(valor) => actualizar({ cajas: valor })}
                            />
                        </div>
                        <div className="col-6 col-sm-3 col-md-2">
                            <label className="form-label small fw-bold">Total kilos <span className="text-danger">*</span></label>
                            <CampoNumero
                                decimales={3}
                                className="form-control form-control-sm text-end"
                                value={form.total_kilos}
                                onChange={(valor) => actualizar({ total_kilos: valor })}
                            />
                        </div>
                        <div className="col-12 col-sm-6 col-md-2">
                            <label className="form-label small fw-bold" htmlFor="movimiento-folio">Folio de salida</label>
                            <input
                                id="movimiento-folio"
                                className="form-control form-control-sm text-uppercase"
                                maxLength={30}
                                placeholder="SI…"
                                title="Número de salida del papel de la cámara de origen. Se puede capturar después."
                                value={form.folio_salida}
                                onChange={(e) => actualizar({ folio_salida: e.target.value })}
                            />
                        </div>
                        <div className="col-12 col-sm-6 col-md-2">
                            <label className="form-label small fw-bold" htmlFor="movimiento-recibo">Recibo en destino</label>
                            <input
                                id="movimiento-recibo"
                                className="form-control form-control-sm text-uppercase"
                                maxLength={30}
                                placeholder={loteSeleccionado?.recibo || "IMP-…"}
                                title="Opcional. Si lo dejas vacío, conserva el recibo de origen; también se puede capturar después."
                                value={form.recibo_destino}
                                onChange={(e) => actualizar({ recibo_destino: e.target.value })}
                            />
                        </div>
                    </div>

                    {filasLote.length > 0 && (
                        <div className="mt-3">
                            <h4 className="small text-uppercase fw-semibold text-body-secondary mb-2">Lote seleccionado</h4>
                            <ExistenciasTable
                                filas={filasLote}
                                totales={calcularTotales(filasLote)}
                                hayFiltros={false}
                                densidad="compacta"
                                mostrarTotales={false}
                                alturaMaxima="none"
                            />
                        </div>
                    )}
                </div>

                {error && (
                    <div className="card-footer bg-white border-top-0 py-2 text-danger small fw-semibold">
                        <i className="bi bi-exclamation-circle-fill me-1"></i> {error}
                    </div>
                )}

                <div className="card-footer d-flex justify-content-end">
                    {isLoading ? (
                        <LoadingButton isLoading={isLoading} text="Guardando..." onClick={() => Promise.resolve()} />
                    ) : (
                        <button type="submit" className="btn btn-primary">
                            <i className="bi bi-save me-1"></i> Registrar movimiento
                        </button>
                    )}
                </div>
            </form>

            <SelectorLotesModal
                show={mostrarSelector}
                lotes={lotesDisponibles}
                yaAgregados={[]}
                titulo="Elegir lote a mover"
                seleccionUnica
                onCerrar={() => setMostrarSelector(false)}
                onAgregar={([lote]) => {
                    actualizar({ entrada_detalle_origen: lote.entradaDetalleId });
                    setMostrarSelector(false);
                }}
            />
        </div>
    );
}

export default MovimientoCamaraForm;
