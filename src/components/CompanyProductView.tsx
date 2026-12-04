import { Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CompanyProfile, Product } from '../types';

interface CompanyProductViewProps {
  company: CompanyProfile | null;
  products: Product[];
  activeProductId: number | null;
  busyAction: string | null;
  onSelectProduct: (id: number) => void;
  onSaveCompany: (data: { name: string; website: string; raw_notes: string }) => Promise<void>;
  onGenerateCompanyProfile: () => Promise<void>;
  onCreateProduct: (data: {
    name: string;
    category: string;
    summary: string;
    value_prop: string;
    pricing_model: string;
    target_notes: string;
  }) => Promise<void>;
  onUpdateProduct: (
    id: number,
    data: {
      name: string;
      category: string;
      summary: string;
      value_prop: string;
      pricing_model: string;
      target_notes: string;
    }
  ) => Promise<void>;
  onDeleteProduct: (id: number) => Promise<void>;
  onGenerateICP: (productId: number) => Promise<void>;
}

export function CompanyProductView({
  company,
  products,
  activeProductId,
  busyAction,
  onSelectProduct,
  onSaveCompany,
  onGenerateCompanyProfile,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  onGenerateICP,
}: CompanyProductViewProps) {
  const [companyName, setCompanyName] = useState(company?.name || '');
  const [companyWebsite, setCompanyWebsite] = useState(company?.website || '');
  const [companyNotes, setCompanyNotes] = useState(company?.raw_notes || '');

  const activeProduct = products.find((p) => p.id === activeProductId) || products[0] || null;

  const [showNewProduct, setShowNewProduct] = useState(false);
  const [prodForm, setProdForm] = useState({
    name: activeProduct?.name || '',
    category: activeProduct?.category || '',
    summary: activeProduct?.summary || '',
    value_prop: activeProduct?.value_prop || '',
    pricing_model: activeProduct?.pricing_model || '',
    target_notes: activeProduct?.target_notes || '',
  });

  const [newProdForm, setNewProdForm] = useState({
    name: '',
    category: '',
    summary: '',
    value_prop: '',
    pricing_model: '',
    target_notes: '',
  });

  useEffect(() => {
    if (company) {
      setCompanyName(company.name);
      setCompanyWebsite(company.website);
      setCompanyNotes(company.raw_notes);
    }
  }, [company]);

  useEffect(() => {
    if (activeProduct) {
      setProdForm({
        name: activeProduct.name,
        category: activeProduct.category,
        summary: activeProduct.summary,
        value_prop: activeProduct.value_prop,
        pricing_model: activeProduct.pricing_model,
        target_notes: activeProduct.target_notes,
      });
    }
  }, [activeProduct?.id]);

  async function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!newProdForm.name.trim() || !newProdForm.summary.trim()) return;
    await onCreateProduct(newProdForm);
    setNewProdForm({
      name: '',
      category: '',
      summary: '',
      value_prop: '',
      pricing_model: '',
      target_notes: '',
    });
    setShowNewProduct(false);
  }

  return (
    <div className="space-y-10">
      {/* SECTION 1: COMPANY PROFILE */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#D5E8E7]">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
              Company & multi-product ICP
            </h1>
            <p className="text-sm text-[#57534E] mt-1">
              Maintain local company knowledge and generate separate ICPs for each product line.
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction === 'company_profile'}
            onClick={onGenerateCompanyProfile}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'company_profile' ? 'animate-spin' : ''}`} />
            {busyAction === 'company_profile' ? 'Generating profile…' : 'Generate business profile'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Editable Local Company Notes */}
          <div className="lg:col-span-6 bg-white border border-[#D5E8E7] rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#18181B]">Local company information</h2>
              <button
                type="button"
                disabled={busyAction === 'save_company'}
                onClick={() =>
                  onSaveCompany({
                    name: companyName,
                    website: companyWebsite,
                    raw_notes: companyNotes,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#EEF7F6] rounded-md hover:bg-[#E7E5DF] transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save to SQLite
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">
                  Company name
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md focus:outline-none focus:border-[#1E4D3B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Website</label>
                <input
                  type="text"
                  value={companyWebsite}
                  onChange={(e) => setCompanyWebsite(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md focus:outline-none focus:border-[#1E4D3B]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1">
                Stored company notes, case studies & differentiators
              </label>
              <textarea
                rows={9}
                value={companyNotes}
                onChange={(e) => setCompanyNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md focus:outline-none focus:border-[#1E4D3B] leading-relaxed"
              />
            </div>
          </div>

          {/* Generated Business Profile Output */}
          <div className="lg:col-span-6 bg-white border border-[#D5E8E7] rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#18181B]">Generated business profile</h2>
              <span className="text-xs font-mono text-[#78716C]">
                {company?.engine_used ? `Engine: ${company.engine_used}` : 'Not generated yet'}
              </span>
            </div>

            {!company?.generated_profile ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-[#57534E]">
                  No structured business profile has been generated from your local notes yet.
                </p>
                <button
                  type="button"
                  onClick={onGenerateCompanyProfile}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] cursor-pointer"
                >
                  Generate profile now
                </button>
              </div>
            ) : (
              <div className="space-y-4 text-sm">
                <p className="text-[#18181B] leading-relaxed">
                  {company.generated_profile.summary}
                </p>

                <div className="pt-3 border-t border-[#EFECE6]">
                  <p className="text-xs font-medium text-[#57534E] mb-1.5">Sales positioning</p>
                  <p className="text-sm text-[#18181B] leading-relaxed">
                    {company.generated_profile.sales_positioning}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#EFECE6]">
                  <div>
                    <p className="text-xs font-medium text-[#57534E] mb-1.5">Differentiators</p>
                    <ul className="space-y-1.5 text-xs text-[#18181B] list-disc pl-4">
                      {company.generated_profile.differentiators.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#57534E] mb-1.5">Proof points</p>
                    <ul className="space-y-1.5 text-xs text-[#18181B] list-disc pl-4">
                      {company.generated_profile.proof_points.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#EFECE6]">
                  <p className="text-xs font-medium text-[#57534E] mb-1">Target markets</p>
                  <p className="text-xs text-[#18181B]">
                    {company.generated_profile.target_markets.join(' · ')}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 2: MULTI-PRODUCT CATALOG & PRODUCT-SPECIFIC ICP */}
      <section className="space-y-5 pt-4 border-t border-[#D5E8E7]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1 p-1 bg-[#EEF7F6] rounded-lg">
              {products.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProduct(p.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeProduct?.id === p.id
                      ? 'bg-white text-[#18181B] shadow-xs'
                      : 'text-[#57534E] hover:text-[#18181B]'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowNewProduct((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#BE185D] bg-white/80 border border-[#F3C8DC] rounded-md hover:bg-[#FDF2F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add product
            </button>
          </div>

          {activeProduct && (
            <button
              type="button"
              disabled={busyAction === `icp_${activeProduct.id}`}
              onClick={() => onGenerateICP(activeProduct.id)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${busyAction === `icp_${activeProduct.id}` ? 'animate-spin' : ''}`}
              />
              {busyAction === `icp_${activeProduct.id}`
                ? 'Generating ICP…'
                : `Generate ICP for ${activeProduct.name}`}
            </button>
          )}
        </div>

        {/* New Product Drawer */}
        {showNewProduct && (
          <form
            onSubmit={handleAddProduct}
            className="bg-white border border-[#D5E8E7] rounded-lg p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#132A2E]">Register new product line</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#476064] mb-1">Product name</label>
                <input
                  required
                  value={newProdForm.name}
                  onChange={(e) => setNewProdForm({ ...newProdForm, name: e.target.value })}
                  placeholder="e.g. Meridian Fleet Telemetry"
                  className="w-full px-3 py-2 text-sm bg-[#F7FCFC] border border-[#C6DFDE] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#476064] mb-1">Category</label>
                <input
                  required
                  value={newProdForm.category}
                  onChange={(e) => setNewProdForm({ ...newProdForm, category: e.target.value })}
                  placeholder="e.g. Predictive Maintenance"
                  className="w-full px-3 py-2 text-sm bg-[#F7FCFC] border border-[#C6DFDE] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#476064] mb-1">Pricing model (INR)</label>
                <input
                  value={newProdForm.pricing_model}
                  onChange={(e) => setNewProdForm({ ...newProdForm, pricing_model: e.target.value })}
                  placeholder="e.g. ₹20L–₹50L ACV"
                  className="w-full px-3 py-2 text-sm bg-[#F7FCFC] border border-[#C6DFDE] rounded-md"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Product summary</label>
                <textarea
                  required
                  rows={2}
                  value={newProdForm.summary}
                  onChange={(e) => setNewProdForm({ ...newProdForm, summary: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Value proposition</label>
                <textarea
                  rows={2}
                  value={newProdForm.value_prop}
                  onChange={(e) => setNewProdForm({ ...newProdForm, value_prop: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57534E] mb-1">
                Target buyer & exclusion notes
              </label>
              <textarea
                rows={2}
                value={newProdForm.target_notes}
                onChange={(e) => setNewProdForm({ ...newProdForm, target_notes: e.target.value })}
                placeholder="Who buys this product, headcount range, industries, and who to disqualify..."
                className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] cursor-pointer"
              >
                Create product
              </button>
              <button
                type="button"
                onClick={() => setShowNewProduct(false)}
                className="px-4 py-2 text-xs font-medium text-[#57534E] hover:text-[#18181B] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Active Product Details + ICP Split */}
        {activeProduct && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white border border-[#D5E8E7] rounded-lg p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#18181B]">Product configuration</h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateProduct(activeProduct.id, prodForm)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#18181B] bg-[#EEF7F6] rounded-md hover:bg-[#E7E5DF] cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" /> Save
                  </button>
                  {products.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProduct(activeProduct.id)}
                      className="p-1.5 text-[#78716C] hover:text-[#B91C1C] cursor-pointer"
                      title="Delete product"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1">Name</label>
                  <input
                    value={prodForm.name}
                    onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1">Category</label>
                  <input
                    value={prodForm.category}
                    onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Pricing model</label>
                <input
                  value={prodForm.pricing_model}
                  onChange={(e) => setProdForm({ ...prodForm, pricing_model: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Summary</label>
                <textarea
                  rows={3}
                  value={prodForm.summary}
                  onChange={(e) => setProdForm({ ...prodForm, summary: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Value proposition</label>
                <textarea
                  rows={2}
                  value={prodForm.value_prop}
                  onChange={(e) => setProdForm({ ...prodForm, value_prop: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">
                  Target market & disqualification guidance
                </label>
                <textarea
                  rows={4}
                  value={prodForm.target_notes}
                  onChange={(e) => setProdForm({ ...prodForm, target_notes: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                />
              </div>
            </div>

            {/* Product ICP Display */}
            <div className="lg:col-span-7 bg-white border border-[#D5E8E7] rounded-lg p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#18181B]">
                    Product-specific ICP · {activeProduct.name}
                  </h2>
                  <p className="text-xs text-[#78716C] mt-0.5 font-mono">
                    {activeProduct.icp_engine_used
                      ? `Generated via ${activeProduct.icp_engine_used}`
                      : 'Not generated yet'}
                  </p>
                </div>
              </div>

              {!activeProduct.icp ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm text-[#57534E]">
                    Generate a tailored Ideal Customer Profile so prospect research and scoring adapt
                    specifically to {activeProduct.name}.
                  </p>
                  <button
                    type="button"
                    onClick={() => onGenerateICP(activeProduct.id)}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] cursor-pointer"
                  >
                    Build ICP for {activeProduct.name}
                  </button>
                </div>
              ) : (
                <div className="space-y-5 text-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs font-medium text-[#57534E] mb-1">Target industries</p>
                      <p className="text-sm text-[#18181B]">
                        {activeProduct.icp.target_industries.join(' · ')}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-[#57534E] mb-1">Company size & buyers</p>
                      <p className="text-sm text-[#18181B]">
                        {activeProduct.icp.company_size_range} —{' '}
                        {activeProduct.icp.ideal_buyer_roles.join(', ')}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-[#EFECE6]">
                    <div>
                      <p className="text-xs font-medium text-[#57534E] mb-2">Buying triggers</p>
                      <ul className="space-y-1.5 text-xs text-[#18181B] list-disc pl-4">
                        {activeProduct.icp.buying_triggers.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-[#57534E] mb-2">Common pain points</p>
                      <ul className="space-y-1.5 text-xs text-[#18181B] list-disc pl-4">
                        {activeProduct.icp.common_pain_points.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-[#EFECE6]">
                    <div>
                      <p className="text-xs font-medium text-[#57534E] mb-2">Disqualifiers</p>
                      <ul className="space-y-1.5 text-xs text-[#57534E] list-disc pl-4">
                        {activeProduct.icp.disqualifiers.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-[#57534E] mb-2">
                        Local scoring weights (100 pts)
                      </p>
                      <dl className="space-y-1 text-xs font-mono tabular-nums">
                        <div className="flex justify-between">
                          <dt className="text-[#57534E]">Industry fit</dt>
                          <dd className="text-[#18181B]">
                            {activeProduct.icp.scoring_weights.industry_fit} pts
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-[#57534E]">Company size fit</dt>
                          <dd className="text-[#18181B]">
                            {activeProduct.icp.scoring_weights.size_fit} pts
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-[#57534E]">Buying-signal strength</dt>
                          <dd className="text-[#18181B]">
                            {activeProduct.icp.scoring_weights.signal_strength} pts
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-[#57534E]">Local vector similarity</dt>
                          <dd className="text-[#18181B]">
                            {activeProduct.icp.scoring_weights.semantic_alignment} pts
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#EFECE6]">
                    <p className="text-xs font-medium text-[#57534E] mb-1">Research keywords</p>
                    <p className="text-xs font-mono text-[#57534E]">
                      {activeProduct.icp.search_keywords.join(' / ')}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
