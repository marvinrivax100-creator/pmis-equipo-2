import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export default function ReportPdfPreview({ url }: { url: string }) {
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [pageNumber, setPageNumber] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const preview = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let documentTask: ReturnType<typeof import('pdfjs-dist')['getDocument']> | undefined;
    preview.current?.focus();
    async function loadDocument() {
      try {
        const engine = await import('pdfjs-dist');
        if (controller.signal.aborted) return;
        engine.GlobalWorkerOptions.workerSrc = workerUrl;
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('El reporte no está disponible.');
        const data = new Uint8Array(await response.arrayBuffer());
        if (controller.signal.aborted) return;
        documentTask = engine.getDocument({ data, useSystemFonts: true });
        const pdf = await documentTask.promise;
        if (!controller.signal.aborted) setDocument(pdf);
      } catch {
        if (!controller.signal.aborted) {
          setError('No se pudo cargar la vista previa. Abre el PDF en otra pestaña para verlo.');
          setLoading(false);
        }
      }
    }
    void loadDocument();
    return () => {
      controller.abort();
      void documentTask?.destroy().catch(() => {});
    };
  }, [url]);

  useEffect(() => {
    if (!document) return;
    const pdf = document;
    let active = true;
    let task: RenderTask | undefined;
    setLoading(true);
    async function renderPage() {
      try {
        const page = await pdf.getPage(pageNumber);
        const target = canvas.current;
        if (!active || !target) return;
        const pageWidth = page.getViewport({ scale: 1 }).width;
        const viewport = page.getViewport({ scale: 1040 / pageWidth });
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        task = page.render({ canvas: target, viewport });
        await task.promise;
      } catch {
        if (active) setError('No se pudo mostrar esta página. Abre el PDF en otra pestaña para verlo.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void renderPage();
    return () => {
      active = false;
      task?.cancel();
    };
  }, [document, pageNumber]);

  return <div className="pdf-preview" ref={preview} tabIndex={-1} aria-label="Vista previa del PDF">
    <h4>Vista previa del PDF</h4>
    {document && document.numPages > 1 && <div className="module-actions">
      <button className="secondary" disabled={pageNumber === 1 || loading} onClick={() => setPageNumber(pageNumber - 1)}>Anterior</button>
      <span>Página {pageNumber} de {document.numPages}</span>
      <button className="secondary" disabled={pageNumber === document.numPages || loading} onClick={() => setPageNumber(pageNumber + 1)}>Siguiente</button>
    </div>}
    {loading && <p role="status">Cargando vista previa…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <canvas ref={canvas} className="pdf-sheet" hidden={loading || Boolean(error)} aria-label={'Página ' + pageNumber + ' del PDF'} role="img" />
  </div>;
}
