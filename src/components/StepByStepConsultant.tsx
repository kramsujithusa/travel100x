import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Download,
  ExternalLink,
  Info,
  Loader2,
  Minus,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { INTEREST_OPTIONS, SAMPLE_PRESETS } from '../data/destinations';
import {
  AudienceProfile,
  BudgetTier,
  ChatTurn,
  ConsultationIntake,
  DestinationChoice,
  GroundingSource,
  SavedConsultation,
} from '../types/consultant';
import { MarkdownBriefRenderer } from './MarkdownBriefRenderer';

interface StepByStepConsultantProps {
  user: User | null;
  intake: ConsultationIntake;
  onChangeIntake: (next: ConsultationIntake) => void;
  savedConsultations: SavedConsultation[];
  activeConsultationId: string | null;
  onSelectConsultation: (id: string) => void;
  onSaveConsultation: (consultation: SavedConsultation, isNew: boolean) => Promise<void> | void;
  onDeleteConsultation: (id: string) => Promise<void> | void;
  onResetIntake: () => void;
  onGoogleAuth: () => void;
}

const DESTINATIONS: DestinationChoice[] = ['Singapore', 'Dubai', 'Singapore + Dubai'];
const AUDIENCES: AudienceProfile[] = [
  'Couples',
  'Indian Travellers & Families',
  'Solo Travellers',
];
const BUDGET_TIERS: BudgetTier[] = [
  'Value / Budget',
  'Mid-Range Comfort',
  'Luxury / Premium',
];
const CURRENCIES: Array<'USD' | 'INR' | 'SGD' | 'AED'> = ['USD', 'INR', 'SGD', 'AED'];

