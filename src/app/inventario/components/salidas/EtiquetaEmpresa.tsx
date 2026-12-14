/** Empresa del lote (IMPORTADORA / MARISCOS SELECTOS) en una etiqueta discreta. */
function EtiquetaEmpresa({ nombre }: { nombre: string }) {
    const selectos = nombre.toUpperCase().includes("SELECTOS");
    return (
        <span
            className={`badge border fw-normal ${selectos
                ? "bg-info-subtle text-info-emphasis border-info-subtle"
                : "bg-secondary-subtle text-secondary-emphasis border-secondary-subtle"}`}
            title={`Empresa: ${nombre}`}
        >
            {nombre}
        </span>
    );
}

export default EtiquetaEmpresa;
