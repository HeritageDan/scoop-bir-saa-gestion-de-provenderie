/**
 * SCOOPS BIR SAA - Thermal Receipt Printing Engine
 * 
 * High-performance POS thermal printer driver supporting:
 * - 58 mm and 80 mm paper formats
 * - Windows spooler, USB and Network thermal receipt printers
 * - Native desktop bridge (Tauri) & offline isolated iframe printing
 * - Complete transaction safety (sale saved before printing attempt)
 */

import { Invoice, ReceiptPrinterConfig, ReceiptPaperWidth, ReceiptFontFamily, CompanySettings } from '../types';
import { formatFCFA, formatDate, formatDateTime, formatUnit } from '../utils/formatters';
import { DEFAULT_APP_LOGO } from '../config/defaultLogo';

export const RECEIPT_FONT_OPTIONS: {
  id: ReceiptFontFamily;
  labelFr: string;
  labelEn: string;
  css: string;
}[] = [
  {
    id: 'sans',
    labelFr: 'Sans-Serif Moderne (Segoe UI)',
    labelEn: 'Modern Sans-Serif (Segoe UI)',
    css: "'Segoe UI', Arial, Helvetica, sans-serif",
  },
  {
    id: 'arial',
    labelFr: 'Arial Classique',
    labelEn: 'Classic Arial',
    css: 'Arial, Helvetica, sans-serif',
  },
  {
    id: 'courier',
    labelFr: 'Courier Monospace (Ticket POS)',
    labelEn: 'Courier Monospace (Classic POS)',
    css: "'Courier New', Courier, monospace",
  },
  {
    id: 'times',
    labelFr: 'Times New Roman (Sérif Formel)',
    labelEn: 'Times New Roman (Formal Serif)',
    css: "'Times New Roman', Times, serif",
  },
  {
    id: 'verdana',
    labelFr: 'Verdana (Haute Lisibilité)',
    labelEn: 'Verdana (High Readability)',
    css: 'Verdana, Geneva, sans-serif',
  },
  {
    id: 'georgia',
    labelFr: 'Georgia (Sérif Élégant)',
    labelEn: 'Georgia (Clean Serif)',
    css: 'Georgia, serif',
  },
];

export const resolveReceiptFontCss = (fontFamily?: ReceiptFontFamily): string => {
  const matched = RECEIPT_FONT_OPTIONS.find(f => f.id === fontFamily);
  return matched ? matched.css : RECEIPT_FONT_OPTIONS[0].css;
};

export const DEFAULT_PRINTER_CONFIG: ReceiptPrinterConfig = {
  autoPrintOnSale: true,
  paperWidth: 'envelope-10',
  printerName: 'Imprimante Windows par défaut',
  numberOfCopies: 1,
  fontSize: 18,
  fontFamily: 'sans',
  headerMessage: 'SCOOPS BIR SAA — Provenderie & Élevage',
  footerMessage: 'Merci pour votre fidélité ! Aliments de qualité supérieure pour volailles, porcs et bétail.',
  showBarcode: true,
  showLogo: true,
  soundBeepOnPrint: true,
  migratedToHalfA4: true,
  migratedToEnvelopeDL: true,
  migratedToEnvelope10: true,
};

const STORAGE_KEY = 'coops_receipt_printer_config';

/**
 * Loads current receipt printer configuration from local storage
 */
export const getPrinterConfig = (): ReceiptPrinterConfig => {
  if (typeof window === 'undefined') return DEFAULT_PRINTER_CONFIG;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (
        !parsed.migratedToEnvelope10 ||
        (parsed.paperWidth as string) === 'half-a4' ||
        (parsed.paperWidth as string) === 'envelope-dl'
      ) {
        const upgraded: ReceiptPrinterConfig = {
          ...DEFAULT_PRINTER_CONFIG,
          ...parsed,
          paperWidth: 'envelope-10',
          migratedToHalfA4: true,
          migratedToEnvelopeDL: true,
          migratedToEnvelope10: true,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(upgraded));
        return upgraded;
      }
      return { ...DEFAULT_PRINTER_CONFIG, ...parsed };
    }
  } catch (e) {
    console.warn('Error reading printer config:', e);
  }
  return DEFAULT_PRINTER_CONFIG;
};

/**
 * Saves printer preferences to local storage
 */
export const savePrinterConfig = (config: ReceiptPrinterConfig): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (e) {
    console.warn('Error saving printer config:', e);
  }
};

/**
 * Detects available printers (via Tauri if running natively, or Windows standard names)
 */
