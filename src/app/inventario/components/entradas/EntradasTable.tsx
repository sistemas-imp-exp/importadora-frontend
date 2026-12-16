import { Fragment } from "react";
import { facturasDe, pedimentosDe, proveedoresDe, type EntradaApi, type EntradaDetalleApi } from "../../interfaces/entradas/Entrada";
import type { Camara } from "../../interfaces/camaras/Camara";
import { formatearFechaNumerica } from "../../../../shared/utils/fechas";
import BadgeCaducidad from "../BadgeCaducidad";
import TablaResponsive from "../../../../shared/components/TablaResponsive";
import type { DensidadTabla } from "../../../../shared/hooks/useDensidadTabla";
import BotonExpandir from "../../../../shared/components/tabla/BotonExpandir";
import BotonAccionFila from "../../../../shared/components/tabla/BotonAccionFila";
import { useFilasExpandibles } from "../../../../shared/components/tabla/useFilasExpandibles";
import { columnasFijas } from "../../../../shared/components/tabla/columnasFijas";
import { formatearKg, formatearPrecioKg } from "../../../../shared/utils/numeros";

interface EntradasTableProps {
    entradas: EntradaApi[];
    camaras: Camara[];
    densidad: DensidadTabla;
    onEditar?: (entrada: EntradaApi) => void;
    onEliminar?: (entrada: EntradaApi) => void;
    /** Recibo de ingreso por línea: disponible aunque la entrada ya tenga salidas. */
    onEditarRecibos?: (entrada: EntradaApi) => void;
    /** Entrada con salidas: abre la corrección completa (solo supervisor de Inventario). */
    onCorregir?: (entrada: EntradaApi) => void;
}

const [FIJA_EXPANDIR, FIJA_FECHA, FIJA_PROVEEDOR] = columnasFijas(["2.5rem", "6.5rem", "13rem"]);

const COLUMNAS = 12;

function fecha(iso: string): string {
    return formatearFechaNumerica(new Date(iso + "T00:00:00"));
}

function kilos(valor: number | string): string {
    return formatearKg(valor);
}

/** La caducidad más próxima de la entrada: es la que decide si hay que atenderla. */
function caducidadMasProxima(entrada: EntradaApi): string | null {
    const fechas = entrada.detalles.map((d) => d.fecha_caducidad).filter((f): f is string => !!f);
    return fechas.length ? fechas.sort()[0] : null;
}

