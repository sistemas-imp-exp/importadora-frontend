import { useState } from "react";
import Modal from "../../../../shared/components/Modal";
import { useToastContext } from "../../../../shared/context/ToastProvider";
import { obtenerMensajeError } from "../../../../shared/utils/apiError";
import type { EntradaApi } from "../../interfaces/entradas/Entrada";
import { editarDatosLoteEntrada, editarRecibosEntrada } from "../../services/entrada.service";

interface EditarRecibosModalProps {
    entrada: EntradaApi;
    nombreCamara: (id: number | null) => string;
    onCerrar: () => void;
    onGuardado: () => void;
}

interface DatosLinea {
    recibo: string;
    lote: string;
    caducidad: string;
}

/**
 * Recibo de ingreso (IMP), lote del proveedor y caducidad por línea. Se permite
 * aunque la entrada ya tenga salidas: son datos que suelen llegar después y no
 * alteran cajas, kilos ni costo. Solo las líneas que van a cámara llevan recibo.
 * Estado inicial desde props: la vista le pone `key` con el id de la entrada.
 */
function EditarRecibosModal({ entrada, nombreCamara, onCerrar, onGuardado }: EditarRecibosModalProps) {
    const { mostrarToast } = useToastContext();
    const lineas = entrada.detalles;
    const [datos, setDatos] = useState<Record<number, DatosLinea>>(() =>
        Object.fromEntries(lineas.map((d) => [d.id, {
            recibo: d.lote_general_codigo ?? "",
            lote: d.lote_proveedor ?? "",
            caducidad: d.fecha_caducidad ?? "",
        }])),
    );
    const [guardando, setGuardando] = useState(false);

    const cambiosRecibo = lineas.filter(
        (d) => d.camara !== null && datos[d.id].recibo.trim().toUpperCase() !== (d.lote_general_codigo ?? ""));
    const cambiosLote = lineas.filter(
        (d) => datos[d.id].lote.trim().toUpperCase() !== (d.lote_proveedor ?? "")
            || datos[d.id].caducidad !== (d.fecha_caducidad ?? ""));
    const hayCambios = cambiosRecibo.length + cambiosLote.length > 0;

    function actualizar(id: number, cambios: Partial<DatosLinea>) {
        setDatos((actual) => ({ ...actual, [id]: { ...actual[id], ...cambios } }));
    }

    function reciboATodas() {
        const valor = datos[lineas.find((d) => d.camara !== null)!.id].recibo;
        setDatos((actual) => Object.fromEntries(lineas.map((d) => [
            d.id, d.camara !== null ? { ...actual[d.id], recibo: valor } : actual[d.id],
        ])));
    }

    async function guardar(e: React.FormEvent) {
        e.preventDefault();
        setGuardando(true);
        try {
            if (cambiosLote.length > 0) {
                await editarDatosLoteEntrada(entrada.id, cambiosLote.map((d) => ({
                    id: d.id,
                    lote_proveedor: datos[d.id].lote.trim(),
                    fecha_caducidad: datos[d.id].caducidad || null,
                })));
            }
            if (cambiosRecibo.length > 0) {
                await editarRecibosEntrada(entrada.id, Object.fromEntries(cambiosRecibo.map((d) => [d.id, datos[d.id].recibo])));
            }
            mostrarToast("Cambios guardados", "Quedaron registrados en Auditoría de entradas.", "success");
            onGuardado();
        } catch (err) {
            mostrarToast("Error al guardar", obtenerMensajeError(err), "danger");
        } finally {
            setGuardando(false);
        }
    }

    const lineasEnCamara = lineas.filter((d) => d.camara !== null).length;

    return (
        <Modal title={`Recibo, lote y caducidad · entrada ${entrada.id}`} show onClose={onCerrar} size="modal-xl" closeDisabled={guardando}>
            <form onSubmit={guardar}>
                <p className="small text-body-secondary">
                    Se pueden capturar o corregir después, aunque la entrada ya tenga salidas. Cada línea puede tener
                    su propio recibo (IMP); las que lo compartan deben estar en la misma cámara. El lote y la caducidad
                    pasan también a lo que ya se trasladó a otra cámara.
                </p>
                <div className="table-responsive">
                    <table className="table table-sm align-middle mb-2">
                        <thead>
                            <tr>
                                <th>Producto</th>
                                <th>Cámara</th>
                                <th className="num">Cajas</th>
                                <th style={{ width: "12rem" }}>Recibo ingreso</th>
                                <th style={{ width: "13rem" }}>Lote proveedor</th>
                                <th style={{ width: "10rem" }}>Caducidad</th>
                            </tr>
                        </thead>
                        <tbody>
                            {lineas.map((d) => {
                                const nombre = `${d.producto.talla} ${d.producto.tipo}`;
                                return (
                                    <tr key={d.id}>
                                        <td className="text-nowrap fw-semibold">{nombre}</td>
                                        <td className="text-nowrap">{nombreCamara(d.camara)}</td>
                                        <td className="num">{d.cajas.toLocaleString("es-MX")}</td>
                                        <td>
                                            {d.camara !== null ? (
                                                <input
                                                    className="form-control form-control-sm text-uppercase"
                                                    aria-label={`Recibo de ingreso de ${nombre}`}
                                                    placeholder="IMP-…"
                                                    maxLength={30}
                                                    value={datos[d.id].recibo}
                                                    onChange={(e) => actualizar(d.id, { recibo: e.target.value })}
                                                />
                                            ) : (
                                                <span className="small text-body-secondary" title="Venta directa: no lleva recibo">—</span>
                                            )}
                                        </td>
                                        <td>
                                            <input
                                                className="form-control form-control-sm text-uppercase"
                                                aria-label={`Lote del proveedor de ${nombre}`}
                                                placeholder="Sin lote"
                                                maxLength={50}
                                                value={datos[d.id].lote}
                                                onChange={(e) => actualizar(d.id, { lote: e.target.value })}
                                            />
                                        </td>
                                        <td>
                                            <input
                                                type="date"
                                                className="form-control form-control-sm"
                                                aria-label={`Caducidad de ${nombre}`}
                                                value={datos[d.id].caducidad}
                                                onChange={(e) => actualizar(d.id, { caducidad: e.target.value })}
                                            />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {lineasEnCamara > 1 && (
                    <button type="button" className="btn btn-link btn-sm px-0" onClick={reciboATodas}>
                        Usar el recibo de la primera línea en todas
                    </button>
                )}
                <div className="d-flex justify-content-end gap-2 mt-3">
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onCerrar} disabled={guardando}>
                        Cancelar
                    </button>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={guardando || !hayCambios}>
                        {guardando && <span className="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>}
                        Guardar
                    </button>
                </div>
            </form>
        </Modal>
    );
}

export default EditarRecibosModal;