export const getAvailablePrinters = async (): Promise<string[]> => {
  const fallbackPrinters = [
    'Imprimante Windows par défaut',
    'POS-80 Thermal Receipt Printer',
    'POS-58 Thermal Receipt Printer',
    'EPSON TM-T20 / TM-T88 (USB/Réseau)',
    'Xprinter XP-N160I / XP-58',
    'Zijiang ZJ-58 / ZJ-80 USB',
    'Bixolon SRP-350 Thermal',
  ];

  // If running in Tauri desktop environment, query native printer plugin
  if (typeof window !== 'undefined' && (window as any).__TAURI__) {
    try {
      const { invoke } = (window as any).__TAURI__.core || (window as any).__TAURI__;
      if (invoke) {
        const nativePrinters = await invoke('get_printers');
        if (Array.isArray(nativePrinters) && nativePrinters.length > 0) {
          return nativePrinters;
        }
      }
    } catch {
      // Fall back to standard list
    }
  }

  return fallbackPrinters;
};

/**
 * Generates HTML optimized for Envelope #10 (9.5" x 4.125" ≈ 241mm x 105mm) or 58mm / 80mm thermal roll
 */
export const buildThermalReceiptHtml = (
  invoice: Invoice,
  settings: CompanySettings,
  config: ReceiptPrinterConfig,
  isReprint = false,
  language: 'fr' | 'en' = 'fr'
): string => {
  const isEn = language === 'en';
  const isEnvelope10 =
    !config.paperWidth ||
    config.paperWidth === 'envelope-10' ||
    (config.paperWidth as string) === 'envelope-dl' ||
    (config.paperWidth as string) === 'half-a4';
  const is58mm = config.paperWidth === '58mm';
  const widthMm = isEnvelope10 ? '241mm' : is58mm ? '58mm' : '80mm';
  const contentWidthMm = isEnvelope10 ? '230mm' : is58mm ? '48mm' : '72mm';
  const fontScale = Math.max(0.45, Math.min(2.0, (config.fontSize || 18) / 18));
  const fs = (basePx: number) => `${Math.max(7, Math.round(basePx * fontScale * 10) / 10)}px`;
  const resolvedFontCss = resolveReceiptFontCss(config.fontFamily);
  const thermalFontCss = config.fontFamily ? resolvedFontCss : "'Courier New', Courier, monospace, system-ui";
  const fontSize = fs(is58mm ? 12 : 13);
  const titleSize = fs(is58mm ? 15 : 17);
  const subTotalGross = invoice.subtotalGross || invoice.totalNet;
  const discountTotal = invoice.totalDiscount || 0;
  const netDue = invoice.totalNet;
  const amountPaid = invoice.amountPaid ?? netDue;
  const amountReceived = invoice.amountReceived ?? (invoice.changeGiven ? netDue + invoice.changeGiven : amountPaid);
  const changeDue = invoice.changeGiven !== undefined ? invoice.changeGiven : Math.max(0, amountReceived - netDue);
  const remainingDue = invoice.remainingBalance || 0;
  const isCredit = invoice.isCredit || remainingDue > 0;

  // Primary payment method
  const mainPaymentMethod = invoice.payments?.[0]?.method || (isCredit ? 'crédit client' : 'espèces');

  // Dynamically resolve sales point and company address from live system settings
  let displaySpName = invoice.salesPointName;
  try {
    const savedSp = typeof localStorage !== 'undefined' ? localStorage.getItem('provenda_sales_points') : null;
    if (savedSp) {
      const spList = JSON.parse(savedSp);
      if (Array.isArray(spList) && spList.length > 0) {
        const matched = spList.find((s: any) => s.id === invoice.salesPointId);
        displaySpName = matched?.name || (spList.length === 1 ? spList[0].name : invoice.salesPointName);
      }
    }
  } catch {}

  const fullAddress = [settings.address, settings.city, settings.country].filter(Boolean).join(', ');

  // Barcode / QR generation code (Base64 SVG barcode fallback)
  const barcodeNumber = invoice.number.replace(/[^A-Za-z0-9]/g, '');
  const effectiveReceiptLogo = settings.logoUrl || DEFAULT_APP_LOGO;

  // Envelope #10 Format (9.5" x 4.125" ≈ 241mm x 105mm) — Configurable Font & Size
  if (isEnvelope10) {
    const env10ItemsHtml = invoice.items
      .map((item, idx) => {
        const lineTotal = item.totalNet ?? Math.round(item.quantity * item.unitPrice);
        const unitLabel = formatUnit(item.unit, language);
        return `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 3px 6px; color: #64748b; font-size: ${fs(17)};">${idx + 1}</td>
            <td style="padding: 3px 6px; font-weight: 600; color: #0f172a; font-size: ${fs(18)};">
              ${item.productName}
              ${item.discountAmount > 0 ? `<span style="font-size: ${fs(16)}; color: #b45309; margin-left: 6px;">(${isEn ? 'Disc' : 'Rem'}: -${formatFCFA(item.discountAmount)})</span>` : ''}
            </td>
            <td style="padding: 3px 6px; text-align: center; font-weight: 700; white-space: nowrap; font-size: ${fs(18)};">${item.quantity} ${unitLabel}</td>
            <td style="padding: 3px 6px; text-align: right; white-space: nowrap; font-size: ${fs(17)};">${formatFCFA(item.unitPrice)}</td>
            <td style="padding: 3px 6px; text-align: right; font-weight: 700; color: #0f172a; white-space: nowrap; font-size: ${fs(18)};">${formatFCFA(lineTotal)}</td>
          </tr>
        `;
      })
      .join('');

    const paymentMethodLabel = isCredit
      ? (amountPaid > 0 ? (isEn ? 'CREDIT (PARTIAL)' : 'CRÉDIT (ACOMPTE)') : (isEn ? 'CREDIT SALE' : 'À CRÉDIT'))
      : mainPaymentMethod.toUpperCase();

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${isEn ? 'Receipt' : 'Ticket'} ${invoice.number}</title>
        <style>
          @page {
            size: 9.5in 4.125in;
            margin: 3mm 4mm;
          }
          @media print {
            html, body {
              width: 9.5in;
              height: 4.125in;
              margin: 0 !important;
              padding: 0 !important;
              background: #fff !important;
              color: #0f172a !important;
            }
            .envelope-10-sheet {
              width: 232mm !important;
              min-height: 97mm !important;
              margin: 0 auto !important;
              padding: 2.5mm 4mm !important;
              box-shadow: none !important;
              border: 1px solid #cbd5e1 !important;
            }
          }
          * { box-sizing: border-box; }
          body {
            font-family: ${resolvedFontCss};
            font-size: ${fs(19)};
            line-height: 1.22;
            color: #0f172a;
            background: #fff;
            margin: 0;
            padding: 0;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .envelope-10-sheet {
            width: 232mm;
            min-height: 97mm;
            margin: 0 auto;
            padding: 2.5mm 4mm;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            background: #fff;
          }
          table { width: 100%; border-collapse: collapse; }
        </style>
      </head>
      <body>
        <div class="envelope-10-sheet">
          <div>
            <!-- Top Header Row (Envelope #10: 9.5" x 4.125" / 241 x 105 mm) -->
            <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 2mm; margin-bottom: 2mm; gap: 4mm;">
              <div style="display: flex; align-items: flex-start; gap: 2.5mm; flex: 1; min-width: 0;">
                ${config.showLogo && effectiveReceiptLogo ? `
                  <img src="${effectiveReceiptLogo}" alt="${settings.name || 'SCOOPS BIR SAA'}" style="height: 13mm; width: 13mm; object-fit: contain; border: 1px solid #cbd5e1; border-radius: 3px; padding: 1px; background: #fff; flex-shrink: 0;" />
                ` : ''}
                <div style="min-width: 0;">
                  <div style="font-size: ${fs(24)}; font-weight: 900; letter-spacing: 0.2px; text-transform: uppercase; color: #065f46; line-height: 1.1;">
                    ${settings.name || 'SCOOPS BIR SAA'}
                    ${settings.legalStatus ? `<span style="font-size: ${fs(16)}; color: #475569; font-weight: 700; text-transform: none;"> · ${settings.legalStatus}</span>` : ''}
                  </div>
                  ${fullAddress ? `<div style="font-size: ${fs(16)}; color: #334155; margin-top: 1px;">${fullAddress}</div>` : ''}
                  <div style="font-size: ${fs(16)}; color: #334155;">
                    ${settings.phone1 ? `${isEn ? 'Tel' : 'Tél'}: ${settings.phone1}${settings.phone2 ? ' / ' + settings.phone2 : ''}` : ''}
                    ${(settings.taxId || settings.tradeRegisterNumber) ? ` · ${settings.taxId ? `NIF: ${settings.taxId}` : ''}${settings.taxId && settings.tradeRegisterNumber ? ' | ' : ''}${settings.tradeRegisterNumber ? `RCCM: ${settings.tradeRegisterNumber}` : ''}` : ''}
                  </div>
                  ${displaySpName ? `<div style="font-size: ${fs(16)}; font-weight: 700; color: #065f46;">${isEn ? 'Sales Point:' : 'Point de vente :'} ${displaySpName}</div>` : ''}
                </div>
              </div>

              <!-- Right Document Metadata & Customer Box -->
              <div style="min-width: 100mm; text-align: right; flex-shrink: 0;">
                <div style="display: flex; justify-content: flex-end; align-items: center; gap: 6px; flex-wrap: wrap;">
                  ${isReprint ? `<span style="font-size: ${fs(15)}; font-weight: 800; color: #b45309;">*** ${isEn ? 'DUPLICATE' : 'DUPLICATA'} ***</span>` : ''}
                  <span style="display: inline-block; background: #0f172a; color: #fff; font-weight: 800; font-size: ${fs(15)}; padding: 2px 7px; border-radius: 3px; letter-spacing: 0.4px;">
                    ${isEn ? 'RECEIPT' : 'TICKET'}
                  </span>
                  <span style="font-size: ${fs(21)}; font-weight: 900;">N° ${invoice.number}</span>
                </div>
                <div style="font-size: ${fs(16)}; color: #334155; margin-top: 2px;">
                  <b>${formatDate(invoice.date)}</b> ${invoice.time || '10:00'} · ${isEn ? 'Cashier:' : 'Caissier :'} <b>${invoice.userName}</b>
                </div>
                <div style="margin-top: 2px; padding: 2px 7px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 3px; text-align: left; font-size: ${fs(17)};">
                  <span style="color: #64748b; font-weight: 700;">${isEn ? 'CUSTOMER:' : 'CLIENT :'}</span>
                  <b style="color: #0f172a;"> ${invoice.customerName || (isEn ? 'Walk-in Cash Customer' : 'Client Comptant')}</b>
                  ${invoice.customerPhone ? `<span style="color: #475569; font-size: ${fs(15)};"> (${invoice.customerPhone})</span>` : ''}
                </div>
              </div>
            </div>

            <!-- Items Table -->
            <table>
              <thead>
                <tr style="background: #f1f5f9; border-top: 1.5px solid #94a3b8; border-bottom: 1.5px solid #94a3b8; font-size: ${fs(17)}; text-transform: uppercase; color: #334155;">
                  <th style="padding: 3px 6px; text-align: left; width: 30px;">#</th>
                  <th style="padding: 3px 6px; text-align: left;">${isEn ? 'Description' : 'Désignation'}</th>
                  <th style="padding: 3px 6px; text-align: center;">${isEn ? 'Qty' : 'Qté'}</th>
                  <th style="padding: 3px 6px; text-align: right;">${isEn ? 'Unit Price' : 'P.U'}</th>
                  <th style="padding: 3px 6px; text-align: right;">${isEn ? 'Total' : 'Total Net'}</th>
                </tr>
              </thead>
              <tbody style="font-size: ${fs(18)};">
                ${env10ItemsHtml}
              </tbody>
            </table>
          </div>

          <!-- Bottom Row: Payment Info + Notice (Left) & Totals Box (Right) -->
          <div style="border-top: 2px solid #0f172a; padding-top: 2mm; margin-top: 2mm; display: flex; justify-content: space-between; align-items: flex-end; gap: 4mm;">
            <div style="flex: 1; font-size: ${fs(17)}; color: #334155; min-width: 0;">
              <div>
                <span style="font-weight: 700;">${isEn ? 'Payment:' : 'Règlement :'}</span>
                <span style="font-weight: 800; color: #0f172a;"> ${paymentMethodLabel}</span>
                ${invoice.payments?.[0]?.reference ? `<span style="color: #475569; font-size: ${fs(15)};"> · Réf: ${invoice.payments[0].reference}</span>` : ''}
                ${isCredit && invoice.creditDueDate ? `<span style="color: #b45309; font-weight: 700; font-size: ${fs(16)};"> · ${isEn ? 'Due:' : 'Éch :'} ${formatDate(invoice.creditDueDate)}</span>` : ''}
              </div>
              <div style="font-size: ${fs(16)}; color: #475569; margin-top: 2px; line-height: 1.2;">
                ${config.footerMessage || settings.ticketFooterNotice || (isEn ? 'Thank you for your trust!' : 'Merci de votre fidélité !')}
              </div>
              ${config.showBarcode ? `
                <div style="margin-top: 2px; display: flex; align-items: center; gap: 6px;">
                  <span style="font-family: 'Libre Barcode 39', 'Courier New', monospace; font-size: ${fs(20)}; letter-spacing: 1.5px;">*${barcodeNumber}*</span>
                  <span style="font-size: ${fs(15)}; color: #64748b;">${invoice.number}</span>
                </div>
              ` : ''}
            </div>

            <!-- Totals Box -->
            <div style="min-width: 106mm; border: 1.5px solid #cbd5e1; border-radius: 4px; padding: 2mm 3.5mm; background: #f8fafc; font-size: ${fs(18)}; flex-shrink: 0;">
              ${discountTotal > 0 ? `
                <div style="display: flex; justify-content: space-between; gap: 8px; margin-bottom: 1.5px; color: #475569;">
                  <span>${isEn ? 'Gross Subtotal:' : 'Sous-total brut :'}</span>
                  <span style="white-space: nowrap;">${formatFCFA(subTotalGross)}</span>
                </div>
                <div style="display: flex; justify-content: space-between; gap: 8px; margin-bottom: 1.5px; color: #b45309; font-weight: 600;">
                  <span>${isEn ? 'Discount:' : 'Remise :'}</span>
                  <span style="white-space: nowrap;">-${formatFCFA(discountTotal)}</span>
                </div>
              ` : ''}
              <div style="display: flex; justify-content: space-between; gap: 8px; font-size: ${fs(21)}; font-weight: 900; padding: 2px 0; margin: 1.5px 0; border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; color: #0f172a;">
                <span>${isEn ? 'NET TO PAY:' : 'NET À PAYER :'}</span>
                <span style="white-space: nowrap;">${formatFCFA(netDue)}</span>
              </div>
              ${isCredit ? `
                <div style="display: flex; justify-content: space-between; gap: 8px; margin-top: 1.5px; font-weight: 700;">
                  <span>${isEn ? 'Paid:' : 'Acompte versé :'}</span>
                  <span style="white-space: nowrap;">${formatFCFA(amountPaid)}</span>
                </div>
                <div style="display: flex; justify-content: space-between; gap: 8px; margin-top: 1.5px; font-weight: 800; color: #be123c;">
                  <span>${isEn ? 'Debt Balance:' : 'Reste (Dette) :'}</span>
                  <span style="white-space: nowrap;">${formatFCFA(remainingDue)}</span>
                </div>
              ` : mainPaymentMethod === 'espèces' ? `
                <div style="display: flex; justify-content: space-between; gap: 8px; margin-top: 1.5px;">
                  <span>${isEn ? 'Cash Received:' : 'Espèces reçues :'}</span>
                  <span style="font-weight: 700; white-space: nowrap;">${formatFCFA(amountReceived)}</span>
                </div>
                ${changeDue > 0 ? `
                  <div style="display: flex; justify-content: space-between; gap: 8px; margin-top: 1.5px; font-weight: 800; color: #065f46;">
                    <span>${isEn ? 'Change Given:' : 'Monnaie rendue :'}</span>
                    <span style="white-space: nowrap;">${formatFCFA(changeDue)}</span>
                  </div>
                ` : `
                  <div style="display: flex; justify-content: space-between; gap: 8px; margin-top: 1.5px; font-size: ${fs(17)}; color: #475569;">
                    <span>${isEn ? 'Exact amount' : 'Compte exact'}</span>
                    <span style="white-space: nowrap;">${formatFCFA(netDue)}</span>
                  </div>
                `}
              ` : `
                <div style="display: flex; justify-content: space-between; gap: 8px; margin-top: 1.5px; font-weight: 700;">
                  <span>${isEn ? 'Amount Paid:' : 'Montant réglé :'}</span>
                  <span style="white-space: nowrap;">${formatFCFA(netDue)}</span>
                </div>
              `}
            </div>
          </div>
        </div>
      </body>
      </html>
    `;
  }

  // Logo rendering (Thermal 58mm / 80mm)
  const logoHtml =
    config.showLogo && effectiveReceiptLogo
      ? `<div style="text-align: center; margin-bottom: 4px;">
          <img src="${effectiveReceiptLogo}" alt="${settings.name || 'SCOOPS BIR SAA'}" style="max-height: 42px; max-width: ${is58mm ? '44mm' : '65mm'}; object-fit: contain; filter: grayscale(100%) contrast(150%);" />
        </div>`
      : '';

  // Items table
  const itemsHtml = invoice.items
    .map(item => {
      const lineTotal = item.totalNet ?? Math.round(item.quantity * item.unitPrice);
      const unitPriceFormatted = formatFCFA(item.unitPrice).replace(' FCFA', '');
      const totalFormatted = formatFCFA(lineTotal).replace(' FCFA', '');

      if (is58mm) {
        return `
          <div style="margin-bottom: 3px;">
            <div style="font-weight: bold; word-break: break-word;">${item.productName}</div>
            <div style="display: flex; justify-content: space-between; font-size: 11.5px;">
              <span>${item.quantity} ${formatUnit(item.unit, language)} x ${unitPriceFormatted}</span>
              <span style="font-weight: bold;">${totalFormatted}</span>
            </div>
            ${item.discountAmount > 0 ? `<div style="font-size: 10.5px; color: #333;">Remise: -${formatFCFA(item.discountAmount)}</div>` : ''}
          </div>
        `;
      } else {
        return `
          <tr style="vertical-align: top;">
            <td style="padding: 2px 0; word-break: break-word; max-width: 36mm;">
              ${item.productName}
              ${item.discountAmount > 0 ? `<br><small style="font-size: 11px;">(Rem: -${formatFCFA(item.discountAmount)})</small>` : ''}
            </td>
            <td style="text-align: center; padding: 2px 2px; white-space: nowrap;">${item.quantity} ${formatUnit(item.unit, language) || ''}</td>
            <td style="text-align: right; padding: 2px 2px;">${unitPriceFormatted}</td>
            <td style="text-align: right; font-weight: bold; padding: 2px 0;">${totalFormatted}</td>
          </tr>
        `;
      }
    })
    .join('');

  // Barcode / QR generation code (Base64 SVG barcode fallback)
  const barcodeHtml = config.showBarcode
    ? `
      <div style="text-align: center; margin-top: 6px; padding-top: 4px; border-top: 1px dashed #666;">
        <div style="font-family: 'Libre Barcode 39', 'Courier New', monospace; font-size: 18px; letter-spacing: 2px;">*${barcodeNumber}*</div>
        <div style="font-size: 11px; font-family: monospace;">${invoice.number}</div>
      </div>
    `
    : '';

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Ticket ${invoice.number}</title>
      <style>
        @page {
          size: ${widthMm} auto;
          margin: 0;
        }
        @media print {
          html, body {
            width: ${widthMm};
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            color: #000 !important;
          }
          .receipt-container {
            width: ${contentWidthMm} !important;
            max-width: ${contentWidthMm} !important;
            margin: 0 auto !important;
            padding: 2mm 0 8mm 0 !important;
          }
        }
        body {
          font-family: ${thermalFontCss};
          font-size: ${fontSize};
          line-height: 1.25;
          color: #000;
          background: #fff;
          margin: 0;
          padding: 0;
          box-sizing: border-box;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .receipt-container {
          width: ${contentWidthMm};
          margin: 0 auto;
          padding: 3mm 0;
        }
        .text-center { text-align: center; }
        .text-right { text-align: right; }
        .text-left { text-align: left; }
        .font-bold { font-weight: bold; }
        .sep {
          margin: 3px 0;
          border: none;
          border-top: 1px dashed #000;
        }
        .double-sep {
          margin: 4px 0;
          border: none;
          border-top: 2px solid #000;
        }
        table {
          width: 100%;
          border-collapse: collapse;
        }
      </style>
    </head>
    <body>
      <div class="receipt-container">
        ${logoHtml}

        <!-- Store Header -->
        <div class="text-center">
          <div style="font-size: ${titleSize}; font-weight: 900; letter-spacing: 0.5px;">${settings.name || 'SCOOPS BIR SAA'}</div>
          ${settings.legalStatus ? `<div style="font-size: 10.5px; margin-top: 1px;">${settings.legalStatus}</div>` : ''}
          ${fullAddress ? `<div style="font-size: 11px; margin-top: 2px;">${fullAddress}</div>` : ''}
          ${settings.phone1 ? `<div style="font-size: 11px;">Tél: ${settings.phone1} ${settings.phone2 ? '/ ' + settings.phone2 : ''}</div>` : ''}
          ${(settings.taxId || settings.tradeRegisterNumber) ? `<div style="font-size: 10.5px;">${settings.taxId ? `NIF: ${settings.taxId}` : ''}${settings.taxId && settings.tradeRegisterNumber ? ' | ' : ''}${settings.tradeRegisterNumber ? `RCCM: ${settings.tradeRegisterNumber}` : ''}</div>` : ''}
          ${displaySpName ? `<div style="font-size: 11px; font-weight: bold; margin-top: 2px;">Point de vente : ${displaySpName}</div>` : ''}
        </div>

        <div class="double-sep"></div>

        <!-- Ticket Info -->
        <div>
          ${isReprint ? `<div class="text-center font-bold" style="font-size: 13px; padding: 1px 0; border: 1px solid #000; margin-bottom: 3px;">*** DUPLICATA / RÉIMPRESSION ***</div>` : ''}
          <div style="display: flex; justify-content: space-between;">
            <span>TICKET N°:</span>
            <span class="font-bold">${invoice.number}</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 11.5px;">
            <span>Date: ${invoice.date}</span>
            <span>Heure: ${invoice.time || '10:00'}</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 11.5px;">
            <span>Caissier: ${invoice.userName}</span>
            <span>Rôle: ${invoice.userRole}</span>
          </div>
          ${invoice.customerName && invoice.customerName !== 'Client Comptant'
            ? `<div style="font-size: 11.5px; margin-top: 1px;">
                <span>Client: <b>${invoice.customerName}</b></span>
                ${invoice.customerPhone ? `<span style="font-size: 10.5px;"> (${invoice.customerPhone})</span>` : ''}
              </div>`
            : `<div style="font-size: 11.5px;">Client: Comptant</div>`}
        </div>

        <div class="sep"></div>

        <!-- Items Section -->
        ${
          is58mm
            ? `<div>${itemsHtml}</div>`
            : `
            <table>
              <thead>
                <tr style="border-bottom: 1px dashed #000; font-size: 11.5px;">
                  <th style="text-align: left; padding-bottom: 2px;">Désignation</th>
                  <th style="text-align: center; padding-bottom: 2px;">Qté</th>
                  <th style="text-align: right; padding-bottom: 2px;">P.U</th>
                  <th style="text-align: right; padding-bottom: 2px;">Total</th>
                </tr>
              </thead>
              <tbody style="font-size: 12px;">
                ${itemsHtml}
              </tbody>
            </table>
          `
        }

        <div class="sep"></div>

        <!-- Financial Totals -->
        <div style="font-size: ${fontSize};">
          ${
            discountTotal > 0
              ? `
              <div style="display: flex; justify-content: space-between; font-size: 11.5px;">
                <span>Sous-total brut:</span>
                <span>${formatFCFA(subTotalGross)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; font-size: 11.5px;">
                <span>Remise déduite:</span>
                <span>-${formatFCFA(discountTotal)}</span>
              </div>
            `
              : ''
          }
          
          <div style="display: flex; justify-content: space-between; font-size: ${is58mm ? '14px' : '16px'}; font-weight: 900; margin: 3px 0; padding: 2px 0; border-top: 1px solid #000; border-bottom: 1px solid #000;">
            <span>NET À PAYER:</span>
            <span>${formatFCFA(netDue)}</span>
          </div>

          <!-- Payment Details -->
          <div style="font-size: 11.5px; margin-top: 2px;">
            <div style="display: flex; justify-content: space-between;">
              <span>Règlement:</span>
              <span class="font-bold" style="text-transform: uppercase;">
                ${isCredit ? (amountPaid > 0 ? 'CRÉDIT (AVEC ACOMPTE)' : 'CRÉDIT TOTAL') : mainPaymentMethod}
              </span>
            </div>
            
            ${
              isCredit
                ? `
                <div style="border-top: 1px dashed #000; margin-top: 3px; padding-top: 3px;">
                  <div style="display: flex; justify-content: space-between; font-weight: bold;">
                    <span>Acompte versé:</span>
                    <span>${formatFCFA(amountPaid)}</span>
                  </div>
                  <div style="display: flex; justify-content: space-between; font-weight: bold; border-top: 1px solid #000; border-bottom: 1px solid #000; padding: 2px 0; margin: 2px 0;">
                    <span>Reste à payer (Dette):</span>
                    <span>${formatFCFA(remainingDue)}</span>
                  </div>
                  ${invoice.creditDueDate ? `<div style="font-size: 10.5px;">Échéance prévue: ${invoice.creditDueDate}</div>` : ''}
                </div>
              `
                : `
                ${
                  mainPaymentMethod === 'espèces'
                    ? `
                    <div style="display: flex; justify-content: space-between;">
                      <span>Espèces reçues :</span>
                      <span>${formatFCFA(amountReceived)}</span>
                    </div>
                    ${
                      changeDue > 0
                        ? `
                      <div style="display: flex; justify-content: space-between; font-weight: bold;">
                        <span>Monnaie rendue :</span>
                        <span>${formatFCFA(changeDue)}</span>
                      </div>
                      <div style="display: flex; justify-content: space-between; font-size: 10.5px; opacity: 0.85;">
                        <span>Net encaissé :</span>
                        <span>${formatFCFA(netDue)}</span>
                      </div>
                    `
                        : `
                      <div style="display: flex; justify-content: space-between; font-size: 10.5px; opacity: 0.85;">
                        <span>Compte exact :</span>
                        <span>${formatFCFA(netDue)}</span>
                      </div>
                    `
                    }
                  `
                    : `
                    <div style="display: flex; justify-content: space-between;">
                      <span>Montant réglé :</span>
                      <span>${formatFCFA(netDue)}</span>
                    </div>
                    ${
                      invoice.payments?.[0]?.reference
                        ? `
                      <div style="display: flex; justify-content: space-between; font-size: 10.5px;">
                        <span>Réf transaction :</span>
                        <span style="font-family: monospace;">${invoice.payments[0].reference}</span>
                      </div>
                    `
                        : ''
                    }
                  `
                }
              `
            }
          </div>
        </div>

        <div class="double-sep"></div>

        <!-- Footer Notice -->
        <div class="text-center" style="font-size: 10.5px; margin-top: 3px; line-height: 1.3;">
          <div>${config.footerMessage || settings.ticketFooterNotice || 'Merci de votre fidélité !'}</div>
          <div style="margin-top: 2px; font-size: 10px;">Les provendes de qualité supérieure certifiées</div>
          <div style="font-size: 9.5px; color: #444; margin-top: 2px;">SCOOPS BIR SAA POS v2.2 - Mode Hors-Ligne</div>
        </div>

        ${barcodeHtml}

        <!-- Feed paper space for cutter -->
        <div style="height: 18mm;"></div>
      </div>
    </body>
    </html>
  `;
};

/**
 * Executes receipt printing through an isolated DOM iframe (or native Tauri bridge)
 */
export const printReceipt = async (
  invoice: Invoice,
  settings: CompanySettings,
  config?: ReceiptPrinterConfig,
  isReprint = false,
  language: 'fr' | 'en' = 'fr'
): Promise<{ success: boolean; error?: string }> => {
  const activeConfig = config || getPrinterConfig();

  try {
    // Sound beep prompt if enabled
    if (activeConfig.soundBeepOnPrint && typeof window !== 'undefined' && (window as any).AudioContext) {
      try {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.frequency.value = 880;
        gain.gain.value = 0.1;
        osc.start();
        setTimeout(() => {
          osc.stop();
          audioCtx.close();
        }, 120);
      } catch {
        // Audio beep is non-blocking
      }
    }

    // Native Tauri print support (if desktop app wrapper is active)
    if (typeof window !== 'undefined' && (window as any).__TAURI__) {
      try {
        const { invoke } = (window as any).__TAURI__.core || (window as any).__TAURI__;
        if (invoke) {
          const rawHtml = buildThermalReceiptHtml(invoice, settings, activeConfig, isReprint, language);
          const result = await invoke('print_thermal_receipt', {
            html: rawHtml,
            printerName: activeConfig.printerName,
            width: activeConfig.paperWidth,
          });
          if (result && result.success !== false) {
            return { success: true };
          }
        }
      } catch (tauriErr) {
        console.warn('Native Tauri print error, falling back to spooler:', tauriErr);
      }
    }

    // Universal Isolated Print Spooler (Desktop & Web Offline-First)
    return new Promise((resolve) => {
      const htmlContent = buildThermalReceiptHtml(invoice, settings, activeConfig, isReprint, language);

      // Create an invisible iframe for printing to avoid interfering with current UI
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.top = '-9999px';
      iframe.style.left = '-9999px';
      iframe.style.width =
        activeConfig.paperWidth === '58mm'
          ? '58mm'
          : activeConfig.paperWidth === '80mm'
          ? '80mm'
          : '9.5in';
      iframe.style.height =
        activeConfig.paperWidth === 'envelope-10' ||
        (activeConfig.paperWidth as string) === 'envelope-dl' ||
        (activeConfig.paperWidth as string) === 'half-a4' ||
        !activeConfig.paperWidth
          ? '4.125in'
          : '100px';
      iframe.style.border = 'none';
      document.body.appendChild(iframe);

      const iframeDoc = iframe.contentWindow?.document;
      if (!iframeDoc) {
        document.body.removeChild(iframe);
        resolve({
          success: false,
          error: 'Impossible d\'initialiser le canal d\'impression du système.',
        });
        return;
      }

      iframeDoc.open();
      iframeDoc.write(htmlContent);
      iframeDoc.close();

      const executePrint = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();

          // Cleanup iframe after spooling
          setTimeout(() => {
            if (document.body.contains(iframe)) {
              document.body.removeChild(iframe);
            }
            resolve({ success: true });
          }, 1000);
        } catch (printErr: any) {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
          resolve({
            success: false,
            error: `Erreur du spooler d'impression : ${printErr?.message || 'Imprimante indisponible ou déconnectée.'}`,
          });
        }
      };

      // Trigger print reliably via timeout (does not depend on iframe.onload which can fail on document.write)
      setTimeout(executePrint, 250);
    });
  } catch (error: any) {
    return {
      success: false,
      error: error?.message || 'Erreur inconnue lors de l\'envoi vers l\'imprimante POS.',
    };
  }
};

/**
 * Prints a test receipt to verify thermal cutter, alignment and width
 */
export const printTestReceipt = async (
  settings: CompanySettings,
  config?: ReceiptPrinterConfig
): Promise<{ success: boolean; error?: string }> => {
  const activeConfig = config || getPrinterConfig();
  const testInvoice: Invoice = {
    id: 'test-inv',
    number: 'TEST-POS-000001',
    saleId: 'sale-test',
    date: new Date().toISOString().slice(0, 10),
    time: new Date().toTimeString().slice(0, 5),
    customerId: 'cst-0',
    customerName: 'Client Comptant (Test)',
    items: [
      {
        productId: 'prd-test-1',
        productCode: 'AF-FIN-VOL',
        productName: 'Aliment Finition Volailles 50kg',
        unit: 'sac',
        conversionFactor: 50,
        quantity: 2,
        quantityBaseUnit: 100,
        unitPrice: 18500,
        discountAmount: 0,
        netUnitPrice: 18500,
        totalNet: 37000,
        cmpAtSale: 310,
        costOfGoodsSold: 31000,
        grossMargin: 6000,
      },
      {
        productId: 'prd-test-2',
        productCode: 'CP-VIT-MIN',
        productName: 'Concentré Ponte 10%',
        unit: 'sac',
        conversionFactor: 25,
        quantity: 1,
        quantityBaseUnit: 25,
        unitPrice: 22000,
        discountAmount: 1000,
        netUnitPrice: 21000,
        totalNet: 21000,
        cmpAtSale: 750,
        costOfGoodsSold: 18750,
        grossMargin: 2250,
      },
    ],
    subtotalGross: 59000,
    totalDiscount: 1000,
    totalNet: 58000,
    totalCostOfGoodsSold: 49750,
    grossMargin: 8250,
    marginRateCost: 16.58,
    marginRateSales: 14.22,
    payments: [
      {
        id: 'pmt-test',
        invoiceId: 'FAC-TEST-001',
        invoiceNumber: 'FAC-TEST-001',
        date: new Date().toISOString().slice(0, 10),
        amount: 60000,
        method: 'espèces',
        userId: 'usr-dev',
        userName: 'Développeur Système',
      },
    ],
    amountPaid: 60000,
    remainingBalance: 0,
    status: 'payée',
    userId: 'usr-1',
    userName: 'Caissier Principal',
    userRole: 'caissier',
    isCredit: false,
    salesPointId: 'pos-1',
    salesPointName: 'Point de Vente Test (Bafoussam)',
  };

  return printReceipt(testInvoice, settings, activeConfig, false);
};
