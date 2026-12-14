/** Minúsculas y sin acentos, para comparar búsquedas de texto. */
export function normalizarTexto(valor: string): string {
    return valor.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}
