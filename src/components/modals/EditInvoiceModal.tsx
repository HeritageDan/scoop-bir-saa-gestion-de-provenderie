import React, { useState, useMemo } from 'react';
import {
  X,
  Edit,
  Plus,
  Minus,
  Trash2,
  AlertTriangle,
  Check,
  User,
  Calendar,
  Clock,
  Building2,
  Banknote,
  Smartphone,
  CreditCard,
  Package,
} from 'lucide-react';
import { Invoice, PaymentMethod, UnitType } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatFCFA, formatUnit } from '../../utils/formatters';

interface EditInvoiceModalProps {
  invoice: Invoice | null;
  onClose: () => void;
  onSaved?: (updatedInvoice: Invoice) => void;
}

interface EditableLineItem {
  lineKey: string;
  productId: string;
  productCode: string;
  productName: string;
  saleMode: 'gros' | 'detail';
  unit: UnitType;
  conversionFactor: number;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  cmpAtSale: number;
}

export const EditInvoiceModal: React.FC<EditInvoiceModalProps> = ({
  invoice,
  onClose,
  onSaved,
}) => {
  const {
    products,
    customers,
    salesPoints,
    currentUser,
    settings,
    updateInvoice,
    theme,
    language,
  } = useApp();

  if (!invoice) return null;

  const [customerId, setCustomerId] = useState(invoice.customerId);
  const [date, setDate] = useState(invoice.date);
  const [time, setTime] = useState(invoice.time || '10:00');
  const [salesPointId, setSalesPointId] = useState(invoice.salesPointId || salesPoints[0]?.id || 'pos-1');
  const [notes, setNotes] = useState(invoice.notes || '');
  const [editReason, setEditReason] = useState('');

  const [items, setItems] = useState<EditableLineItem[]>(() =>
    invoice.items.map((it, idx) => ({
      lineKey: `${it.productId}_${it.saleMode || 'gros'}_${idx}`,
      productId: it.productId,
      productCode: it.productCode,
      productName: it.productName,
      saleMode: it.saleMode || (it.conversionFactor === 1 ? 'detail' : 'gros'),
      unit: it.unit,
      conversionFactor: it.conversionFactor || 1,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      discountAmount: it.discountAmount || 0,
      cmpAtSale: it.cmpAtSale,
    }))
  );
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});

  // Quick Add Product State
  const activeProducts = useMemo(() => products.filter(p => p.status === 'actif'), [products]);
  const [addProdId, setAddProdId] = useState<string>(activeProducts[0]?.id || '');
  const [addMode, setAddMode] = useState<'gros' | 'detail'>('gros');

  // Payment State
  const initialMethod: PaymentMethod =
    invoice.payments?.[0]?.method || (invoice.isCredit ? 'crédit client' : 'espèces');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(initialMethod);
  const [autoSyncPayment, setAutoSyncPayment] = useState<boolean>(
    invoice.remainingBalance === 0 && !invoice.isCredit
  );
  const [amountReceived, setAmountReceived] = useState<number>(
    invoice.amountReceived ?? invoice.amountPaid ?? invoice.totalNet
  );
  const [paymentReference, setPaymentReference] = useState<string>(
    invoice.payments?.[0]?.reference || ''
  );
  const [creditDueDate, setCreditDueDate] = useState<string>(
    invoice.creditDueDate || new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  );
  const [errorMsg, setErrorMsg] = useState('');

  // Old base quantities allocated to this invoice (used to show true max available stock per product)
  const oldBaseByProduct = useMemo(() => {
    const map: Record<string, number> = {};
    for (const oi of invoice.items) {
      map[oi.productId] = Math.round(((map[oi.productId] || 0) + oi.quantityBaseUnit) * 1000) / 1000;
    }
    return map;
  }, [invoice.items]);

  const subtotalGross = items.reduce((s, it) => s + Math.round(it.quantity * it.unitPrice), 0);
  const totalDiscount = items.reduce(
    (s, it) => s + Math.min(Math.round(it.quantity * it.unitPrice), Math.max(0, Math.round(it.discountAmount || 0))),
    0
  );
  const totalNet = Math.max(0, subtotalGross - totalDiscount);

  const effectiveAmountReceived = autoSyncPayment && paymentMethod !== 'crédit client' ? totalNet : amountReceived;
  const isCash = paymentMethod === 'espèces';
  const isCreditMode = paymentMethod === 'crédit client';

  const effectivePaid = isCash
    ? Math.min(Math.max(0, effectiveAmountReceived), totalNet)
    : isCreditMode
    ? Math.min(Math.max(0, effectiveAmountReceived), totalNet)
    : Math.min(effectiveAmountReceived > 0 ? effectiveAmountReceived : totalNet, totalNet);

  const changeDue = isCash && effectiveAmountReceived > totalNet ? effectiveAmountReceived - totalNet : 0;
  const remainingBalance = Math.max(0, totalNet - effectivePaid);

  const handleUpdateLine = (lineKey: string, patch: Partial<EditableLineItem>) => {
    setErrorMsg('');
    setItems(prev =>
      prev.map(it => {
        if (it.lineKey !== lineKey) return it;
        const next = { ...it, ...patch };
        if (patch.quantity !== undefined) {
          next.quantity = Math.round(Math.max(0, patch.quantity) * 100) / 100;
        }
        return next;
      })
    );
  };

  const handleToggleLineMode = (lineKey: string, mode: 'gros' | 'detail') => {
    setItems(prev =>
      prev.map(it => {
        if (it.lineKey !== lineKey) return it;
        const prod = products.find(p => p.id === it.productId);
        if (!prod) return it;
        const factor = mode === 'detail' ? 1 : (prod.conversionFactor || 1);
        const unit = mode === 'detail' ? prod.baseUnit : prod.saleUnit;
        const unitPrice =
          mode === 'detail'
            ? prod.detailPrice || Math.round(prod.salePrice / (prod.conversionFactor || 1))
            : prod.salePrice;
        return {
          ...it,
          saleMode: mode,
          unit,
          conversionFactor: factor,
          unitPrice,
        };
      })
    );
  };

  const handleRemoveLine = (lineKey: string) => {
    setErrorMsg('');
    if (items.length <= 1) {
      setErrorMsg(
        language === 'fr'
          ? 'La facture doit conserver au moins un article. Utilisez « Annuler / Avoir » pour annuler toute la facture.'
          : 'An invoice must have at least one item. Use Cancel / Credit Note to void the whole invoice.'
      );
      return;
    }
    setItems(prev => prev.filter(it => it.lineKey !== lineKey));
  };

  const handleAddLine = () => {
    setErrorMsg('');
    const prod = products.find(p => p.id === addProdId);
    if (!prod) return;
    const mode = prod.allowDetailSale ? addMode : 'gros';
    const factor = mode === 'detail' ? 1 : (prod.conversionFactor || 1);
    const unit = mode === 'detail' ? prod.baseUnit : prod.saleUnit;
    const unitPrice =
      mode === 'detail'
        ? prod.detailPrice || Math.round(prod.salePrice / (prod.conversionFactor || 1))
        : prod.salePrice;

    const existing = items.find(it => it.productId === prod.id && it.saleMode === mode);
    if (existing) {
      handleUpdateLine(existing.lineKey, { quantity: existing.quantity + 1 });
      return;
    }

    setItems(prev => [
      ...prev,
      {
        lineKey: `${prod.id}_${mode}_${Date.now()}`,
        productId: prod.id,
        productCode: prod.code,
        productName: prod.name,
        saleMode: mode,
        unit,
        conversionFactor: factor,
        quantity: 1,
        unitPrice,
        discountAmount: 0,
        cmpAtSale: prod.cmp,
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const res = updateInvoice(invoice.id, {
      customerId,
      date,
      time,
      salesPointId,
      items: items.map(it => ({
        productId: it.productId,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discountAmount: it.discountAmount,
        saleMode: it.saleMode,
        unit: it.unit,
        conversionFactor: it.conversionFactor,
        cmpAtSale: it.cmpAtSale,
      })),
      paymentMethod,
      amountReceived: effectiveAmountReceived,
      paymentReference,
      creditDueDate,
      notes,
      editReason,
    });

    if (!res.success) {
      setErrorMsg(res.error || (language === 'fr' ? 'Erreur lors de la mise à jour.' : 'Failed to update invoice.'));
      return;
    }

    if (res.invoice) {
      onSaved?.(res.invoice);
    }
    onClose();
  };

  const selectedAddProd = products.find(p => p.id === addProdId);

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-4xl rounded-2xl shadow-2xl border flex flex-col max-h-[92vh] overflow-hidden ${
          theme === 'dark' ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
        }`}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between shrink-0 ${
            theme === 'dark' ? 'bg-slate-850 border-slate-700' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <Edit className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold">
                {language === 'fr' ? `Modifier la Facture ${invoice.number}` : `Edit Invoice ${invoice.number}`}
              </h2>
              <p className="text-[11px] text-slate-400">
                {language === 'fr'
                  ? 'Les écarts de stock, la dette client et l\'audit sont recalculés automatiquement.'
                  : 'Stock differences, customer debt, and audit logs are automatically reconciled.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Metadata: Customer, Date, Time, Sales Point */}
            <div
              className={`p-3.5 rounded-xl border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs ${
                theme === 'dark' ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="sm:col-span-2">
                <label className="block font-bold mb-1 flex items-center gap-1.5 text-[11px]">
                  <User className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{language === 'fr' ? 'Client facturé *' : 'Billed Customer *'}</span>
                </label>
                <select
                  value={customerId}
                  onChange={e => setCustomerId(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
                    theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.currentDebt > 0 ? `(${language === 'fr' ? 'Dette:' : 'Debt:'} ${formatFCFA(c.currentDebt)})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold mb-1 flex items-center gap-1.5 text-[11px]">
                  <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{language === 'fr' ? 'Date *' : 'Date *'}</span>
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  required
                  className={`w-full px-3 py-2 rounded-lg border font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                    theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block font-bold mb-1 flex items-center gap-1.5 text-[11px]">
                  <Clock className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{language === 'fr' ? 'Heure *' : 'Time *'}</span>
                </label>
                <input
                  type="time"
                  value={time}
                  onChange={e => setTime(e.target.value)}
                  required
                  className={`w-full px-3 py-2 rounded-lg border font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                    theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              {(currentUser.role === 'administrateur' || currentUser.role === 'developpeur') && (
                <div className="sm:col-span-2">
                  <label className="block font-bold mb-1 flex items-center gap-1.5 text-[11px]">
                    <Building2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{language === 'fr' ? 'Point de vente' : 'Sales Point'}</span>
                  </label>
                  <select
                    value={salesPointId}
                    onChange={e => setSalesPointId(e.target.value)}
                    className={`w-full px-3 py-2 rounded-lg border font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
                      theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    {salesPoints.map(sp => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name} ({sp.city})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={(currentUser.role === 'administrateur' || currentUser.role === 'developpeur') ? 'sm:col-span-2' : 'sm:col-span-4'}>
                <label className="block font-bold mb-1 text-[11px]">
                  {language === 'fr' ? 'Motif de modification (Traçabilité Audit)' : 'Modification Reason (Audit Trail)'}
                </label>
                <input
                  type="text"
                  value={editReason}
                  onChange={e => setEditReason(e.target.value)}
                  placeholder={language === 'fr' ? 'ex: Correction quantité / changement client / erreur prix...' : 'ex: Quantity fix / customer update / price adjustment...'}
                  className={`w-full px-3 py-2 rounded-lg border focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                    theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>
            </div>

            {/* Line Items Editor */}
            <div
              className={`p-3.5 rounded-xl border space-y-3 ${
                theme === 'dark' ? 'bg-slate-800/30 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <Package className="w-4 h-4 text-emerald-500" />
                  <span>{language === 'fr' ? 'Articles facturés' : 'Invoiced Items'} ({items.length})</span>
                </div>

                {/* Add Product Bar */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <select
                    value={addProdId}
                    onChange={e => {
                      setAddProdId(e.target.value);
                      const p = products.find(pr => pr.id === e.target.value);
                      if (p && !p.allowDetailSale) setAddMode('gros');
                    }}
                    className={`rounded-lg px-2.5 py-1.5 border text-xs max-w-[220px] focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
                      theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    {activeProducts.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.stockCurrentBaseUnit} {formatUnit(p.baseUnit, language)})
                      </option>
                    ))}
                  </select>

                  {selectedAddProd?.allowDetailSale && (
                    <select
                      value={addMode}
                      onChange={e => setAddMode(e.target.value as 'gros' | 'detail')}
                      className={`rounded-lg px-2 py-1.5 border text-xs focus:outline-none cursor-pointer ${
                        theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    >
                      <option value="gros">{formatUnit(selectedAddProd.saleUnit, language)}</option>
                      <option value="detail">{language === 'fr' ? 'Détail' : 'Retail'} ({formatUnit(selectedAddProd.baseUnit, language)})</option>
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={handleAddLine}
                    disabled={!addProdId}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold rounded-lg text-xs flex items-center gap-1 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{language === 'fr' ? 'Ajouter' : 'Add'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {items.map(item => {
                  const prod = products.find(p => p.id === item.productId);
                  const lineGross = Math.round(item.quantity * item.unitPrice);
                  const lineNet = Math.max(0, lineGross - Math.round(item.discountAmount || 0));
                  const totalRestorableBase = (prod?.stockCurrentBaseUnit || 0) + (oldBaseByProduct[item.productId] || 0);
                  const maxForLine =
                    item.saleMode === 'detail'
                      ? Math.round(totalRestorableBase * 100) / 100
                      : Math.floor(totalRestorableBase / (item.conversionFactor || 1));

                  return (
                    <div
                      key={item.lineKey}
                      className={`p-3 rounded-xl border grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center text-xs ${
                        theme === 'dark' ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                      }`}
                    >
                      {/* Product & Mode */}
                      <div className="md:col-span-4 min-w-0">
                        <div className="font-bold truncate">{item.productName}</div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-2 mt-0.5 flex-wrap">
                          <span className="font-mono">{item.productCode}</span>
                          <span>·</span>
                          <span>
                            {language === 'fr' ? 'Max possible :' : 'Max allowed:'} <b>{maxForLine} {formatUnit(item.unit, language)}</b>
                          </span>
                          {prod?.allowDetailSale && (
                            <select
                              value={item.saleMode}
                              onChange={e => handleToggleLineMode(item.lineKey, e.target.value as 'gros' | 'detail')}
                              className={`ml-auto rounded px-1.5 py-0.5 border text-[10px] font-bold cursor-pointer ${
                                item.saleMode === 'detail'
                                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-500'
                                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-500'
                              }`}
                            >
                              <option value="gros">{formatUnit(prod.saleUnit, language)}</option>
                              <option value="detail">{language === 'fr' ? 'Détail' : 'Retail'} ({formatUnit(prod.baseUnit, language)})</option>
                            </select>
                          )}
                        </div>
                      </div>

                      {/* Quantity Stepper */}
                      <div className="md:col-span-3">
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          {language === 'fr' ? 'Quantité' : 'Quantity'} ({formatUnit(item.unit, language)})
                        </label>
                        <div className={`flex items-center gap-1 border rounded-lg p-1 ${
                          theme === 'dark' ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-300'
                        }`}>
                          <button
                            type="button"
                            onClick={() => {
                              const step = item.saleMode === 'detail' ? 0.1 : 1;
                              const nextVal = Math.round((item.quantity - step) * 100) / 100;
                              if (nextVal >= (item.saleMode === 'detail' ? 0.1 : 1)) {
                                setQtyDrafts(prev => {
                                  const copy = { ...prev };
                                  delete copy[item.lineKey];
                                  return copy;
                                });
                                handleUpdateLine(item.lineKey, { quantity: nextVal });
                              }
                            }}
                            className="p-1 rounded hover:bg-slate-700/30 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={item.saleMode === 'detail' ? '0.1' : '1'}
                            step={item.saleMode === 'detail' ? '0.1' : '1'}
                            value={qtyDrafts[item.lineKey] !== undefined ? qtyDrafts[item.lineKey] : item.quantity}
                            onChange={e => {
                              const raw = e.target.value;
                              setQtyDrafts(prev => ({ ...prev, [item.lineKey]: raw }));
                              const parsed = parseFloat(raw.replace(',', '.'));
                              if (!isNaN(parsed) && parsed > 0) {
                                handleUpdateLine(item.lineKey, { quantity: parsed });
                              }
                            }}
                            onBlur={() => {
                              const raw = qtyDrafts[item.lineKey];
                              if (raw !== undefined) {
                                const parsed = parseFloat(raw.replace(',', '.'));
                                if (!isNaN(parsed) && parsed > 0) {
                                  handleUpdateLine(item.lineKey, { quantity: parsed });
                                }
                                setQtyDrafts(prev => {
                                  const copy = { ...prev };
                                  delete copy[item.lineKey];
                                  return copy;
                                });
                              }
                            }}
                            className="w-full text-center font-bold font-mono bg-transparent focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const step = item.saleMode === 'detail' ? 0.1 : 1;
                              const nextVal = Math.round((item.quantity + step) * 100) / 100;
                              setQtyDrafts(prev => {
                                const copy = { ...prev };
                                delete copy[item.lineKey];
                                return copy;
                              });
                              handleUpdateLine(item.lineKey, { quantity: nextVal });
                            }}
                            className="p-1 rounded hover:bg-slate-700/30 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Unit Price */}
                      <div className="md:col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          {language === 'fr' ? 'P.U (FCFA)' : 'Unit Price'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={item.unitPrice}
                          onChange={e => handleUpdateLine(item.lineKey, { unitPrice: Math.max(0, parseFloat(e.target.value) || 0) })}
                          className={`w-full px-2.5 py-1.5 rounded-lg border font-mono font-bold text-right focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                            theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        />
                      </div>

                      {/* Line Discount */}
                      <div className="md:col-span-1">
                        <label className="block text-[10px] text-slate-400 mb-0.5">
                          {language === 'fr' ? 'Remise' : 'Disc.'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={lineGross}
                          value={item.discountAmount}
                          onChange={e => handleUpdateLine(item.lineKey, { discountAmount: Math.max(0, parseFloat(e.target.value) || 0) })}
                          className={`w-full px-2 py-1.5 rounded-lg border font-mono font-bold text-right text-amber-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                            theme === 'dark' ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-300'
                          }`}
                        />
                      </div>

                      {/* Net Total + Remove */}
                      <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2">
                        <div className="text-right">
                          <div className="text-[10px] text-slate-400">{language === 'fr' ? 'Total Net' : 'Net Total'}</div>
                          <div className="font-bold font-mono text-emerald-500">{formatFCFA(lineNet)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(item.lineKey)}
                          className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-rose-500/10 transition cursor-pointer"
                          title={language === 'fr' ? 'Retirer la ligne' : 'Remove item'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Payment & Notes Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div
                className={`p-3.5 rounded-xl border space-y-3 ${
                  theme === 'dark' ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="font-bold text-xs">
                  {language === 'fr' ? 'Règlement & Encaissement' : 'Payment & Settlement'}
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'espèces', label: language === 'fr' ? 'Espèces' : 'Cash', icon: Banknote },
                      { id: 'paiement mobile', label: language === 'fr' ? 'Mobile' : 'Mobile', icon: Smartphone },
                      { id: 'virement', label: language === 'fr' ? 'Virement' : 'Transfer', icon: CreditCard },
                      { id: 'crédit client', label: language === 'fr' ? 'Crédit' : 'Credit', icon: Calendar },
                    ] as const
                  ).map(m => {
                    const Icon = m.icon;
                    const active = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(m.id);
                          if (m.id === 'crédit client') {
                            setAutoSyncPayment(false);
                          }
                        }}
                        className={`py-2 px-1 rounded-lg border font-medium flex flex-col items-center gap-1 transition cursor-pointer ${
                          active
                            ? 'bg-emerald-600 border-emerald-500 text-white'
                            : theme === 'dark'
                            ? 'bg-slate-800 border-slate-700 text-slate-300'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="text-[10px]">{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                {paymentMethod !== 'crédit client' && (
                  <label className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={autoSyncPayment}
                      onChange={e => {
                        setAutoSyncPayment(e.target.checked);
                        if (e.target.checked) setAmountReceived(totalNet);
                      }}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-medium">
                      {language === 'fr'
                        ? `Solder automatiquement au nouveau Net à Payer (${formatFCFA(totalNet)})`
                        : `Auto-match payment to new Net Due (${formatFCFA(totalNet)})`}
                    </span>
                  </label>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {paymentMethod === 'espèces'
                        ? (language === 'fr' ? 'Espèces reçues (FCFA)' : 'Cash received (FCFA)')
                        : paymentMethod === 'crédit client'
                        ? (language === 'fr' ? 'Acompte versé (FCFA)' : 'Downpayment (FCFA)')
                        : (language === 'fr' ? 'Montant payé (FCFA)' : 'Amount paid (FCFA)')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={autoSyncPayment && paymentMethod !== 'crédit client'}
                      value={effectiveAmountReceived}
                      onChange={e => {
                        setAutoSyncPayment(false);
                        setAmountReceived(Math.max(0, parseFloat(e.target.value) || 0));
                      }}
                      className={`w-full px-3 py-1.5 rounded-lg border font-mono font-bold text-right disabled:opacity-60 focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                        theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>

                  {remainingBalance > 0 ? (
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        {language === 'fr' ? 'Échéance crédit' : 'Credit due date'}
                      </label>
                      <input
                        type="date"
                        value={creditDueDate}
                        onChange={e => setCreditDueDate(e.target.value)}
                        className={`w-full px-2.5 py-1.5 rounded-lg border font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                          theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        {language === 'fr' ? 'Réf. transaction' : 'Payment reference'}
                      </label>
                      <input
                        type="text"
                        value={paymentReference}
                        onChange={e => setPaymentReference(e.target.value)}
                        placeholder="Optionnel..."
                        className={`w-full px-2.5 py-1.5 rounded-lg border font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                          theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    {language === 'fr' ? 'Notes sur la facture (Optionnel)' : 'Invoice Notes (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    placeholder={language === 'fr' ? 'Remarque imprimée sur la facture...' : 'Notes printed on invoice...'}
                    className={`w-full px-3 py-1.5 rounded-lg border focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                      theme === 'dark' ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              {/* Financial Recap Box */}
              <div
                className={`p-3.5 rounded-xl border flex flex-col justify-between space-y-2 ${
                  theme === 'dark' ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="font-bold text-xs mb-2">
                    {language === 'fr' ? 'Récapitulatif Financier' : 'Financial Summary'}
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>{language === 'fr' ? 'Sous-total brut :' : 'Gross subtotal:'}</span>
                    <span className="font-mono font-semibold">{formatFCFA(subtotalGross)}</span>
                  </div>
                  <div className="flex justify-between text-amber-500 font-semibold">
                    <span>{language === 'fr' ? 'Remises totales :' : 'Total discount:'}</span>
                    <span className="font-mono">-{formatFCFA(totalDiscount)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-black border-y py-1.5 border-slate-300 dark:border-slate-700">
                    <span>{language === 'fr' ? 'NOUVEAU NET À PAYER :' : 'NEW NET DUE:'}</span>
                    <span className="font-mono text-emerald-500">{formatFCFA(totalNet)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{language === 'fr' ? 'Montant encaissé :' : 'Amount paid:'}</span>
                    <span className="font-mono font-bold">{formatFCFA(effectivePaid)}</span>
                  </div>
                  {changeDue > 0 && (
                    <div className="flex justify-between text-emerald-500 font-bold">
                      <span>{language === 'fr' ? 'Monnaie rendue :' : 'Change given:'}</span>
                      <span className="font-mono">{formatFCFA(changeDue)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold">
                    <span>{language === 'fr' ? 'Nouveau solde dû (Dette) :' : 'New balance due (Debt):'}</span>
                    <span className={`font-mono ${remainingBalance > 0 ? 'text-rose-500' : 'text-slate-400'}`}>
                      {formatFCFA(remainingBalance)}
                    </span>
                  </div>
                </div>

                <div className="text-[10px] text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-700">
                  {language === 'fr'
                    ? `Ancien Net : ${formatFCFA(invoice.totalNet)} · Ancien Solde dû : ${formatFCFA(invoice.remainingBalance)}`
                    : `Previous Net: ${formatFCFA(invoice.totalNet)} · Previous Balance: ${formatFCFA(invoice.remainingBalance)}`}
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div
            className={`px-5 py-3.5 border-t flex items-center justify-end gap-3 shrink-0 ${
              theme === 'dark' ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200 bg-slate-50/90'
            }`}
          >
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                theme === 'dark'
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {language === 'fr' ? 'Annuler' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-md flex items-center gap-1.5 transition cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{language === 'fr' ? 'Enregistrer les Modifications' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
