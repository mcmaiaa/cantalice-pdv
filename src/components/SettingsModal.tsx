import React, { useState, useEffect } from 'react';
import { useStore } from '../store';
import { formatBRL } from '../utils/formatters';
import { FixedProduct, NewProductPayload } from '../types';

const ADMIN_PIN = '0805';

const AVAILABLE_ICONS = [
  { icon: 'fa-glass-water', label: 'Copo / Água' },
  { icon: 'fa-mug-hot', label: 'Tigela' },
  { icon: 'fa-blender', label: 'Milkshake' },
  { icon: 'fa-ice-cream', label: 'Picolé' },
  { icon: 'fa-bottle-water', label: 'Água' },
  { icon: 'fa-bottle-droplet', label: 'Refrigerante / Bebida' },
  { icon: 'fa-wine-bottle', label: 'Garrafa' },
  { icon: 'fa-bowl-food', label: 'Porção' },
  { icon: 'fa-apple-whole', label: 'Fruta' },
  { icon: 'fa-cookie', label: 'Adicional / Doce' },
  { icon: 'fa-tag', label: 'Outro' }
];

const AVAILABLE_COLORS = [
  { label: 'Roxo Açaí', class: 'bg-purple-100 text-purple-800' },
  { label: 'Rosa Calda', class: 'bg-pink-100 text-pink-700' },
  { label: 'Âmbar Tropical', class: 'bg-amber-100 text-amber-800' },
  { label: 'Azul Gelado', class: 'bg-sky-100 text-sky-800' },
  { label: 'Vermelho Morango', class: 'bg-red-100 text-red-700' },
  { label: 'Verde Natural', class: 'bg-emerald-100 text-emerald-800' }
];

