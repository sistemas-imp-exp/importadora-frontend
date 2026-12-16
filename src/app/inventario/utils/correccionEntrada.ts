/**
 * Paso 2 de "Corregir entrada": qué salidas ya no concuerdan con la entrada
 * corregida. Funciones puras sobre el borrador; el backend vuelve a validar
 * todo al previsualizar y al confirmar (inventario/correccion_entradas.py).
 */
import type { CrearEntradaLineaRequest, CrearEntradaRequest } from "../interfaces/entradas/Entrada";
import type { CambioSalida, DependienteApi, ReferenciaLote } from "../interfaces/entradas/Correccion";
import type { LoteDisponible } from "./lotesDisponibles";

export type Decision =
    | { accion: "conservar"; confirmado?: boolean }
    | { accion: "editar"; lote: ReferenciaLote; cajas: string; total_kilos: string; confirmado?: boolean }
    | { accion: "eliminar" };

/** Gravedad de lo que se encontró: un error impide seguir; "revisar" pide confirmarlo; un aviso solo informa. */
export type Gravedad = "error" | "revisar" | "aviso";

export interface Hallazgo {
    gravedad: Gravedad;
    texto: string;
}

export interface Destino {
    ref: ReferenciaLote;
    productoId: number;
    camara: number | null;
    pesoPorCaja: number;
    etiqueta: string;
}

export interface Evaluacion {
    destino: Destino | null;
    cajas: number;
    kilos: number;
    eliminar: boolean;
    /** El producto de la salida cambia (sigue a su lote). */
    cambiaProducto: boolean;
    /** Algo de la salida cambia respecto a como está guardada. */
    cambia: boolean;
    hallazgos: Hallazgo[];
    estado: "ok" | "cambia" | "revisar" | "error";
}

export interface ContextoEvaluacion {
    borrador: CrearEntradaRequest;
    externos: Record<number, LoteDisponible>;
    nombreProducto: (id: number) => string;
    nombreCamara: (id: number | null) => string;
}

const TOLERANCIA = 0.0005;

export function claveRef(ref: ReferenciaLote): string {
    return "linea" in ref ? `l:${ref.linea}` : `e:${ref.id}`;
}

export function etiquetaLinea(linea: CrearEntradaLineaRequest, indice: number, ctx: Pick<ContextoEvaluacion, "nombreProducto" | "nombreCamara">): string {
    const partes = [`Línea ${indice + 1}: ${ctx.nombreProducto(linea.producto_id)}`];
    if (linea.lote_proveedor) partes.push(`lote ${linea.lote_proveedor}`);
    partes.push(ctx.nombreCamara(linea.camara));
    return partes.join(" · ");
}

export function etiquetaExterno(lote: LoteDisponible): string {
    const partes = [`Otra entrada: ${lote.productoNombre}`];
    if (lote.loteProveedor) partes.push(`lote ${lote.loteProveedor}`);
    if (lote.recibo) partes.push(lote.recibo);
    partes.push(lote.camaraNombre);
    return partes.join(" · ");
}

/** Índice en el borrador de la línea de la que hoy sale (-1 si se quitó). */
export function indiceOriginal(dep: DependienteApi, borrador: CrearEntradaRequest): number {
    return borrador.detalles.findIndex((l) => l.id === dep.lote_id);
}

function destinoDe(ref: ReferenciaLote | null, ctx: ContextoEvaluacion): Destino | null {
    if (!ref) return null;
    if ("linea" in ref) {
        const linea = ctx.borrador.detalles[ref.linea];
        if (!linea) return null;
        return {
            ref, productoId: linea.producto_id, camara: linea.camara, pesoPorCaja: Number(linea.peso_por_caja),
            etiqueta: etiquetaLinea(linea, ref.linea, ctx),
        };
    }
    const externo = ctx.externos[ref.id];
    if (!externo) return null;
    return {
        ref, productoId: externo.productoId, camara: externo.camaraOrigen, pesoPorCaja: Number(externo.pesoPorCaja),
        etiqueta: etiquetaExterno(externo),
    };
}