export const StepByStepConsultant: React.FC<StepByStepConsultantProps> = ({
  user,
  intake,
  onChangeIntake,
  savedConsultations,
  activeConsultationId,
  onSelectConsultation,
  onSaveConsultation,
  onDeleteConsultation,
  onResetIntake,
  onGoogleAuth,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [followUpText, setFollowUpText] = useState('');

  const activeConsultation = useMemo(
    () => savedConsultations.find((c) => c.id === activeConsultationId) || null,
    [savedConsultations, activeConsultationId]
  );

  const missingChecklist = useMemo(() => {
    const missing: string[] = [];
    if (!intake.startDate || !intake.endDate) {
      missing.push('Travel start and end dates are not set yet');
    }
    if (!intake.budgetAmount.trim()) {
      missing.push('Numeric budget ceiling is unspecified (tier only)');
    }
    if (!intake.departureCity.trim()) {
      missing.push('Departure city / passport context not provided');
    }
    if (intake.interests.length === 0) {
      missing.push('No specific activity interests selected');
    }
    return missing;
  }, [intake]);

  const toggleInterest = (interest: string) => {
    const exists = intake.interests.includes(interest);
    onChangeIntake({
      ...intake,
      interests: exists
        ? intake.interests.filter((item) => item !== interest)
        : [...intake.interests, interest],
    });
  };

  const handleGenerateConsultation = async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/consult', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intake }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to reach the travel assistant service.');
      }

      const now = new Date().toISOString();
      const userTurn: ChatTurn = {
        role: 'user',
        text: data.userPromptText || `${intake.destination} for ${intake.audience}`,
        timestamp: now,
      };
      const modelTurn: ChatTurn = {
        role: 'model',
        text: data.text,
        sources: (data.sources || []) as GroundingSource[],
        ragCitations: data.ragCitations || [],
        timestamp: now,
      };

      const newConsultation: SavedConsultation = {
        id: `plan-${Date.now()}`,
        title: `${intake.destination} · ${intake.audience}`,
        intake: { ...intake },
        turns: [userTurn, modelTurn],
        updatedAt: now,
      };

      await onSaveConsultation(newConsultation, true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to generate travel plan.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConsultation || !followUpText.trim() || isLoading) return;

    const trimmed = followUpText.trim();
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const historyPayload = activeConsultation.turns.map((t) => ({
        role: t.role,
        text: t.text,
      }));

      const response = await fetch('/api/consult', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          history: historyPayload,
          followUpMessage: trimmed,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to process follow-up question.');
      }

      const now = new Date().toISOString();
      const updatedConsultation: SavedConsultation = {
        ...activeConsultation,
        turns: [
          ...activeConsultation.turns,
          { role: 'user', text: trimmed, timestamp: now },
          {
            role: 'model',
            text: data.text,
            sources: (data.sources || []) as GroundingSource[],
            ragCitations: data.ragCitations || [],
            timestamp: now,
          },
        ],
        updatedAt: now,
      };

      await onSaveConsultation(updatedConsultation, false);
      setFollowUpText('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to send follow-up.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportBrief = () => {
    if (!activeConsultation) return;
    const latestModelTurn = [...activeConsultation.turns]
      .reverse()
      .find((t) => t.role === 'model');
    if (!latestModelTurn) return;

    const lines = [
      `SINGAPORE & DUBAI TRAVEL ASSISTANT BRIEF`,
      `==================================================`,
      `Profile: ${activeConsultation.intake.audience}`,
      `Destination: ${activeConsultation.intake.destination}`,
      `Party: ${activeConsultation.intake.travelersCount} Adults, ${activeConsultation.intake.childrenCount} Children`,
      `Dates: ${
        activeConsultation.intake.startDate && activeConsultation.intake.endDate
          ? `${activeConsultation.intake.startDate} to ${activeConsultation.intake.endDate}`
          : 'Not specified'
      }`,
      `Budget: ${activeConsultation.intake.budgetTier} ${
        activeConsultation.intake.budgetAmount
          ? `(${activeConsultation.intake.budgetAmount} ${activeConsultation.intake.budgetCurrency})`
          : ''
      }`,
      ``,
      latestModelTurn.text,
    ];

    if (latestModelTurn.sources && latestModelTurn.sources.length > 0) {
      lines.push(
        '',
        'VERIFIED REFERENCE SOURCES',
        '--------------------------------------------------'
      );
      for (const s of latestModelTurn.sources) {
        lines.push(`- ${s.title}: ${s.uri}`);
      }
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `travel-assistant-${activeConsultation.id}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section id="travel-assistant" className="mx-auto max-w-[1280px] px-6 py-10">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Travel Assistant
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Singapore & Dubai trip planning for couples, Indian travellers and families, and solo
            travellers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                onChangeIntake(preset.intake);
                setStep(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* LEFT: Step-by-Step Intake */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <h3 className="font-display text-base font-bold text-slate-900">Trip Inputs</h3>
            <button
              type="button"
              onClick={() => {
                onResetIntake();
                setStep(1);
              }}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Travel assistant steps"
            className="mt-4 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1"
          >
            {[
              { num: 1 as const, label: '01. Party' },
              { num: 2 as const, label: '02. Dates & Budget' },
              { num: 3 as const, label: '03. Interests' },
            ].map((item) => (
              <button
                key={item.num}
                type="button"
                role="tab"
                aria-selected={step === item.num}
                onClick={() => setStep(item.num)}
                className={`rounded-md px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  step === item.num
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {step === 1 && (
            <div className="mt-6 space-y-5">
              <div>
                <span className="block text-xs font-semibold text-slate-700">Destination</span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {DESTINATIONS.map((dest) => {
                    const selected = intake.destination === dest;
                    return (
                      <button
                        key={dest}
                        type="button"
                        onClick={() => onChangeIntake({ ...intake, destination: dest })}
                        className={`rounded-lg border px-2.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8]'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {dest}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  Traveller Profile
                </span>
                <div className="mt-2 space-y-2">
                  {AUDIENCES.map((aud) => {
                    const selected = intake.audience === aud;
                    return (
                      <button
                        key={aud}
                        type="button"
                        onClick={() =>
                          onChangeIntake({
                            ...intake,
                            audience: aud,
                            travelersCount:
                              aud === 'Solo Travellers'
                                ? 1
                                : aud === 'Couples'
                                  ? 2
                                  : Math.max(2, intake.travelersCount),
                            childrenCount:
                              aud === 'Indian Travellers & Families' ? intake.childrenCount : 0,
                          })
                        }
                        className={`flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span>{aud}</span>
                        {selected && (
                          <CheckCircle2 className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="block text-xs font-semibold text-slate-700">Adults</span>
                  <div className="mt-1.5 flex items-center justify-between rounded-lg border border-slate-200 px-2 py-1.5">
                    <button
                      type="button"
                      aria-label="Decrease adults"
                      onClick={() =>
                        onChangeIntake({
                          ...intake,
                          travelersCount: Math.max(1, intake.travelersCount - 1),
                        })
                      }
                      className="rounded p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {intake.travelersCount}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase adults"
                      onClick={() =>
                        onChangeIntake({
                          ...intake,
                          travelersCount: Math.min(12, intake.travelersCount + 1),
                        })
                      }
                      className="rounded p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700">Children</span>
                  <div className="mt-1.5 flex items-center justify-between rounded-lg border border-slate-200 px-2 py-1.5">
                    <button
                      type="button"
                      aria-label="Decrease children"
                      onClick={() =>
                        onChangeIntake({
                          ...intake,
                          childrenCount: Math.max(0, intake.childrenCount - 1),
                        })
                      }
                      className="rounded p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {intake.childrenCount}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase children"
                      onClick={() =>
                        onChangeIntake({
                          ...intake,
                          childrenCount: Math.min(10, intake.childrenCount + 1),
                        })
                      }
                      className="rounded p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <span>Next: Dates & Budget</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="start-date" className="block text-xs font-semibold text-slate-700">
                    Arrival Date
                  </label>
                  <input
                    id="start-date"
                    type="date"
                    value={intake.startDate}
                    onChange={(e) => onChangeIntake({ ...intake, startDate: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="end-date" className="block text-xs font-semibold text-slate-700">
                    Departure Date
                  </label>
                  <input
                    id="end-date"
                    type="date"
                    value={intake.endDate}
                    onChange={(e) => onChangeIntake({ ...intake, endDate: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="departure-city"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Origin City
                </label>
                <input
                  id="departure-city"
                  type="text"
                  value={intake.departureCity}
                  onChange={(e) => onChangeIntake({ ...intake, departureCity: e.target.value })}
                  placeholder="e.g., Mumbai, India or London, UK"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700">Budget Tier</span>
                <div className="mt-2 grid grid-cols-1 gap-2">
                  {BUDGET_TIERS.map((tier) => {
                    const selected = intake.budgetTier === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => onChangeIntake({ ...intake, budgetTier: tier })}
                        className={`flex items-center justify-between rounded-lg border px-3.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8]'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span>{tier}</span>
                        {selected && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="budget-amount"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Target Budget (optional)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="budget-amount"
                    type="number"
                    min={0}
                    value={intake.budgetAmount}
                    onChange={(e) => onChangeIntake({ ...intake, budgetAmount: e.target.value })}
                    placeholder="e.g., 2500"
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <select
                    aria-label="Budget currency"
                    value={intake.budgetCurrency}
                    onChange={(e) =>
                      onChangeIntake({
                        ...intake,
                        budgetCurrency: e.target.value as 'USD' | 'INR' | 'SGD' | 'AED',
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <span>Next: Interests</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="mt-6 space-y-5">
              <div>
                <span className="block text-xs font-semibold text-slate-700">Interests</span>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {INTEREST_OPTIONS.map((interest) => {
                    const active = intake.interests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        onClick={() => toggleInterest(interest)}
                        className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8] font-semibold'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {interest}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="dietary-notes"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Dietary, Mobility & Room Notes
                </label>
                <textarea
                  id="dietary-notes"
                  rows={3}
                  value={intake.dietaryOrNotes}
                  onChange={(e) => onChangeIntake({ ...intake, dietaryOrNotes: e.target.value })}
                  placeholder="e.g., Pure vegetarian meals, adjoining rooms, or relaxed pace."
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>
              </div>
            </div>
          )}

          <div className="mt-6 border-t border-slate-200 pt-5">
            {missingChecklist.length > 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                  <Info className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>Missing Information ({missingChecklist.length})</span>
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-800">
                  {missingChecklist.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>All core inputs provided.</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerateConsultation}
              disabled={isLoading}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer disabled:cursor-wait"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Generating Travel Plan...</span>
                </>
              ) : (
                <span>Generate Travel Plan</span>
              )}
            </button>
          </div>
        </div>

        {/* RIGHT: Travel Assistant Response */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Recommended Itinerary & Guidance
              </h3>
              <p className="text-xs text-slate-500">
                {user
                  ? 'Saved to your Google account'
                  : 'Sign in with Google to save plans across devices'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!user && (
                <button
                  type="button"
                  onClick={onGoogleAuth}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-[#1D4ED8]/5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Save with Google
                </button>
              )}

              {savedConsultations.length > 0 && (
                <select
                  aria-label="Saved plans"
                  value={activeConsultation?.id || ''}
                  onChange={(e) => onSelectConsultation(e.target.value)}
                  className="max-w-[200px] truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
                >
                  {savedConsultations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              )}

              {activeConsultation && (
                <>
                  <button
                    type="button"
                    onClick={handleExportBrief}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteConsultation(activeConsultation.id)}
                    aria-label="Delete active plan"
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">Unable to complete request</p>
                <p className="mt-1 text-xs">{errorMessage}</p>
              </div>
            </div>
          )}

          {isLoading && !activeConsultation ? (
            <div className="mt-6 space-y-4 py-6" aria-live="polite">
              <div className="h-5 w-48 animate-pulse rounded bg-slate-200" />
              <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
              <div className="mt-6 h-5 w-56 animate-pulse rounded bg-slate-200" />
              <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
            </div>
          ) : !activeConsultation ? (
            <div className="py-12 text-center">
              <Compass className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
              <p className="font-display mt-4 text-base font-semibold text-slate-900">
                Enter your Singapore or Dubai trip details
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Complete Steps 1–3 on the left and click Generate Travel Plan to receive a
                structured destination overview, recommended attractions, hotel recommendations, and
                budget travel strategy.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-6">
              {activeConsultation.turns.map((turn, idx) => {
                if (turn.role === 'user' && idx === 0) {
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600"
                    >
                      <span className="font-semibold text-slate-900">Trip Request: </span>
                      <span>
                        {activeConsultation.intake.destination} ·{' '}
                        {activeConsultation.intake.audience} ·{' '}
                        <span className="font-mono tabular-nums">
                          {activeConsultation.intake.travelersCount} adults
                          {activeConsultation.intake.childrenCount > 0
                            ? `, ${activeConsultation.intake.childrenCount} children`
                            : ''}
                        </span>{' '}
                        · {activeConsultation.intake.budgetTier}
                      </span>
                    </div>
                  );
                }

                if (turn.role === 'user') {
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-[#1D4ED8]/25 bg-[#1D4ED8]/5 px-4 py-3 text-sm text-slate-900"
                    >
                      <p className="text-xs font-semibold text-[#1D4ED8]">Follow-Up</p>
                      <p className="mt-1">{turn.text}</p>
                    </div>
                  );
                }

                return (
                  <div key={idx} className="space-y-4">
                    <MarkdownBriefRenderer content={turn.text} />

                    {turn.ragCitations && turn.ragCitations.length > 0 && (
                      <div className="rounded-lg border border-[#1D4ED8]/20 bg-[#1D4ED8]/5 p-4">
                        <p className="text-xs font-semibold text-slate-900">
                          Knowledge Base Sources Used ({turn.ragCitations.length})
                        </p>
                        <ul className="mt-2 space-y-2">
                          {turn.ragCitations.map((cit, cIdx) => (
                            <li key={`${cit.docTitle}-${cIdx}`} className="text-xs text-slate-700">
                              <span className="font-semibold text-slate-900">{cit.docTitle}</span>
                              <span className="text-slate-500">
                                {' '}
                                · {cit.destinationTag} ·{' '}
                                <span className="font-mono tabular-nums">
                                  relevance {cit.score}
                                </span>
                              </span>
                              <p className="mt-0.5 text-slate-600">{cit.excerpt}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {turn.sources && turn.sources.length > 0 && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                        <p className="text-xs font-semibold text-slate-700">Reference Sources</p>
                        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
                          {turn.sources.map((src) => (
                            <li key={src.uri}>
                              <a
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline"
                              >
                                <span className="max-w-[240px] truncate">{src.title}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}

              <form onSubmit={handleSendFollowUp} className="border-t border-slate-200 pt-5">
                <label
                  htmlFor="followup-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Follow-Up Question
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="followup-input"
                    type="text"
                    value={followUpText}
                    onChange={(e) => setFollowUpText(e.target.value)}
                    disabled={isLoading}
                    placeholder="Answer missing questions or refine dates, hotels, or meals..."
                    className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-50"
                  />
                  <button
                    type="submit"
                    disabled={isLoading || !followUpText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Send</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
