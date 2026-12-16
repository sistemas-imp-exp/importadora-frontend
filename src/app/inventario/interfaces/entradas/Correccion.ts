import type { CrearEntradaLineaRequest, EntradaApi } from "./Entrada";

/**
 * Corrección completa de una entrada con salidas (backend:
 * inventario/correccion_entradas.py). Se corrige la entrada, luego las salidas
 * que ya no concuerdan, y al final se confirma; nada se guarda antes.
 */

export type TipoDependiente = "venta" | "retiro" | "traslado";

/** Una línea de salida, retiro de resguardo o traslado que sale de una línea de la entrada. */
export interface DependienteApi {
    id: number;
    salida_id: number;
    tipo: TipoDependiente;
    referencia: string;
    cliente: string | null;
    fecha: string;
    notas: string;
    lote_id: number;
    producto: { id: number; nombre: string };
    cajas: number;
    total_kilos: string;
    kilos_resguardo: string;
    precio_x_kilo: string | null;
    total_venta: string | null;
    lineas_en_salida: number;
    con_pagos: boolean;
    revisada_cartera: boolean;
    tiene_retiros: boolean;
    /** En un retiro: el producto de la venta en resguardo que entrega. */
    retiro_de: { producto_id: number; producto: string; venta: string } | null;
    traslado: {
        movimiento_id: number;
        camara_destino_id: number;
        camara_destino: string;
        destino_id: number;
        /** Lo que ya salió de lo que llegó: el traslado no puede bajar de aquí. */
        destino_kilos_salidos: string;
    } | null;
}

export interface EstadoCorreccionApi {
    entrada: EntradaApi;
    dependientes: DependienteApi[];
    /** Huella del estado: si cambia antes de confirmar, el backend rechaza (409). */
    version: string;
    puede_corregir: boolean;
}

/** A qué lote pasa una salida: una línea de la entrada corregida (por índice) o un lote de otra entrada. */
export type ReferenciaLote = { linea: number } | { id: number };

export type CambioSalida =
    | { id: number; accion: "editar"; lote: ReferenciaLote; cajas: number; total_kilos: number }
    | { id: number; accion: "eliminar" };

export interface CorreccionRequest {
    version: string;
    motivo: string;
    confirmar: boolean;
    fecha: string;
    empresa_id: number;
    es_internacional: boolean;
    detalles: CrearEntradaLineaRequest[];
    salidas: CambioSalida[];
}

export interface ResumenCorreccion {
    entrada: { linea: string; campo: string; etiqueta: string; antes: string; despues: string }[];
    salidas: {
        id: number;
        referencia: string;
        tipo: TipoDependiente;
        cliente: string;
        fecha: string;
        accion: "corregida" | "eliminada" | "producto_en_cadena";
        antes: string;
        despues: string;
    }[];
    cadena: { lote: string; camara: string; campos: string[] }[];
    existencias: {
        lote_id: number;
        lote: string;
        de_esta_entrada: boolean;
        antes: string | null;
        despues: string;
        total_kilos: string;
    }[];
    avisos: string[];
    cambio_costo: boolean;
    cambio_empresa: boolean;
    correccion_id?: number;
}