function kg(valor: number): string {
    return valor.toLocaleString("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}

/** Evalúa todas las salidas contra el borrador, incluidos los topes por lote. */
export function evaluarSalidas(
    dependientes: DependienteApi[],
    decisiones: Record<number, Decision>,
    ctx: ContextoEvaluacion,
): Record<number, Evaluacion> {
    const resultado: Record<number, Evaluacion> = {};
    const consumoPorDestino: Record<string, number> = {};

    for (const dep of dependientes) {
        const decision = decisiones[dep.id] ?? { accion: "conservar" };
        const hallazgos: Hallazgo[] = [];
        const original = indiceOriginal(dep, ctx.borrador);
        const eliminar = decision.accion === "eliminar";
        const ref: ReferenciaLote | null =
            decision.accion === "editar" ? decision.lote : original >= 0 ? { linea: original } : null;
        const destino = eliminar ? null : destinoDe(ref, ctx);
        const cajas = decision.accion === "editar" ? Number(decision.cajas || 0) : dep.cajas;
        const kilos = decision.accion === "editar" ? Number(decision.total_kilos || 0) : Number(dep.total_kilos);
        const cambiaProducto = !!destino && destino.productoId !== dep.producto.id;

        if (eliminar) {
            if (dep.tiene_retiros) {
                hallazgos.push({ gravedad: "error", texto: "Ya tiene entregas de resguardo: cancélalas primero en Resguardos." });
            }
            if (dep.traslado && Number(dep.traslado.destino_kilos_salidos) > 0) {
                hallazgos.push({
                    gravedad: "error",
                    texto: `Lo que llegó a ${dep.traslado.camara_destino} ya tiene ${kg(Number(dep.traslado.destino_kilos_salidos))} kg de salidas: no se puede eliminar el traslado, ajústalo.`,
                });
            }
            if (dep.lineas_en_salida === 1 && !dep.traslado) {
                hallazgos.push({
                    gravedad: "aviso",
                    texto: dep.con_pagos
                        ? "La salida completa se borra y tiene pagos aplicados en Cartera: regresan a lo más antiguo del cliente."
                        : "Es la única línea: la salida completa se borra.",
                });
            }
        } else if (!destino) {
            hallazgos.push({
                gravedad: "error",
                texto: original < 0
                    ? "Su línea se quitó de la entrada: pásala a otro lote o elimínala."
                    : "Elige el lote del que sale.",
            });
        } else {
            if (!(kilos > 0)) hallazgos.push({ gravedad: "error", texto: "Captura los kilos." });
            if (kilos + TOLERANCIA < Number(dep.kilos_resguardo)) {
                hallazgos.push({ gravedad: "error", texto: `No puede bajar de los ${kg(Number(dep.kilos_resguardo))} kg que tiene en resguardo.` });
            }
            if (dep.retiro_de && destino.productoId !== dep.retiro_de.producto_id) {
                hallazgos.push({
                    gravedad: "error",
                    texto: `Entrega ${dep.retiro_de.producto} del resguardo de ${dep.retiro_de.venta}: debe salir de un lote de ese producto.`,
                });
            } else if (cambiaProducto) {
                hallazgos.push({
                    gravedad: decision.confirmado ? "aviso" : "revisar",
                    texto: `Cambia de producto: ${dep.producto.nombre} → ${ctx.nombreProducto(destino.productoId)}.`,
                });
            }
            if (dep.traslado) {
                if (destino.camara === null) {
                    hallazgos.push({ gravedad: "error", texto: "Un traslado no puede salir de un lote de venta directa (sin cámara)." });
                } else if (destino.camara === dep.traslado.camara_destino_id) {
                    hallazgos.push({ gravedad: "error", texto: `El lote ya está en ${dep.traslado.camara_destino}, la cámara a la que se trasladó.` });
                }
                if (kilos + TOLERANCIA < Number(dep.traslado.destino_kilos_salidos)) {
                    hallazgos.push({
                        gravedad: "error",
                        texto: `De lo que llegó a ${dep.traslado.camara_destino} ya salieron ${kg(Number(dep.traslado.destino_kilos_salidos))} kg: el traslado no puede ser menor.`,
                    });
                }
            }
            if (cajas > 0 && destino.pesoPorCaja > 0 && Math.abs(cajas * destino.pesoPorCaja - kilos) > destino.pesoPorCaja) {
                hallazgos.push({
                    gravedad: "aviso",
                    texto: `Las cajas no cuadran con el peso por caja: ${cajas} cj × ${kg(destino.pesoPorCaja)} = ${kg(cajas * destino.pesoPorCaja)} kg.`,
                });
            }
            if (dep.fecha < ctx.borrador.fecha) {
                hallazgos.push({ gravedad: "aviso", texto: "La salida es anterior a la fecha de la entrada." });
            }
            const clave = claveRef(destino.ref);
            consumoPorDestino[clave] = (consumoPorDestino[clave] ?? 0) + kilos - Number(dep.kilos_resguardo);
        }
        if (dep.revisada_cartera) {
            hallazgos.push({ gravedad: "aviso", texto: "Cartera ya la revisó: si cambia, se le avisa." });
        }

        const cambia = eliminar || (!!destino && (
            original < 0 || claveRef(destino.ref) !== `l:${original}` || cajas !== dep.cajas
            || Math.abs(kilos - Number(dep.total_kilos)) > TOLERANCIA || cambiaProducto
        ));
        resultado[dep.id] = { destino, cajas, kilos, eliminar, cambiaProducto, cambia, hallazgos, estado: "ok" };
    }

    // Topes: ningún lote queda con más salidas que kilos.
    const excedidos = excesoPorDestino(consumoPorDestino, ctx);
    for (const dep of dependientes) {
        const ev = resultado[dep.id];
        if (ev.destino && excedidos[claveRef(ev.destino.ref)] !== undefined) {
            ev.hallazgos.push({
                gravedad: "error",
                texto: `${ev.destino.etiqueta.split(":")[0]} queda con ${kg(excedidos[claveRef(ev.destino.ref)])} kg salidos de más.`,
            });
        }
        ev.estado = ev.hallazgos.some((h) => h.gravedad === "error")
            ? "error"
            : ev.hallazgos.some((h) => h.gravedad === "revisar")
                ? "revisar"
                : ev.cambia ? "cambia" : "ok";
    }
    return resultado;
}

/** {clave de lote: kilos de más} de los lotes que quedarían con más salidas que kilos. */
export function excesoPorDestino(consumo: Record<string, number>, ctx: ContextoEvaluacion): Record<string, number> {
    const exceso: Record<string, number> = {};
    for (const [clave, kilos] of Object.entries(consumo)) {
        const [tipo, valor] = clave.split(":");
        const tope = tipo === "l"
            ? Number(ctx.borrador.detalles[Number(valor)]?.total_kilos ?? 0)
            : Number(ctx.externos[Number(valor)]?.kilosDisponibles ?? 0);
        if (kilos > tope + TOLERANCIA) exceso[clave] = kilos - tope;
    }
    return exceso;
}

/** Kilos que salen de cada línea del borrador, para el tablero del paso 2. */
export function consumoPorLinea(evaluaciones: Record<number, Evaluacion>, dependientes: DependienteApi[]): number[] {
    const consumo: number[] = [];
    for (const dep of dependientes) {
        const ev = evaluaciones[dep.id];
        if (ev?.destino && "linea" in ev.destino.ref) {
            const i = ev.destino.ref.linea;
            consumo[i] = (consumo[i] ?? 0) + ev.kilos - Number(dep.kilos_resguardo);
        }
    }
    return consumo;
}

/** Lo que se manda al backend: solo las salidas que el usuario cambió. */
export function cambiosParaApi(dependientes: DependienteApi[], decisiones: Record<number, Decision>): CambioSalida[] {
    const cambios: CambioSalida[] = [];
    for (const dep of dependientes) {
        const decision = decisiones[dep.id];
        if (!decision || decision.accion === "conservar") continue;
        if (decision.accion === "eliminar") {
            cambios.push({ id: dep.id, accion: "eliminar" });
        } else {
            cambios.push({
                id: dep.id, accion: "editar", lote: decision.lote,
                cajas: Number(decision.cajas || 0), total_kilos: Number(decision.total_kilos || 0),
            });
        }
    }
    return cambios;
}
