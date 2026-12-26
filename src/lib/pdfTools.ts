import {useEffect} from "react";

/** ~1,3 MB de JavaScript que solo hace falta al generar un PDF. */
export async function loadHistoryPdf() {
  const [{pdf}, {MedicalHistoryPDF}] = await Promise.all([
    import("@react-pdf/renderer"),
    import("@/app/system/medical-history/components/MedicalHistoryPDF"),
  ]);

  return {pdf, MedicalHistoryPDF};
}

/**
 * Descarga el módulo cuando la pantalla ya está lista: no compite con la carga
 * inicial y el primer clic no espera a la red.
 */
export function usePreloadWhenIdle(load: () => Promise<unknown>) {
  useEffect(() => {
    // Si falla, el clic vuelve a intentar la descarga.
    const start = () => void load().catch(() => undefined);

    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(start, {timeout: 5000});

      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(start, 1500);

    return () => window.clearTimeout(id);
  }, [load]);
}
