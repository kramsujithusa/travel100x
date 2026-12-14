import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Compass,
  Download,
  ExternalLink,
  Mail,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, isAdminUser, OperationType } from '../firebase';
import { SavedConsultation } from '../types/consultant';

interface UserDashboardProps {
  user: User | null;
  savedConsultations: SavedConsultation[];
  refreshTrigger?: number;
  onOpenInAssistant: (id: string) => void;
  onDeleteConsultation: (id: string) => Promise<void> | void;
}

interface UserInquiry {
  id: string;
  destination: string;
  message: string;
  createdAtLabel: string;
}

export const UserDashboard: React.FC<UserDashboardProps> = ({
  user,
  savedConsultations,
  refreshTrigger = 0,
  onOpenInAssistant,
  onDeleteConsultation,
}) => {
  const [activeTab, setActiveTab] = useState<'plans' | 'inquiries'>('plans');
  const [myInquiries, setMyInquiries] = useState<UserInquiry[]>([]);
  const [loadingInquiries, setLoadingInquiries] = useState(false);

  const loadMyInquiries = useCallback(async () => {
    if (!user) return;
    setLoadingInquiries(true);
    const path = `users/${user.uid}/inquiries`;
    try {
      const q = query(
        collection(db, 'users', user.uid, 'inquiries'),
        where('ownerId', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(25)
      );
      const snap = await getDocs(q);
      setMyInquiries(
        snap.docs.map((d) => {
          const data = d.data();
          const ts = data.createdAt?.toDate ? data.createdAt.toDate() : null;
          return {
            id: d.id,
            destination: String(data.destination || ''),
            message: String(data.message || ''),
            createdAtLabel: ts ? ts.toLocaleDateString() : 'Recent',
          };
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    } finally {
      setLoadingInquiries(false);
    }
  }, [user]);

  useEffect(() => {
    if (user && !isAdminUser(user)) {
      loadMyInquiries();
    } else {
      setMyInquiries([]);
    }
  }, [user, refreshTrigger, loadMyInquiries]);

  const handleDownloadPlan = (plan: SavedConsultation) => {
    const latestBrief =
      [...plan.turns].reverse().find((t) => t.role === 'model')?.text || '';
    if (!latestBrief) return;

    const blob = new Blob([`${plan.title}\n\n${latestBrief}`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${plan.id}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!user || isAdminUser(user)) {
    return null;
  }

  return (
    <section id="user-dashboard" className="mx-auto max-w-[1280px] px-6 py-10">
      <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              User Dashboard
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Manage your saved Singapore & Dubai plans and track submitted contact inquiries.
            </p>
          </div>

          <button
            type="button"
            onClick={loadMyInquiries}
            disabled={loadingInquiries}
            className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {loadingInquiries ? 'Syncing...' : 'Sync Account'}
          </button>
        </div>

        <div className="mt-6 space-y-6">
            {/* User Account & Stats Strip */}
            <div className="grid grid-cols-1 gap-4 border-b border-slate-200 pb-6 sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Account</p>
                <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                  {user.displayName || user.email}
                </p>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Saved Travel Plans</p>
                <p className="font-mono mt-1 text-2xl font-bold text-[#1D4ED8] tabular-nums">
                  {savedConsultations.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Submitted Inquiries</p>
                <p className="font-mono mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {myInquiries.length}
                </p>
              </div>
            </div>

            {/* Tabs */}
            <div
              role="tablist"
              aria-label="User dashboard sections"
              className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'plans'}
                onClick={() => setActiveTab('plans')}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'plans'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Saved Plans ({savedConsultations.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'inquiries'}
                onClick={() => setActiveTab('inquiries')}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'inquiries'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Inquiries ({myInquiries.length})
              </button>
            </div>

            {activeTab === 'plans' && (
              <div>
                {savedConsultations.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 py-10 text-center">
                    <Compass className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      No saved itineraries yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Generate a trip plan in the Travel Assistant above and it will automatically
                      sync here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {savedConsultations.map((plan) => (
                      <div
                        key={plan.id}
                        className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="font-display text-sm font-semibold text-slate-900">
                            {plan.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {plan.intake.destination} · {plan.intake.audience}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenInAssistant(plan.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer"
                          >
                            <span>Open in Assistant</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPlan(plan)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Export</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteConsultation(plan.id)}
                            aria-label={`Delete ${plan.title}`}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'inquiries' && (
              <div>
                {myInquiries.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 py-10 text-center">
                    <Mail className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      No contact inquiries submitted yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Submissions made via the Contact Form while signed in appear here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {myInquiries.map((inq) => (
                      <div key={inq.id} className="p-4">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#1D4ED8]">{inq.destination}</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {inq.createdAtLabel}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-700">{inq.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
        </div>
      </div>
    </section>
  );
};
