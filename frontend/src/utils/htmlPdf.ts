/**
 * 🆕 31/12/2026 — Documento HTML → vero file PDF da condividere (WhatsApp, email,
 * stampante) invece della finestra di stampa del browser.
 * - Web: impagina l'HTML in un iframe nascosto, lo cattura con html2canvas e
 *   crea il PDF A4 con jsPDF (tagli pagina tra le righe, non a metà testo).
 *   Su telefono apre la condivisione del file, altrimenti lo scarica.
 * - Mobile: expo-print genera il PDF, lo rinomina e apre la condivisione.
 */
import { Platform } from 'react-native';

const MM_PER_PX = 25.4 / 96;
const MARGIN_MM = 10;

const safeName = (n: string) => (n || 'documento').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'documento';

const waitImages = (doc: Document) => Promise.all(Array.from(doc.images).map(img =>
  img.complete ? Promise.resolve() : new Promise<void>(r => { img.onload = () => r(); img.onerror = () => r(); })));

export const htmlToPdfBlob = async (html: string): Promise<Blob> => {
  const landscape = /size:\s*A4\s+landscape|size:\s*landscape/i.test(html);
  const pageWmm = landscape ? 297 : 210;
  const pageHmm = landscape ? 210 : 297;
  const contentWmm = pageWmm - 2 * MARGIN_MM;
  const contentHmm = pageHmm - 2 * MARGIN_MM;
  const widthPx = Math.round(contentWmm / MM_PER_PX);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  Object.assign(iframe.style, { position: 'fixed', left: '-20000px', top: '0', width: `${widthPx}px`, height: '200px', border: '0', background: '#fff' });
  document.body.appendChild(iframe);
  try {
    const doc = iframe.contentDocument!;
    doc.open();
    doc.write(html);
    doc.close();
    // margini gestiti dal PDF: azzero quelli del body
    const st = doc.createElement('style');
    st.textContent = 'html,body{margin:0!important;padding-left:0!important;padding-right:0!important;background:#fff;}';
    doc.head.appendChild(st);
    await new Promise(r => setTimeout(r, 50));
    await waitImages(doc);
    try { await (doc as any).fonts?.ready; } catch { /* ignore */ }
    const body = doc.body;
    iframe.style.height = `${Math.max(body.scrollHeight, 200) + 50}px`;
    await new Promise(r => setTimeout(r, 30));

    // Salti pagina forzati (CSS page-break / break-before|after)
    const layoutH = Math.max(1, body.scrollHeight);
    const forcedCss: number[] = [];
    doc.querySelectorAll('*').forEach((el: any) => {
      const cs = (iframe.contentWindow as any).getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (cs.pageBreakBefore === 'always' || cs.breakBefore === 'page') forcedCss.push(r.top);
      if (cs.pageBreakAfter === 'always' || cs.breakAfter === 'page') forcedCss.push(r.bottom);
    });

    const html2canvas = (await import('html2canvas')).default;
    const canvas = await html2canvas(body, { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: widthPx });
    const ctx0 = canvas.getContext('2d', { willReadFrequently: true } as any) as CanvasRenderingContext2D;
    const W = canvas.width;
    const pxPerMm = W / contentWmm;
    const pageHc = Math.floor(contentHmm * pxPerMm);
    const ratio = canvas.height / layoutH;
    const forced = forcedCss.map(v => Math.round(v * ratio)).filter(v => v > 0);

    // Riga di pixel "pulita" (sfondo o bordo uniforme, senza testo): lì si può tagliare
    const isClean = (y: number) => {
      const d = ctx0.getImageData(0, y, W, 1).data;
      let mn = 255, mx = 0;
      for (let i = 0; i < d.length; i += 8) {
        const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
        if (v < mn) mn = v;
        if (v > mx) mx = v;
        if (mx - mn > 40) return false;
      }
      return true;
    };
    // Fine reale del contenuto (niente pagine bianche in coda)
    let totalC = canvas.height;
    while (totalC > 1 && isClean(totalC - 1)) {
      const d = ctx0.getImageData(0, totalC - 1, W, 1).data;
      if (d[0] < 250 || d[1] < 250 || d[2] < 250) break;
      totalC--;
    }

    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    let y = 0;
    let first = true;
    while (y < totalC - 4) {
      let end = Math.min(y + pageHc, totalC);
      const f = forced.filter(v => v > y + 40 && v < end).sort((a, b) => a - b)[0];
      if (f) end = f;
      else if (end < totalC) {
        for (let c = end; c > y + pageHc * 0.6; c--) {
          if (isClean(c)) { end = c; break; }
        }
      }
      const sliceH = Math.max(1, end - y);
      const pc = document.createElement('canvas');
      pc.width = W;
      pc.height = sliceH;
      const ctx = pc.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, sliceH);
      ctx.drawImage(canvas, 0, y, W, sliceH, 0, 0, W, sliceH);
      if (!first) pdf.addPage();
      first = false;
      pdf.addImage(pc.toDataURL('image/jpeg', 0.92), 'JPEG', MARGIN_MM, MARGIN_MM, contentWmm, sliceH / pxPerMm);
      y = end;
    }
    return pdf.output('blob');
  } finally {
    document.body.removeChild(iframe);
  }
};

/** Web: condivide il file PDF (telefono) o lo scarica (computer). */
export const shareOrDownloadPdfBlob = async (blob: Blob, fileName: string, title: string) => {
  const name = `${safeName(fileName)}.pdf`;
  const file = new File([blob], name, { type: 'application/pdf' });
  const nav = navigator as any;
  const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || nav.maxTouchPoints > 0);
  if (isTouch && nav.canShare && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title });
      return;
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

/** HTML → file PDF condivisibile, su web e mobile. */
export const saveHtmlAsPdf = async (html: string, fileName: string, title = 'Documento') => {
  if (Platform.OS === 'web') {
    const blob = await htmlToPdfBlob(html);
    await shareOrDownloadPdfBlob(blob, fileName, title);
    return;
  }
  const Print = await import('expo-print');
  const Sharing = await import('expo-sharing');
  const { uri } = await Print.printToFileAsync({ html });
  let shareUri = uri;
  try {
    const { File, Paths } = await import('expo-file-system');
    const target = new File(Paths.cache, `${safeName(fileName)}.pdf`);
    if (target.exists) target.delete();
    new File(uri).copy(target);
    shareUri = target.uri;
  } catch { /* uso il nome generato */ }
  await Sharing.shareAsync(shareUri, { mimeType: 'application/pdf', dialogTitle: title, UTI: 'com.adobe.pdf' });
};
