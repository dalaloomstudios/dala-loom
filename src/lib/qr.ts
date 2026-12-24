import QRCode from 'qrcode';
import { localePath, type Locale } from '../i18n';

/** The QR code that opens the QRda page in one language. */
export function qrFor(locale: Locale) {
  const url = new URL(localePath(locale, '/apps/qrda/'), import.meta.env.SITE).href;
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const size = modules.size;
  /** Row major, dark = 1, no quiet zone. The 3D placard and the flat fallback both read this. */
  const matrix = Array.from(modules.data, (bit) => (bit ? '1' : '0')).join('');
  const path = Array.from(matrix, (bit, i) =>
    bit === '1' ? `M${i % size} ${Math.floor(i / size)}h1v1h-1z` : '',
  ).join('');
  return { size, matrix, path };
}