function DetalleEntrada({ detalles, nombreCamara }: { detalles: EntradaDetalleApi[]; nombreCamara: (id: number | null) => string }) {
    return (
        <table className="table table-sm tabla-detalle mb-0 border rounded">
            <thead>
                <tr>
                    <th>Proveedor</th>
                    <th>Factura</th>
                    <th>Producto</th>
                    <th>Lote proveedor</th>
                    <th>Cámara</th>
                    <th>Recibo</th>
                    <th className="num">Cajas</th>
                    <th className="num">Kg/caja</th>
                    <th className="num">Total kg</th>
                    <th className="num" title="Lo que queda de la línea después de salidas y traslados">Disponible</th>
                    <th className="num">Costo/kg</th>
                    <th>Caducidad</th>
                    <th>Observaciones</th>
                </tr>
            </thead>
            <tbody>
                {detalles.map((d) => {
                    const agotada = d.cajas_disponibles < d.cajas;
                    return (
                        <tr key={d.id}>
                            <td className="truncar" title={d.proveedor_origen?.nombre}>{d.proveedor_origen?.nombre ?? "—"}</td>
                            <td className="text-nowrap">
                                {d.factura || "—"}
                                {d.pedimento && <div className="small text-body-secondary">Ped. {d.pedimento}</div>}
                            </td>
                            <td className="text-nowrap fw-semibold">{d.producto.talla} {d.producto.tipo}</td>
                            <td className="text-nowrap">{d.lote_proveedor || "—"}</td>
                            <td className="text-nowrap">{nombreCamara(d.camara)}</td>
                            <td className="text-nowrap">{d.lote_general_codigo ?? "—"}</td>
                            <td className="num">{d.cajas.toLocaleString("es-MX")}</td>
                            <td className="num">{kilos(d.peso_por_caja)}</td>
                            <td className="num">{kilos(d.total_kilos)}</td>
                            <td className={`num ${agotada ? "text-body-secondary" : ""}`}>
                                {d.cajas_disponibles.toLocaleString("es-MX")} cj · {kilos(d.kilos_disponibles)} kg
                            </td>
                            <td className="num">{d.costo_por_kilo ? formatearPrecioKg(d.costo_por_kilo) : "—"}</td>
                            <td><BadgeCaducidad fechaCaducidad={d.fecha_caducidad} /></td>
                            <td className="truncar" title={d.observaciones || undefined}>
                                {d.observaciones || <span className="text-body-secondary">—</span>}
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}

function EntradasTable({ entradas, camaras, densidad, onEditar, onEliminar, onEditarRecibos, onCorregir }: EntradasTableProps) {
    function nombreCamara(id: number | null): string {
        if (!id) return "Venta directa";
        return camaras.find((c) => c.id === id)?.nombre ?? "—";
    }

    // Los movimientos entre cámaras también crean una Entrada (la mitad "llegada"),
    // que no es una compra — no pertenece a esta lista.
    const reales = entradas.filter((e) => !e.es_traslado);

    // Una línea con menos cajas disponibles que capturadas ya fue vendida o
    // movida a otra cámara. El backend rechaza editar/eliminar esas entradas
    // (ver inventario/auditoria.py); esto solo evita el viaje al servidor.
    // Se calcula aquí y no en el API para no meter una consulta por entrada.
    function tieneSalidas(entrada: EntradaApi): boolean {
        return entrada.detalles.some((d) => d.cajas_disponibles < d.cajas);
    }

    const { estaExpandida, alternar, alternarTodas, todasExpandidas } = useFilasExpandibles(reales.map((e) => e.id));

    return (
        <TablaResponsive alturaMaxima="70vh">
            <table className={`table tabla-datos ${densidad === "compacta" ? "densidad-compacta" : ""}`}>
                <thead>
                    <tr>
                        <th className="fija-izq text-center" style={FIJA_EXPANDIR}>
                            <BotonExpandir
                                expandido={todasExpandidas}
                                onClick={alternarTodas}
                                etiqueta="las líneas de todas las entradas"
                                disabled={reales.length === 0}
                            />
                        </th>
                        <th className="fija-izq" style={FIJA_FECHA}>Fecha</th>
                        <th className="fija-izq fija-izq-borde" style={FIJA_PROVEEDOR}>Proveedor</th>
                        <th>Empresa</th>
                        <th>Factura</th>
                        <th>Recibo ingreso</th>
                        <th className="num">Líneas</th>
                        <th className="num">Cajas</th>
                        <th className="num">Total kg</th>
                        <th>Caducidad próxima</th>
                        <th>Estado</th>
                        {onEditar && <th className="fija-der text-end">Acciones</th>}
                    </tr>
                </thead>
                <tbody>
                    {reales.length === 0 ? (
                        <tr>
                            <td colSpan={onEditar ? COLUMNAS : COLUMNAS - 1} className="text-center text-body-secondary py-5">
                                <i className="bi bi-inbox fs-3 d-block mb-2" aria-hidden="true"></i>
                                No hay entradas registradas.
                            </td>
                        </tr>
                    ) : (
                        reales.map((entrada) => {
                            const abierta = estaExpandida(entrada.id);
                            const conSalidas = tieneSalidas(entrada);
                            const totalCajas = entrada.detalles.reduce((acc, d) => acc + d.cajas, 0);
                            const totalKilos = entrada.detalles.reduce((acc, d) => acc + Number(d.total_kilos), 0);
                            const idDetalle = `detalle-entrada-${entrada.id}`;
                            // Una entrada puede traer varios proveedores, cada uno con su factura.
                            const proveedores = proveedoresDe(entrada);
                            const facturas = facturasDe(entrada);
                            const pedimentos = pedimentosDe(entrada);
                            return (
                                <Fragment key={entrada.id}>
                                    <tr className={`fila-principal ${abierta ? "expandida" : ""}`}>
                                        <td className="fija-izq text-center" style={FIJA_EXPANDIR}>
                                            <BotonExpandir
                                                expandido={abierta}
                                                onClick={() => alternar(entrada.id)}
                                                etiqueta={`líneas de la entrada ${entrada.id}`}
                                                controla={idDetalle}
                                            />
                                        </td>
                                        <td className="fija-izq text-nowrap" style={FIJA_FECHA}>{fecha(entrada.fecha)}</td>
                                        <td
                                            className="fija-izq fija-izq-borde truncar fw-semibold"
                                            style={FIJA_PROVEEDOR}
                                            title={proveedores.join(", ")}
                                        >
                                            {proveedores.length > 1 ? (
                                                <>Varios <span className="badge text-bg-light border fw-normal">{proveedores.length}</span></>
                                            ) : (proveedores[0] ?? "—")}
                                        </td>
                                        <td className="text-nowrap">{entrada.empresa?.nombre ?? "—"}</td>
                                        <td className="text-nowrap" title={facturas.length > 1 ? facturas.join(", ") : undefined}>
                                            {facturas.length > 1 ? `${facturas[0]} +${facturas.length - 1}` : (facturas[0] ?? "—")}
                                            {pedimentos.length > 0 && (
                                                <div className="small text-body-secondary">
                                                    Ped. {pedimentos[0]}{pedimentos.length > 1 ? ` +${pedimentos.length - 1}` : ""}
                                                </div>
                                            )}
                                        </td>
                                        <td className="text-nowrap">{entrada.recibo_ingreso || <span className="text-body-secondary">—</span>}</td>
                                        <td className="num">{entrada.detalles.length}</td>
                                        <td className="num">{totalCajas.toLocaleString("es-MX")}</td>
                                        <td className="num fw-semibold">{kilos(totalKilos)}</td>
                                        <td><BadgeCaducidad fechaCaducidad={caducidadMasProxima(entrada)} /></td>
                                        <td>
                                            <div className="d-flex flex-wrap gap-1">
                                                {entrada.es_internacional ? (
                                                    <span className="badge bg-info-subtle text-info-emphasis border border-info-subtle">Importación</span>
                                                ) : (
                                                    <span className="badge text-bg-light border">Nacional</span>
                                                )}
                                                {entrada.editado && (
                                                    <span
                                                        className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle"
                                                        title="Modificada después de registrarse. El detalle está en Auditoría de entradas."
                                                    >
                                                        <i className="bi bi-pencil-square me-1" aria-hidden="true"></i>Editada
                                                    </span>
                                                )}
                                                {conSalidas && (
                                                    <span
                                                        className="badge bg-secondary-subtle text-secondary-emphasis border border-secondary-subtle"
                                                        title="Ya tiene salidas o traslados: se corrige con la corrección completa (supervisor de Inventario)."
                                                    >
                                                        <i className="bi bi-lock-fill me-1" aria-hidden="true"></i>Con salidas
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        {onEditar && onEliminar && (
                                            <td className="fija-der text-end text-nowrap">
                                                {onEditarRecibos && (
                                                    <>
                                                        <BotonAccionFila
                                                            icono="bi-receipt"
                                                            etiqueta={`Recibo, lote y caducidad de la entrada ${entrada.id}`}
                                                            onClick={() => onEditarRecibos(entrada)}
                                                        />{" "}
                                                    </>
                                                )}
                                                {conSalidas ? (
                                                    <BotonAccionFila
                                                        icono="bi-pencil-square"
                                                        etiqueta={`Corregir entrada ${entrada.id} y sus salidas`}
                                                        onClick={() => onCorregir?.(entrada)}
                                                        motivoBloqueo={onCorregir ? null : "Ya tiene salidas: solo un supervisor de Inventario puede corregirla"}
                                                    />
                                                ) : (
                                                    <BotonAccionFila
                                                        icono="bi-pencil"
                                                        etiqueta={`Editar entrada ${entrada.id}`}
                                                        onClick={() => onEditar?.(entrada)}
                                                    />
                                                )}{" "}
                                                <BotonAccionFila
                                                    icono="bi-trash"
                                                    etiqueta={`Eliminar entrada ${entrada.id}`}
                                                    variante="danger"
                                                    onClick={() => onEliminar?.(entrada)}
                                                    motivoBloqueo={conSalidas ? "No se puede eliminar: ya tiene salidas registradas" : null}
                                                />
                                            </td>
                                        )}
                                    </tr>
                                    {abierta && (
                                        <tr className="fila-detalle" id={idDetalle}>
                                            <td colSpan={onEditar ? COLUMNAS : COLUMNAS - 1}>
                                                <DetalleEntrada detalles={entrada.detalles} nombreCamara={nombreCamara} />
                                            </td>
                                        </tr>
                                    )}
                                </Fragment>
                            );
                        })
                    )}
                </tbody>
            </table>
        </TablaResponsive>
    );
}

export default EntradasTable;