export const SettingsModal: React.FC = () => {
  const isPasswordGateOpen = useStore((state) => state.isPasswordGateOpen);
  const isSettingsOpen = useStore((state) => state.isSettingsOpen);
  const closePasswordGate = useStore((state) => state.closePasswordGate);
  const unlockSettings = useStore((state) => state.unlockSettings);
  const closeSettings = useStore((state) => state.closeSettings);

  const currentPricePerKg = useStore((state) => state.currentPricePerKg);
  const setPricePerKg = useStore((state) => state.setPricePerKg);
  const sheetWebhookUrl = useStore((state) => state.sheetWebhookUrl);
  const setSheetWebhookUrl = useStore((state) => state.setSheetWebhookUrl);
  const products = useStore((state) => state.products);
  const addProduct = useStore((state) => state.addProduct);
  const updateProduct = useStore((state) => state.updateProduct);
  const deleteProduct = useStore((state) => state.deleteProduct);
  const addToast = useStore((state) => state.addToast);
  const openConfirmModal = useStore((state) => state.openConfirmModal);

  // Estado da Senha
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  // Estado de Edição do Preço do Quilo e Planilha
  const [editingKgPrice, setEditingKgPrice] = useState<string>(() =>
    currentPricePerKg.toFixed(2).replace('.', ',')
  );
  const [editingWebhookUrl, setEditingWebhookUrl] = useState<string>(sheetWebhookUrl);

  useEffect(() => {
    if (isSettingsOpen) {
      setEditingKgPrice(currentPricePerKg.toFixed(2).replace('.', ','));
      setEditingWebhookUrl(sheetWebhookUrl);
    }
  }, [isSettingsOpen, currentPricePerKg, sheetWebhookUrl]);

  // Estado de Adição/Edição de Produto
  const [isEditingProduct, setIsEditingProduct] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productPriceInput, setProductPriceInput] = useState('15,00');
  const [productForm, setProductForm] = useState({
    name: '',
    description: '',
    price: 15.0,
    badge: 'Unidade',
    icon: 'fa-tag',
    colorClass: 'bg-purple-100 text-purple-800'
  });

  // Validação da Senha
  const handleVerifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput === ADMIN_PIN) {
      setPinInput('');
      setPinError(false);
      setEditingKgPrice(currentPricePerKg.toFixed(2).replace('.', ','));
      unlockSettings();
    } else {
      setPinError(true);
      addToast('Senha incorreta! Tente novamente.', 'warning');
    }
  };

  const handleSaveKgPrice = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = editingKgPrice.replace(',', '.').trim();
    const parsed = parseFloat(normalized);
    if (isNaN(parsed) || parsed <= 0) {
      addToast('Informe um preço por quilo válido (ex: 49,99).', 'warning');
      return;
    }
    setPricePerKg(parsed);
  };

  const handleSaveWebhookUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setSheetWebhookUrl(editingWebhookUrl);
  };

  const handleStartAddProduct = () => {
    setEditingProductId(null);
    setProductForm({
      name: '',
      description: '',
      price: 15.0,
      badge: 'Unidade',
      icon: 'fa-bowl-food',
      colorClass: 'bg-purple-100 text-purple-800'
    });
    setProductPriceInput('15,00');
    setIsEditingProduct(true);
  };

  const handleStartEditProduct = (prod: FixedProduct) => {
    setEditingProductId(prod.id);
    setProductForm({
      name: prod.name,
      description: prod.description,
      price: prod.price,
      badge: prod.badge,
      icon: prod.icon,
      colorClass: prod.colorClass
    });
    setProductPriceInput(prod.price.toFixed(2).replace('.', ','));
    setIsEditingProduct(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name.trim()) {
      addToast('Informe o nome do produto.', 'warning');
      return;
    }

    const parsedPrice = parseFloat(productPriceInput.replace(',', '.').trim());
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      addToast('Informe um preço válido.', 'warning');
      return;
    }

    const payload: NewProductPayload = {
      ...productForm,
      price: parsedPrice
    };

    if (editingProductId) {
      updateProduct(editingProductId, payload);
    } else {
      addProduct(payload);
    }

    setIsEditingProduct(false);
    setEditingProductId(null);
  };

  const handleDeleteProduct = (id: string, name: string) => {
    openConfirmModal({
      title: 'Remover produto?',
      message: `Deseja realmente remover o produto "${name}" do cardápio?`,
      confirmText: 'Sim, remover',
      cancelText: 'Cancelar',
      variant: 'danger',
      onConfirm: () => deleteProduct(id)
    });
  };

  // 1. MODAL DE SOLICITAÇÃO DE SENHA (PIN 0805)
  if (isPasswordGateOpen) {
    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) closePasswordGate();
        }}
        className="fixed inset-0 z-50 bg-acai-950/70 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-sm w-full shadow-2xl border border-acai-100 text-center animate-fade-in">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto mb-4 text-2xl shadow-inner">
            <i className="fa-solid fa-lock"></i>
          </div>

          <h3 className="text-xl font-extrabold text-acai-950">Acesso Administrativo</h3>
          <p className="text-xs text-gray-500 mt-1 mb-5">
            Digite a senha de administrador para gerenciar preços e cardápio.
          </p>

          <form onSubmit={handleVerifyPin} className="space-y-4">
            <div>
              <input
                type="password"
                maxLength={8}
                autoFocus
                placeholder="••••"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError(false);
                }}
                className={`w-full text-center font-mono font-extrabold text-2xl tracking-widest py-3 px-4 rounded-xl border ${
                  pinError
                    ? 'border-red-400 bg-red-50 text-red-900 focus:ring-red-400'
                    : 'border-gray-300 focus:border-acai-600 focus:ring-2 focus:ring-acai-100'
                } focus:outline-none transition`}
              />
              {pinError && (
                <p className="text-xs font-bold text-red-600 mt-1.5 flex items-center justify-center gap-1">
                  <i className="fa-solid fa-circle-exclamation"></i>
                  <span>Senha incorreta!</span>
                </p>
              )}
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={closePasswordGate}
                className="flex-1 py-2.5 rounded-xl border border-gray-300 font-bold text-sm text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-acai-800 hover:bg-acai-900 text-white font-extrabold text-sm shadow transition cursor-pointer"
              >
                Entrar
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // 2. MODAL PRINCIPAL DE CONFIGURAÇÕES DE PREÇO E CARDÁPIO
  if (isSettingsOpen) {
    return (
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && !isEditingProduct) closeSettings();
        }}
        className="fixed inset-0 z-50 bg-acai-950/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      >
        <div className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-acai-100 overflow-hidden flex flex-col max-h-[90vh] my-auto">
          {/* Topo do Modal */}
          <div className="bg-gradient-to-r from-acai-900 to-acai-800 text-white px-6 py-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-amber-400 text-acai-950 flex items-center justify-center text-lg font-bold shadow">
                <i className="fa-solid fa-gear"></i>
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-extrabold">Configuração de Preços e Cardápio</h2>
                  <span className="bg-amber-300 text-acai-950 text-[10px] font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider">
                    Gerência
                  </span>
                </div>
                <p className="text-xs text-acai-200 mt-0.5">
                  Ajuste o valor do quilo da balança e gerencie os itens disponíveis no cardápio
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={closeSettings}
              className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
              title="Fechar"
            >
              <i className="fa-solid fa-xmark text-lg"></i>
            </button>
          </div>

          {/* Conteúdo com Scroll */}
          <div className="flex-1 overflow-y-auto p-6 space-y-7">
            {/* SEÇÃO 1: PREÇO DO QUILO DO AÇAÍ */}
            <section className="bg-acai-50/70 border border-acai-200 rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-acai-800 text-amber-300 flex items-center justify-center text-lg shrink-0">
                    <i className="fa-solid fa-scale-balanced"></i>
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-acai-950 uppercase tracking-tight">
                      Preço do Quilo (Self-Service)
                    </h3>
                    <p className="text-xs text-gray-500">
                      Valor travado e pré-configurado para a balança de atendimento.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSaveKgPrice} className="flex items-center gap-3">
                  <div className="flex items-center bg-white border border-gray-300 rounded-xl px-3 py-2 shadow-sm focus-within:border-acai-600 focus-within:ring-2 focus-within:ring-acai-100">
                    <span className="text-xs font-bold text-gray-400 mr-1.5">R$</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={editingKgPrice}
                      onChange={(e) => setEditingKgPrice(e.target.value)}
                      className="w-24 font-mono font-extrabold text-base text-acai-900 focus:outline-none"
                    />
                    <span className="text-xs font-bold text-gray-400 ml-1">/kg</span>
                  </div>

                  <button
                    type="submit"
                    className="bg-acai-800 hover:bg-acai-900 text-white font-extrabold px-4 py-2.5 rounded-xl text-xs transition cursor-pointer shadow flex items-center gap-1.5"
                  >
                    <i className="fa-solid fa-check"></i>
                    <span>Salvar Quilo</span>
                  </button>
                </form>
              </div>
            </section>

            {/* SEÇÃO 1.5: INTEGRAÇÃO COM PLANILHA GOOGLE SHEETS */}
            <section className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center text-lg shrink-0">
                    <i className="fa-solid fa-table"></i>
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-emerald-950 uppercase tracking-tight">
                      Planilha Google Sheets (Envio Automático)
                    </h3>
                    <p className="text-xs text-gray-500">
                      Cole a URL do App da Web (Google Apps Script) para enviar cada venda paga automaticamente.
                    </p>
                  </div>
                </div>
                {sheetWebhookUrl && (
                  <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider shrink-0">
                    Conectada
                  </span>
                )}
              </div>

              <form onSubmit={handleSaveWebhookUrl} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="url"
                  placeholder="https://script.google.com/macros/s/.../exec"
                  value={editingWebhookUrl}
                  onChange={(e) => setEditingWebhookUrl(e.target.value)}
                  className="flex-1 bg-white border border-gray-300 rounded-xl px-3.5 py-2 text-xs font-mono text-gray-800 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                />
                <button
                  type="submit"
                  className="bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold px-4 py-2.5 rounded-xl text-xs transition cursor-pointer shadow flex items-center justify-center gap-1.5 shrink-0"
                >
                  <i className="fa-solid fa-cloud-arrow-up"></i>
                  <span>Salvar Planilha</span>
                </button>
              </form>
            </section>

            {/* SEÇÃO 2: FORMULÁRIO DE ADIÇÃO / EDIÇÃO DE PRODUTO */}
            {isEditingProduct && (
              <section className="bg-amber-50/80 border-2 border-amber-300 rounded-2xl p-5 animate-fade-in space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-amber-950 uppercase tracking-tight flex items-center gap-2">
                    <i className="fa-solid fa-pen-to-square text-amber-700"></i>
                    <span>{editingProductId ? 'Editar Produto' : 'Novo Produto do Cardápio'}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsEditingProduct(false)}
                    className="text-gray-400 hover:text-gray-700 text-xs font-bold"
                  >
                    ✕ Cancelar
                  </button>
                </div>

                <form onSubmit={handleSaveProduct} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Nome do Produto *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Açaí no Copo 700ml"
                      value={productForm.name}
                      onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                      className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-acai-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Preço de Venda (R$) *
                    </label>
                    <div className="flex items-center bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm font-mono font-bold focus-within:border-acai-600 focus-within:ring-2 focus-within:ring-acai-100">
                      <span className="text-xs font-bold text-gray-400 mr-1.5">R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        required
                        value={productPriceInput}
                        onChange={(e) => setProductPriceInput(e.target.value)}
                        className="w-full font-mono font-bold text-sm text-gray-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Tag / Tamanho (Badge)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: 700 ml, Unidade, Lata"
                      value={productForm.badge}
                      onChange={(e) => setProductForm({ ...productForm, badge: e.target.value })}
                      className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-acai-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Descrição Resumida
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Acompanha leite em pó e morangos"
                      value={productForm.description}
                      onChange={(e) =>
                        setProductForm({ ...productForm, description: e.target.value })
                      }
                      className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-acai-600"
                    />
                  </div>

                  {/* Seleção de Ícone */}
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-gray-700 mb-2">
                      Ícone Visual do Produto:
                    </label>
                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                      {AVAILABLE_ICONS.map((item) => (
                        <button
                          key={item.icon}
                          type="button"
                          onClick={() => setProductForm({ ...productForm, icon: item.icon })}
                          className={`p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition ${
                            productForm.icon === item.icon
                              ? 'border-acai-700 bg-acai-100 text-acai-900 font-bold shadow-sm'
                              : 'border-gray-200 bg-white hover:bg-gray-50 text-gray-600'
                          }`}
                          title={item.label}
                        >
                          <i className={`fa-solid ${item.icon} text-lg`}></i>
                          <span className="text-[9px] truncate max-w-full">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Seleção de Cor */}
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-gray-700 mb-2">
                      Cor de Destaque:
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {AVAILABLE_COLORS.map((c) => (
                        <button
                          key={c.class}
                          type="button"
                          onClick={() => setProductForm({ ...productForm, colorClass: c.class })}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 border transition ${
                            productForm.colorClass === c.class
                              ? 'border-gray-900 shadow-sm ring-2 ring-gray-900'
                              : 'border-gray-200 hover:border-gray-400'
                          } ${c.class}`}
                        >
                          <span>{c.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="sm:col-span-2 flex justify-end gap-2 pt-2 border-t border-amber-200">
                    <button
                      type="button"
                      onClick={() => setIsEditingProduct(false)}
                      className="px-4 py-2.5 rounded-xl border border-gray-300 font-bold text-xs text-gray-600 hover:bg-gray-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-acai-700 hover:bg-acai-800 text-white font-extrabold text-xs shadow flex items-center gap-1.5"
                    >
                      <i className="fa-solid fa-floppy-disk"></i>
                      <span>{editingProductId ? 'Salvar Alterações' : 'Cadastrar Produto'}</span>
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* SEÇÃO 3: LISTAGEM DE PRODUTOS DO CARDÁPIO */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold uppercase tracking-wider text-acai-900 flex items-center gap-2">
                    <i className="fa-solid fa-list text-acai-700"></i>
                    <span>Itens Fixos no Cardápio ({products.length})</span>
                  </h3>
                  <p className="text-xs text-gray-500">
                    Estes itens aparecem para os operadores no balcão de vendas.
                  </p>
                </div>

                {!isEditingProduct && (
                  <button
                    type="button"
                    onClick={handleStartAddProduct}
                    className="bg-amber-400 hover:bg-amber-300 text-acai-950 font-extrabold px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5 shadow transition cursor-pointer"
                  >
                    <i className="fa-solid fa-plus"></i>
                    <span>Novo Produto</span>
                  </button>
                )}
              </div>

              <div className="border border-gray-200 rounded-2xl overflow-hidden bg-white">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-acai-50/80 border-b border-gray-200 text-[11px] font-extrabold uppercase tracking-wider text-acai-900">
                      <th className="py-3 px-4">Produto</th>
                      <th className="py-3 px-4 text-center">Tamanho / Tag</th>
                      <th className="py-3 px-4 text-right">Preço</th>
                      <th className="py-3 px-4 text-center w-28">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-sm">
                    {products.map((prod) => (
                      <tr key={prod.id} className="hover:bg-gray-50/80">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-xl ${prod.colorClass} flex items-center justify-center shrink-0 text-base shadow-inner`}
                            >
                              <i className={`fa-solid ${prod.icon}`}></i>
                            </div>
                            <div>
                              <span className="font-bold text-gray-900 block">{prod.name}</span>
                              <span className="text-[11px] text-gray-500">{prod.description}</span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                            {prod.badge}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono font-extrabold text-acai-900">
                          {formatBRL(prod.price)}
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditProduct(prod)}
                              className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-acai-100 text-acai-800 flex items-center justify-center transition cursor-pointer"
                              title="Editar produto"
                            >
                              <i className="fa-solid fa-pen text-xs"></i>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(prod.id, prod.name)}
                              className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center transition cursor-pointer"
                              title="Excluir produto"
                            >
                              <i className="fa-regular fa-trash-can text-xs"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Rodapé */}
          <div className="bg-gray-50 border-t border-gray-200 px-6 py-4 flex justify-end">
            <button
              type="button"
              onClick={closeSettings}
              className="px-5 py-2.5 rounded-xl bg-gray-200 hover:bg-gray-300 font-bold text-xs text-gray-800 transition cursor-pointer"
            >
              Fechar Configurações
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
