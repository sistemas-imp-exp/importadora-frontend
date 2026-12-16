import api from "../../../shared/api/client";
import { descargarBlob } from "../../../shared/utils/descargarArchivo";
import type { EntradaApi, CrearEntradaRequest } from "../interfaces/entradas/Entrada";
import type { CorreccionRequest, EstadoCorreccionApi, ResumenCorreccion } from "../interfaces/entradas/Correccion";
import type { RespuestaPaginada, ParamsPaginados } from "../../../shared/interfaces/Paginado";
import { construirParams } from "../../../shared/interfaces/Paginado";

const URL = "inventario/entradas/";

/** Listado paginado en el servidor: la tabla completa pesaba 2 MB por carga. */
export async function obtenerEntradas(params: ParamsPaginados = {}): Promise<RespuestaPaginada<EntradaApi>> {
    const { data } = await api.get<RespuestaPaginada<EntradaApi>>(URL, { params: construirParams(params) });
    return data;
}

export interface EntradaResumen {
    id: number;
    fecha: string;
    proveedor: string;
    factura: string;
    editado: boolean;
}

/** Lista ligera (sin lotes) para selectores que necesitan todas las entradas. */
export async function obtenerResumenEntradas(): Promise<EntradaResumen[]> {
    const { data } = await api.get<EntradaResumen[]>(`${URL}resumen/`);
    return data;
}

export async function obtenerEntrada(id: number): Promise<EntradaApi> {
    const { data } = await api.get<EntradaApi>(`${URL}${id}/`);
    return data;
}

export async function crearEntrada(entrada: CrearEntradaRequest): Promise<EntradaApi> {
    const { data } = await api.post<EntradaApi>(URL, entrada);
    return data;
}

export async function actualizarEntrada(id: number, entrada: CrearEntradaRequest): Promise<EntradaApi> {
    const { data } = await api.put<EntradaApi>(`${URL}${id}/`, entrada);
    return data;
}

/** Recibo de ingreso (IMP) por línea, {detalle_id: codigo}; vale aunque la entrada tenga salidas. */
export async function editarRecibosEntrada(id: number, recibos: Record<number, string>): Promise<EntradaApi> {
    const { data } = await api.patch<EntradaApi>(`${URL}${id}/recibos/`, { recibos });
    return data;
}

export interface DatosLoteLinea {
    id: number;
    lote_proveedor: string;
    fecha_caducidad: string | null;
}

/** Lote del proveedor y caducidad por línea; vale aunque la entrada tenga salidas. */
export async function editarDatosLoteEntrada(id: number, lineas: DatosLoteLinea[]): Promise<EntradaApi> {
    const { data } = await api.patch<EntradaApi>(`${URL}${id}/datos-lote/`, { lineas });
    return data;
}

/** La entrada con sus salidas, retiros y traslados, para corregirla aunque ya tenga salidas. */
export async function obtenerCorreccionEntrada(id: number): Promise<EstadoCorreccionApi> {
    const { data } = await api.get<EstadoCorreccionApi>(`${URL}${id}/correccion/`);
    return data;
}

/** `confirmar: false` es la vista previa: el backend hace todo, devuelve el resumen y no guarda. */
export async function enviarCorreccionEntrada(id: number, cuerpo: CorreccionRequest): Promise<ResumenCorreccion> {
    const { data } = await api.post<ResumenCorreccion>(`${URL}${id}/correccion/`, cuerpo);
    return data;
}

export async function eliminarEntrada(id: number): Promise<void> {
    await api.delete(`${URL}${id}/`);
}

/** La tabla completa en Excel (sin paginar), con la misma búsqueda que la pantalla. */
export async function descargarEntradasExcel(busqueda: string): Promise<void> {
    const params = new URLSearchParams();
    if (busqueda.trim()) params.set("busqueda", busqueda.trim());
    await descargarBlob(`${URL}excel/`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "entradas.xlsx", params);
}
