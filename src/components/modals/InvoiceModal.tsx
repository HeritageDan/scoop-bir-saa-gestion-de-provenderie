import React, { useState } from 'react';
import {
  X,
  Printer,
  FileText,
  Receipt,
  RotateCcw,
  CheckCircle,
  AlertCircle,
  CreditCard,
  Building,
  Phone,
  Mail,
  Calendar,
  Clock,
  UserCheck,
  Edit,
} from 'lucide-react';
import { Invoice } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatFCFA, formatDate, formatDateTime, formatUnit } from '../../utils/formatters';
import { ReceiptPrintModal } from '../receipts/ReceiptPrintModal';
import { getPrinterConfig, resolveReceiptFontCss } from '../../services/receiptPrinterService';
import { DEFAULT_APP_LOGO } from '../../config/defaultLogo';

interface InvoiceModalProps {
  invoice: Invoice | null;
  onClose: () => void;
  onOpenPaymentModal?: (invoice: Invoice) => void;
  onEditInvoice?: (invoice: Invoice) => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  invoice: rawInvoice,
  onClose,
  onOpenPaymentModal,
  onEditInvoice,
}) => {
  const { invoices, settings, salesPoints, currentUser, cancelInvoiceWithCreditNote, theme, language } = useApp();
  const [printFormat, setPrintFormat] = useState<'a4' | 'ticket'>('a4');
  const [showReceiptThermalModal, setShowReceiptThermalModal] = useState(false);
  const [showCancelPrompt, setShowCancelPrompt] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  const invoice = rawInvoice ? (invoices.find(i => i.id === rawInvoice.id) || rawInvoice) : null;
  if (!invoice) return null;

  const matchedSp = salesPoints.find(sp => sp.id === invoice.salesPointId);
  const printerCfg = getPrinterConfig();
  const ticketFontScale = Math.max(0.45, Math.min(2.0, (printerCfg.fontSize || 18) / 18));
  const ticketPx = (base: number) => `${Math.max(7, Math.round(base * ticketFontScale * 10) / 10)}px`;
  const ticketFontCss = resolveReceiptFontCss(printerCfg.fontFamily);
  const ticketDynamicCss = `
    #printable-invoice-ticket,
    #printable-invoice-ticket *:not(svg):not(path) {
      font-family: ${ticketFontCss} !important;
    }
    ${ticketFontScale !== 1 ? `
    #printable-invoice-ticket { font-size: ${ticketPx(19)} !important; }
    ${[9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 26, 28]
      .map((s) => `#printable-invoice-ticket .text-\\[${s}px\\] { font-size: ${ticketPx(s)} !important; }`)
      .join('\n    ')}
    #printable-invoice-ticket .text-xs { font-size: ${ticketPx(12)} !important; }
    #printable-invoice-ticket .text-sm { font-size: ${ticketPx(14)} !important; }
    #printable-invoice-ticket .text-base { font-size: ${ticketPx(16)} !important; }
    #printable-invoice-ticket .text-lg { font-size: ${ticketPx(18)} !important; }
    #printable-invoice-ticket .text-xl { font-size: ${ticketPx(20)} !important; }
    #printable-invoice-ticket .text-2xl { font-size: ${ticketPx(24)} !important; }
    ` : ''}
  `;
  const displaySalesPointName = matchedSp?.name || (salesPoints.length === 1 ? salesPoints[0].name : invoice.salesPointName);
  const companyFullAddress = [settings.address, settings.city, settings.country].filter(Boolean).join(', ');

  const handlePrint = () => {
    window.print();
  };

  const handleCancelInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    setCancelError('');
    if (!cancelReason.trim()) {
      setCancelError(language === 'fr' ? 'Un motif d\'annulation est obligatoire.' : 'A cancellation reason is required.');
      return;
    }

    const res = cancelInvoiceWithCreditNote(invoice.id, cancelReason);
    if (!res.success) {
      setCancelError(res.error || (language === 'fr' ? 'Erreur lors de l\'annulation' : 'Error cancelling invoice'));
    } else {
      setShowCancelPrompt(false);
      onClose();
    }
  };

  const canCancel =
    (currentUser.role === 'responsable' || currentUser.role === 'administrateur' || currentUser.role === 'developpeur') &&
    invoice.status !== 'annulée';

  const canEdit =
    currentUser.role !== 'magasinier' &&
    invoice.status !== 'annulée';

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      {/* Modal Container */}
      <div
        className={`w-full ${printFormat === 'ticket' ? 'max-w-5xl' : 'max-w-4xl'} rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden border animate-in fade-in zoom-in-95 duration-150 ${
          theme === 'dark' ? 'bg-slate-900 border-slate-700' : 'bg-stone-50 border-stone-200'
        }`}
        onClick={e => e.stopPropagation()}
      >
        {/* Top Control Bar */}
        <div className={`border-b px-4 py-3 flex items-center justify-between gap-3 shrink-0 print:hidden ${
          theme === 'dark' ? 'bg-slate-800/90 border-slate-700' : 'bg-stone-100 border-stone-200'
        }`}>
          <div className="flex items-center gap-2">
            <span className={`font-semibold text-sm sm:text-base flex items-center gap-2 ${
              theme === 'dark' ? 'text-white' : 'text-slate-900'
            }`}>
              <FileText className="w-4 h-4 text-emerald-500" />
              {language === 'fr' ? 'Facture N°' : 'Invoice #'} {invoice.number}
            </span>
            <span
              className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${
                invoice.status === 'payée'
                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                  : invoice.status === 'partielle'
                  ? 'bg-amber-500/10 text-amber-500 border-amber-500/30'
                  : invoice.status === 'crédit'
                  ? 'bg-rose-500/10 text-rose-500 border-rose-500/30'
                  : 'bg-slate-500/10 text-slate-400 line-through border-slate-500/30'
              }`}
            >
              {invoice.status === 'partielle'
                ? (language === 'fr' ? 'Solde Partiel' : 'Partially Paid')
                : invoice.status === 'payée'
                ? (language === 'fr' ? 'Réglée' : 'Paid')
                : invoice.status === 'crédit'
                ? (language === 'fr' ? 'À Crédit' : 'Credit')
                : (language === 'fr' ? 'Annulée (Avoir)' : 'Cancelled (Credit Note)')}
            </span>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            {/* Format toggle: A4 vs Ticket */}
            <div className={`flex items-center p-1 rounded-lg border text-xs ${
              theme === 'dark' ? 'bg-slate-700/60 border-slate-600' : 'bg-stone-200 border-stone-300'
            }`}>
              <button
                type="button"
                onClick={() => setPrintFormat('a4')}
                className={`px-2.5 py-1 rounded font-medium transition cursor-pointer ${
                  printFormat === 'a4'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : theme === 'dark' ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Format A4
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('ticket')}
                className={`px-2.5 py-1 rounded font-medium transition cursor-pointer ${
                  printFormat === 'ticket'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : theme === 'dark' ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {language === 'fr' ? 'Ticket Env #10' : 'Env #10 Receipt'}
              </button>
            </div>

            <button
              onClick={handlePrint}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{language === 'fr' ? 'Imprimer' : 'Print'}</span>
            </button>

            <button
              onClick={() => setShowReceiptThermalModal(true)}
              className="bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow transition cursor-pointer border border-slate-700"
              title={language === 'fr' ? 'Aperçu & impression Ticket POS (Enveloppe #10 / 80 / 58 mm)' : 'Preview & print POS Receipt (Envelope #10 / 80 / 58 mm)'}
            >
              <Receipt className="w-3.5 h-3.5 text-emerald-400" />
              <span>{language === 'fr' ? 'Ticket POS' : 'POS Ticket'}</span>
            </button>

            {invoice.remainingBalance > 0 && invoice.status !== 'annulée' && onOpenPaymentModal && (
              <button
                onClick={() => {
                  onClose();
                  onOpenPaymentModal(invoice);
                }}
                className="bg-amber-600 hover:bg-amber-500 text-white px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow transition cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>{language === 'fr' ? 'Régler Solde' : 'Pay Balance'}</span>
              </button>
            )}

            {canEdit && onEditInvoice && (
              <button
                type="button"
                onClick={() => onEditInvoice(invoice)}
                className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-500 border border-amber-500/30 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                title={language === 'fr' ? 'Modifier cette facture en caisse POS' : 'Edit this invoice in POS checkout'}
              >
                <Edit className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{language === 'fr' ? 'Modifier' : 'Edit'}</span>
              </button>
            )}

            {canCancel && (
              <button
                onClick={() => setShowCancelPrompt(true)}
                className="bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/30 px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
                title={language === 'fr' ? "Générer un avoir et réintégrer le stock" : "Generate credit note & restock"}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{language === 'fr' ? 'Annuler / Avoir' : 'Cancel / Credit Note'}</span>
              </button>
            )}

            <button
              onClick={onClose}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                theme === 'dark' ? 'text-slate-400 hover:text-white hover:bg-slate-700' : 'text-slate-500 hover:text-slate-900 hover:bg-stone-200'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Cancellation Prompt Modal overlay */}
        {showCancelPrompt && (
          <div className="p-4 bg-rose-500/10 border-b border-rose-500/30 text-rose-600 flex flex-col gap-3">
            <div className="flex items-center gap-2 font-semibold text-sm text-rose-600">
              <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
              <span>
                {language === 'fr'
                  ? `Confirmation d'annulation de la facture ${invoice.number} (Émission d'un Avoir)`
                  : `Confirm cancellation of invoice ${invoice.number} (Credit note issuance)`}
              </span>
            </div>
            <p className="text-xs text-rose-600">
              {language === 'fr'
                ? "Conformément à la règle de non-destructivité des transactions (Section 10), la facture sera conservée, un avoir officiel sera numéroté, et les marchandises seront automatiquement réintégrées au stock avec un mouvement tracé dans l'audit."
                : "Per non-destructive accounting standards, the invoice will be retained, an official credit note numbered, and goods returned to stock with tracked audit trail."}
            </p>
            {cancelError && (
              <div className="text-xs bg-rose-50 border border-rose-200 p-2 rounded text-rose-700">
                {cancelError}
              </div>
            )}
            <form onSubmit={handleCancelInvoice} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={cancelReason}
                onChange={e => setCancelReason(e.target.value)}
                placeholder={language === 'fr' ? "Motif obligatoire de l'annulation (ex: erreur saisie, désistement client...)" : "Mandatory cancellation reason (e.g. data error, return)..."}
                className={`flex-1 border border-rose-300 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-rose-500 ${
                  theme === 'dark' ? 'bg-slate-900 text-white placeholder-slate-400' : 'bg-white text-slate-850 placeholder-slate-400'
                }`}
                required
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="bg-rose-600 hover:bg-rose-500 text-white font-semibold px-3 py-1.5 rounded-lg text-xs transition cursor-pointer shadow-xs"
                >
                  {language === 'fr' ? 'Confirmer Annulation & Créer Avoir' : 'Confirm Cancellation & Issue Credit Note'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCancelPrompt(false)}
                  className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer transition ${
                    theme === 'dark' ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-stone-200 hover:bg-stone-300 text-slate-700'
                  }`}
                >
                  {language === 'fr' ? 'Fermer' : 'Close'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Document Body */}
        <div className={`flex-1 overflow-y-auto p-4 sm:p-6 flex justify-center ${
          theme === 'dark' ? 'bg-slate-950/50' : 'bg-stone-200/50'
        }`}>
          {/* FORMAT A4 */}
          {printFormat === 'a4' && (
            <div
              id="printable-invoice-a4"
              className="w-full max-w-3xl bg-white text-slate-900 p-6 sm:p-8 rounded-xl shadow-md border border-slate-200 print:shadow-none print:border-none print:m-0 print:p-4 text-xs font-sans"
            >
              {/* Status Watermark for Cancelled */}
              {invoice.status === 'annulée' && (
                <div className="mb-4 bg-rose-50 border border-rose-300 text-rose-800 p-3 rounded-lg flex items-center justify-between">
                  <div className="font-bold flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-rose-600" />
                    <span>{language === 'fr' ? 'FACTURE ANNULÉE PAR AVOIR N°' : 'INVOICE CANCELLED BY CREDIT NOTE #'} {invoice.creditNoteNumber || 'EN COURS'}</span>
                  </div>
                  <div className="text-[11px]">
                    {language === 'fr' ? 'Motif :' : 'Reason:'} {invoice.cancellationReason} ({language === 'fr' ? 'par' : 'by'} {invoice.cancelledBy})
                  </div>
                </div>
              )}

              {/* Company Header */}
              <div className="flex justify-between items-start border-b border-slate-300 pb-5 mb-5">
                <div className="flex items-start gap-3">
                  <img
                    src={settings.logoUrl || DEFAULT_APP_LOGO}
                    alt={settings.name}
                    className="w-16 h-16 object-contain rounded border border-slate-300 p-1 bg-white shrink-0"
                  />
                  <div>
                    <h1 className="text-xl font-black text-slate-900 uppercase tracking-tight">
                      {settings.name}
                    </h1>
                    <p className="text-slate-600 text-[11px] font-medium">{settings.legalStatus}</p>
                    <p className="text-slate-600 text-[11px] mt-1">{companyFullAddress}</p>
                    <p className="text-slate-600 text-[11px]">
                      {language === 'fr' ? 'Tél :' : 'Tel:'} {settings.phone1} {settings.phone2 ? `/ ${settings.phone2}` : ''}
                    </p>
                    <p className="text-slate-600 text-[11px]">Email : {settings.email}</p>
                    <div className="mt-2 text-[10px] text-slate-500 font-mono">
                      NIF: {settings.taxId} | RCCM: {settings.tradeRegisterNumber}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="inline-block bg-slate-900 text-white px-3 py-1 rounded text-sm font-bold tracking-wider mb-2">
                    {language === 'fr' ? 'FACTURE' : 'INVOICE'}
                  </div>
                  <div className="text-base font-extrabold text-slate-900">{invoice.number}</div>
                  <div className="text-slate-600 text-[11px] mt-1">
                    Date : <span className="font-semibold text-slate-800">{formatDate(invoice.date)}</span> {language === 'fr' ? 'à' : 'at'} {invoice.time}
                  </div>
                  <div className="text-slate-600 text-[11px]">
                    {language === 'fr' ? 'Caissier :' : 'Cashier:'} <span className="font-semibold text-slate-800">{invoice.userName}</span>
                  </div>
                  {displaySalesPointName && (
                    <div className="text-emerald-700 text-[11px] font-semibold">
                      {language === 'fr' ? 'Point de vente :' : 'Sales Point:'} {displaySalesPointName}
                    </div>
                  )}
                </div>
              </div>

              {/* Customer Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 mb-5 flex justify-between items-start">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    {language === 'fr' ? 'Facturé à :' : 'Billed to:'}
                  </span>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{invoice.customerName}</div>
                  {invoice.customerPhone && (
                    <div className="text-slate-600 text-[11px] mt-0.5">{language === 'fr' ? 'Tél :' : 'Tel:'} {invoice.customerPhone}</div>
                  )}
                </div>
                <div className="text-right text-[11px]">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    {language === 'fr' ? 'Modalité de règlement :' : 'Payment Terms:'}
                  </span>
                  <div className="font-semibold text-slate-800 capitalize mt-0.5">
                    {invoice.payments && invoice.payments.length > 0
                      ? invoice.payments.map(p => p.method).join(', ')
                      : invoice.isCredit
                      ? (language === 'fr' ? 'Crédit client' : 'Customer credit')
                      : (language === 'fr' ? 'Comptant' : 'Cash')}
                  </div>
                  {invoice.isCredit && invoice.creditDueDate && (
                    <div className="text-rose-600 font-semibold text-[10px] mt-0.5">
                      {language === 'fr' ? 'Échéance :' : 'Due date:'} {formatDate(invoice.creditDueDate)}
                    </div>
                  )}
                </div>
              </div>

              {/* Items Table */}
              <table className="w-full text-left border-collapse mb-5">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-100 text-[10px] uppercase font-bold text-slate-700">
                    <th className="py-2 px-2">{language === 'fr' ? 'Réf.' : 'Ref.'}</th>
                    <th className="py-2 px-2">{language === 'fr' ? 'Désignation' : 'Description'}</th>
                    <th className="py-2 px-2 text-right">{language === 'fr' ? 'Qté' : 'Qty'}</th>
                    <th className="py-2 px-2 text-center">{language === 'fr' ? 'Unité' : 'Unit'}</th>
                    <th className="py-2 px-2 text-right">{language === 'fr' ? 'Prix Unitaire' : 'Unit Price'}</th>
                    <th className="py-2 px-2 text-right">{language === 'fr' ? 'Remise' : 'Discount'}</th>
                    <th className="py-2 px-2 text-right">{language === 'fr' ? 'Total Net' : 'Net Total'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-[11px]">
                  {invoice.items.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-2 px-2 font-mono text-slate-500 text-[10px]">
                        {item.productCode}
                      </td>
                      <td className="py-2 px-2 font-medium text-slate-900">{item.productName}</td>
                      <td className="py-2 px-2 text-right font-semibold">{item.quantity}</td>
                      <td className="py-2 px-2 text-center text-slate-600">{item.unit}</td>
                      <td className="py-2 px-2 text-right">{item.unitPrice.toLocaleString('fr-FR')} FCFA</td>
                      <td className="py-2 px-2 text-right text-slate-600">
                        {item.discountAmount > 0
                          ? `-${item.discountAmount.toLocaleString('fr-FR')} FCFA`
                          : '-'}
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-slate-900">
                        {item.totalNet.toLocaleString('fr-FR')} FCFA
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Financial Totals */}
              <div className="flex justify-between items-start border-t border-slate-300 pt-4 mb-6">
                <div className="max-w-xs text-[11px] text-slate-500">
                  {invoice.discountDetails && (
                    <div className="bg-amber-50 border border-amber-200 p-2 rounded mb-2 text-amber-900 text-[10px]">
                      <span className="font-bold">{language === 'fr' ? 'Remise accordée :' : 'Discount granted:'}</span> {invoice.discountDetails.value}
                      {invoice.discountDetails.type === 'pourcentage' ? '%' : ' FCFA'} {language === 'fr' ? 'autorisée par' : 'authorized by'}{' '}
                      {invoice.discountDetails.authorName} ({invoice.discountDetails.reason})
                    </div>
                  )}
                  {invoice.notes && (
                    <div className="italic text-slate-600">Note : {invoice.notes}</div>
                  )}
                </div>

                <div className="w-64 space-y-1.5 text-[11px]">
                  <div className="flex justify-between text-slate-600">
                    <span>{language === 'fr' ? 'Sous-total brut :' : 'Gross subtotal:'}</span>
                    <span className="font-semibold text-slate-800">
                      {invoice.subtotalGross.toLocaleString('fr-FR')} FCFA
                    </span>
                  </div>

                  {invoice.totalDiscount > 0 && (
                    <div className="flex justify-between text-amber-700">
                      <span>{language === 'fr' ? 'Remise totale :' : 'Total discount:'}</span>
                      <span className="font-bold">
                        -{invoice.totalDiscount.toLocaleString('fr-FR')} FCFA
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between text-sm font-extrabold text-slate-900 border-t border-slate-300 pt-1.5">
                    <span>{language === 'fr' ? 'NET À PAYER :' : 'NET DUE:'}</span>
                    <span className="text-emerald-700">{formatFCFA(invoice.totalNet)}</span>
                  </div>

                  <div className="flex justify-between text-slate-700 pt-1">
                    <span>{language === 'fr' ? 'Montant Encaissé :' : 'Amount Paid:'}</span>
                    <span className="font-bold text-slate-900">
                      {formatFCFA(invoice.amountPaid)}
                    </span>
                  </div>

                  <div className="flex justify-between text-slate-900 font-bold border-t border-slate-200 pt-1">
                    <span>{language === 'fr' ? 'Reste à payer (Solde) :' : 'Balance Due:'}</span>
                    <span
                      className={
                        invoice.remainingBalance > 0 ? 'text-rose-600 font-black' : 'text-slate-600'
                      }
                    >
                      {formatFCFA(invoice.remainingBalance)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payments History on Invoice */}
              {invoice.payments && invoice.payments.length > 0 && (
                <div className="mb-6 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                    {language === 'fr' ? 'Règlements enregistrés :' : 'Recorded payments:'}
                  </div>
                  <div className="space-y-1">
                    {invoice.payments.map((p, i) => (
                      <div key={i} className="flex justify-between text-[11px] text-slate-700">
                        <span>
                          {p.date} · <span className="capitalize font-medium">{p.method}</span> (Réf:{' '}
                          {p.reference || 'N/A'})
                        </span>
                        <span className="font-semibold">{formatFCFA(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer Notice & Signatures */}
              <div className="pt-6 border-t border-slate-200 flex justify-between items-end text-[10px] text-slate-500">
                <div className="max-w-md">
                  <p>{settings.invoiceFooterNotice}</p>
                  <p className="mt-1">
                    {language === 'fr'
                      ? `Système Provenda OS • Règlements par chèque ou virement à l'ordre de `
                      : `Provenda OS System • Cheque or transfer payable to `}
                    <span className="font-semibold text-slate-700">{settings.name}</span>.
                  </p>
                </div>
                <div className="text-center w-36">
                  <div className="text-slate-400 mb-8">{language === 'fr' ? 'Cachet & Signature' : 'Stamp & Signature'}</div>
                  <div className="border-t border-slate-300 pt-1 font-semibold text-slate-700">
                    {language === 'fr' ? 'Pour la Direction' : 'Management'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* FORMAT TICKET ENVELOPPE #10 (9.5" x 4.125" ≈ 241mm x 105mm) — Configurable Font Scale */}
          <style>{ticketDynamicCss}</style>
          {printFormat === 'ticket' && (
            <div
              id="printable-invoice-ticket"
              className="w-full max-w-[912px] min-h-[396px] bg-white text-slate-900 p-4 rounded-lg shadow-md border border-slate-300 font-sans text-[19px] leading-tight flex flex-col justify-between print:shadow-none print:m-0"
              style={{
                fontFamily: ticketFontCss,
                fontSize: ticketPx(19),
              }}
            >
              <div>
                {/* Header */}
                <div className="flex flex-col sm:flex-row justify-between items-start gap-3 border-b-2 border-slate-900 pb-2 mb-2">
                  <div className="flex items-start gap-2.5 flex-1 min-w-0">
                    <img
                      src={settings.logoUrl || DEFAULT_APP_LOGO}
                      alt={settings.name}
                      className="w-14 h-14 object-contain rounded border border-slate-300 p-0.5 bg-white shrink-0"
                    />
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-black text-[24px] leading-none uppercase text-emerald-800">
                        {settings.name}
                        {settings.legalStatus && <span className="text-[16px] font-bold text-slate-600 normal-case"> · {settings.legalStatus}</span>}
                      </div>
                      {companyFullAddress && <div className="text-[16px] text-slate-700 leading-snug">{companyFullAddress}</div>}
                      <div className="text-[16px] text-slate-600 leading-snug">
                        {language === 'fr' ? 'Tél :' : 'Tel:'} {settings.phone1} {settings.phone2 ? `/ ${settings.phone2}` : ''} · NIF: {settings.taxId} | RCCM: {settings.tradeRegisterNumber}
                      </div>
                      {displaySalesPointName && (
                        <div className="text-[16px] font-bold text-emerald-800 leading-snug">
                          {language === 'fr' ? 'Point de vente :' : 'Sales Point:'} {displaySalesPointName}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="min-w-[345px] text-right space-y-1 shrink-0">
                    <div className="flex items-center justify-end gap-2">
                      <span className="inline-block bg-slate-900 text-white px-2 py-0.5 rounded text-[15px] font-extrabold tracking-wider">
                        {language === 'fr' ? 'TICKET' : 'RECEIPT'}
                      </span>
                      <span className="text-[21px] font-black font-mono">N° {invoice.number}</span>
                    </div>
                    <div className="text-[16px] text-slate-700">
                      <b>{formatDate(invoice.date)}</b> {invoice.time} · {language === 'fr' ? 'Caissier :' : 'Cashier:'} <b>{invoice.userName}</b>
                    </div>
                    <div className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded text-left text-[17px]">
                      <span className="text-slate-500 font-bold">{language === 'fr' ? 'CLIENT :' : 'CUSTOMER:'}</span>{' '}
                      <b>{invoice.customerName}</b>
                      {invoice.customerPhone && <span className="text-slate-600 text-[15px]"> ({invoice.customerPhone})</span>}
                    </div>
                  </div>
                </div>

                {/* Items Table */}
                <table className="w-full border-collapse text-[18px]">
                  <thead>
                    <tr className="bg-slate-100 border-y border-slate-400 text-[17px] uppercase text-slate-700">
                      <th className="py-1 px-1.5 text-left w-8">#</th>
                      <th className="py-1 px-1.5 text-left">{language === 'fr' ? 'Désignation' : 'Description'}</th>
                      <th className="py-1 px-1.5 text-center">{language === 'fr' ? 'Qté' : 'Qty'}</th>
                      <th className="py-1 px-1.5 text-right">{language === 'fr' ? 'P.U' : 'U.P'}</th>
                      <th className="py-1 px-1.5 text-right">{language === 'fr' ? 'Total Net' : 'Net Total'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {invoice.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-1 px-1.5 font-mono text-slate-500 text-[17px]">{idx + 1}</td>
                        <td className="py-1 px-1.5 font-semibold">
                          {item.productName}
                          {item.discountAmount > 0 && (
                            <span className="ml-1.5 text-[16px] font-normal text-amber-700">
                              ({language === 'fr' ? 'Rem' : 'Disc'}: -{formatFCFA(item.discountAmount)})
                            </span>
                          )}
                        </td>
                        <td className="py-1 px-1.5 text-center font-bold whitespace-nowrap">
                          {item.quantity} {formatUnit(item.unit, language)}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono text-[17px] whitespace-nowrap">
                          {formatFCFA(item.unitPrice)}
                        </td>
                        <td className="py-1 px-1.5 text-right font-mono font-bold whitespace-nowrap">
                          {formatFCFA(item.totalNet)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Footer & Totals */}
              <div className="border-t-2 border-slate-900 pt-2 mt-2 flex flex-col sm:flex-row justify-between items-stretch sm:items-end gap-3">
                <div className="flex-1 text-[16px] text-slate-600 space-y-1 min-w-0">
                  <p>{settings.ticketFooterNotice}</p>
                  <p>{language === 'fr' ? 'Merci pour votre confiance !' : 'Thank you for your business!'}</p>
                  <div className="text-[14px] text-slate-400">PROVENDA OS • V2.2 (Enveloppe #10 · 9.5"×4.125")</div>
                </div>

                <div className="min-w-[395px] border border-slate-300 rounded-md p-2.5 bg-slate-50 space-y-1 text-[18px] shrink-0">
                  {invoice.totalDiscount > 0 && (
                    <>
                      <div className="flex justify-between gap-2 text-slate-600">
                        <span>{language === 'fr' ? 'BRUT :' : 'GROSS:'}</span>
                        <span className="font-mono whitespace-nowrap">{formatFCFA(invoice.subtotalGross)}</span>
                      </div>
                      <div className="flex justify-between gap-2 font-bold text-amber-700">
                        <span>{language === 'fr' ? 'REMISE :' : 'DISCOUNT:'}</span>
                        <span className="font-mono whitespace-nowrap">-{formatFCFA(invoice.totalDiscount)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between gap-2 font-black text-[21px] py-1 border-y-2 border-slate-900">
                    <span>{language === 'fr' ? 'TOTAL NET :' : 'NET DUE:'}</span>
                    <span className="font-mono whitespace-nowrap">{formatFCFA(invoice.totalNet)}</span>
                  </div>
                  {invoice.amountReceived !== undefined && invoice.amountReceived > 0 && (
                    <div className="flex justify-between">
                      <span>{language === 'fr' ? 'ESPÈCES REÇUES :' : 'CASH RECEIVED:'}</span>
                      <span className="font-mono font-bold">{formatFCFA(invoice.amountReceived)}</span>
                    </div>
                  )}
                  {invoice.changeGiven !== undefined && invoice.changeGiven > 0 && (
                    <div className="flex justify-between font-bold text-emerald-700">
                      <span>{language === 'fr' ? 'MONNAIE RENDUE :' : 'CHANGE GIVEN:'}</span>
                      <span className="font-mono">{formatFCFA(invoice.changeGiven)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{language === 'fr' ? 'PAYÉ :' : 'PAID:'}</span>
                    <span className="font-mono font-bold">{formatFCFA(invoice.amountPaid)}</span>
                  </div>
                  {invoice.remainingBalance > 0 && (
                    <div className="flex justify-between font-bold text-rose-700">
                      <span>{language === 'fr' ? 'SOLDE DÛ :' : 'BALANCE DUE:'}</span>
                      <span className="font-mono">{formatFCFA(invoice.remainingBalance)}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Envelope DL / Thermal POS Receipt Modal */}
      {showReceiptThermalModal && (
        <ReceiptPrintModal
          invoice={invoice}
          onClose={() => setShowReceiptThermalModal(false)}
          isReprint={true}
        />
      )}

      {printFormat === 'ticket' && (
        <style>{`
          @media print {
            @page {
              size: 9.5in 4.125in;
              margin: 3mm 4mm;
            }
            body * {
              visibility: hidden !important;
            }
            #printable-invoice-ticket, #printable-invoice-ticket * {
              visibility: visible !important;
            }
            #printable-invoice-ticket {
              position: fixed !important;
              left: 0 !important;
              top: 0 !important;
              width: 232mm !important;
              max-width: 232mm !important;
              min-height: 97mm !important;
              margin: 0 !important;
              padding: 2.5mm 4mm !important;
            }
          }
        `}</style>
      )}
    </div>
  );
};
