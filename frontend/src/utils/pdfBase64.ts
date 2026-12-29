/**
 * 🆕 28/12/2026 — Utility PDF in base64: apertura/condivisione e lettura file scelti.
 */
import { Platform } from 'react-native';

// Apre (web) o condivide (mobile) un PDF ricevuto in base64 dal backend
export const openPdfBase64 = async (b64: string, fileName: string) => {
  if (Platform.OS === 'web') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const w = window.open(url, '_blank');
    if (!w) {
      const a = document.createElement('a');
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    }
    return;
  }
  const { File, Paths } = await import('expo-file-system');
  const Sharing = await import('expo-sharing');
  const f = new File(Paths.cache, fileName);
  if (f.exists) f.delete();
  f.create();
  f.write(b64, { encoding: 'base64' });
  await Sharing.shareAsync(f.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
};

// Legge in base64 un file scelto con expo-document-picker (web e mobile)
export const readPickedFileBase64 = async (asset: { uri: string; file?: any }): Promise<string> => {
  if (Platform.OS === 'web') {
    const blob: Blob = asset.file || (await (await fetch(asset.uri)).blob());
    return await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }
  const { File } = await import('expo-file-system');
  return await new File(asset.uri).base64();
};
