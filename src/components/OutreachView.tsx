import { Check, Copy, Mail, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { OutreachDraft, Product, Prospect } from '../types';

interface OutreachViewProps {
  activeProduct: Product | null;
  prospects: Prospect[];
  drafts: OutreachDraft[];
  preselectedProspectId: number | null;
  busyAction: string | null;
  onGenerateEmail: (prospectId: number, tone: OutreachDraft['tone']) => Promise<void>;
  onSaveDraft: (
    id: number,
    data: { subject: string; body: string; status: OutreachDraft['status'] }
  ) => Promise<void>;
}

export function OutreachView({
  activeProduct,
  prospects,
  drafts,
  preselectedProspectId,
  busyAction,
  onGenerateEmail,
  onSaveDraft,
}: OutreachViewProps) {
  const [targetProspectId, setTargetProspectId] = useState<number>(
    preselectedProspectId || prospects[0]?.id || 0
  );
  const [tone, setTone] = useState<OutreachDraft['tone']>('Consultative');
  const [selectedDraftId, setSelectedDraftId] = useState<number | null>(drafts[0]?.id || null);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editStatus, setEditStatus] = useState<OutreachDraft['status']>('Draft');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (preselectedProspectId && prospects.some((p) => p.id === preselectedProspectId)) {
      setTargetProspectId(preselectedProspectId);
    } else if (!prospects.some((p) => p.id === targetProspectId) && prospects[0]) {
      setTargetProspectId(prospects[0].id);
    }
  }, [preselectedProspectId, prospects]);

  const activeDraft = drafts.find((d) => d.id === selectedDraftId) || drafts[0] || null;

  useEffect(() => {
    if (activeDraft) {
      setSelectedDraftId(activeDraft.id);
      setEditSubject(activeDraft.subject);
      setEditBody(activeDraft.body);
      setEditStatus(activeDraft.status);
    }
  }, [activeDraft?.id]);

  async function handleCopy() {
    if (!activeDraft) return;
    await navigator.clipboard.writeText(`Subject: ${editSubject}\n\n${editBody}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      {/* Header & Generator Bar */}
      <div className="pb-4 border-b border-[#D5E8E7] space-y-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
            Personalised outreach · {activeProduct?.name}
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Generate grounded B2B emails referencing local prospect evidence and edit them before
            sending.
          </p>
        </div>

        <div className="flex flex-col md:flex-row md:items-center gap-3 bg-white border border-[#D5E8E7] rounded-lg p-4">
          <div className="flex-1 min-w-0">
            <label className="block text-xs text-[#57534E] mb-1">Target account</label>
            <select
              value={targetProspectId}
              onChange={(e) => setTargetProspectId(Number(e.target.value))}
              className="w-full px-3 py-1.5 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
            >
              {prospects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.company_name} — {p.contact_name} ({p.contact_role})
                  {p.score !== null ? ` · Score ${p.score}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#57534E] mb-1">Voice & structure</label>
            <div className="inline-flex items-center gap-1 p-0.5 bg-[#EEF7F6] rounded-md">
              {(['Consultative', 'Brief Executive', 'Technical Peer'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTone(t)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tone === t ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#57534E]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="md:self-end">
            <button
              type="button"
              disabled={!targetProspectId || busyAction === 'outreach_generate'}
              onClick={async () => {
                await onGenerateEmail(targetProspectId, tone);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5" />
              {busyAction === 'outreach_generate' ? 'Drafting email…' : 'Generate email'}
            </button>
          </div>
        </div>
      </div>

      {/* Drafts List + Composer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-[#D5E8E7] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D5E8E7]">
            <h2 className="text-sm font-semibold text-[#18181B]">
              Saved drafts ({drafts.length})
            </h2>
          </div>
          {drafts.length === 0 ? (
            <div className="p-6 text-xs text-[#78716C] text-center">
              No drafts generated for {activeProduct?.name} yet. Pick an account above and click
              “Generate email”.
            </div>
          ) : (
            <ul className="divide-y divide-[#EFECE6]">
              {drafts.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedDraftId(d.id)}
                    className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                      activeDraft?.id === d.id ? 'bg-[#EEF7F6]' : 'hover:bg-[#FAFAF8]'
                    }`}
                  >
                    <p className="text-sm font-medium text-[#18181B] truncate">
                      {d.prospect_company}
                    </p>
                    <p className="text-xs text-[#57534E] truncate mt-0.5">{d.subject}</p>
                    <p className="text-xs text-[#78716C] mt-1">
                      {d.tone} · {d.status} · <span className="font-mono">{d.engine_used}</span>
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-8 bg-white border border-[#D5E8E7] rounded-lg p-6">
          {!activeDraft ? (
            <div className="py-16 text-center text-sm text-[#78716C]">
              Select a draft or generate a personalised outreach email to review and edit it here.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
                <div>
                  <p className="text-sm font-semibold text-[#18181B]">
                    To: {activeDraft.contact_name} ({activeDraft.contact_role}) ·{' '}
                    {activeDraft.prospect_company}
                  </p>
                  <p className="text-xs text-[#78716C] font-mono mt-0.5">
                    {activeDraft.contact_email || 'No email on file'} · Generated via{' '}
                    {activeDraft.engine_used}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#EEF7F6] rounded-md hover:bg-[#E7E5DF] cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveDraft(activeDraft.id, {
                        subject: editSubject,
                        body: editBody,
                        status: editStatus,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" /> Save edits
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-[#57534E] mb-1">
                    Subject line
                  </label>
                  <input
                    value={editSubject}
                    onChange={(e) => setEditSubject(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E] mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as OutreachDraft['status'])}
                    className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md"
                  >
                    <option value="Draft">Draft</option>
                    <option value="Reviewed">Reviewed</option>
                    <option value="Ready">Ready</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#57534E] mb-1">Email body</label>
                <textarea
                  rows={11}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-[#FAFAF8] border border-[#D6D3CD] rounded-md leading-relaxed"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
