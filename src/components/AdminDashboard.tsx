import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import * as XLSX from 'xlsx';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, isAdminUser, OperationType } from '../firebase';
import { RagDocument, RagSearchMatch } from '../types/consultant';

interface AdminDashboardProps {
  user: User | null;
  refreshTrigger?: number;
}

type AdminTab = 'rag' | 'inquiries' | 'trips' | 'excel';

interface AdminInquiryRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  destination: string;
  message: string;
  createdAtLabel: string;
}

interface AdminItineraryRow {
  id: string;
  ownerId: string;
  title: string;
  destination: string;
  audience: string;
  createdAtLabel: string;
}

interface AdminUserRow {
  uid: string;
  displayName: string;
  email: string;
}

const STARTER_KB_TEXT = `Singapore Tourism & Transit Reference:
- Public Transit: Visitors can pay MRT and public bus fares directly via contactless Visa/Mastercard (SimplyGo) or an EZ-Link stored-value card.
- Indian & Vegetarian Dining Zones: Little India (Tekka Centre, Serangoon Road, Race Course Road) offers pure vegetarian South and North Indian restaurants, Jain-friendly kitchens, and walkable access to Farrer Park and Little India MRT stations.
- Family & Couple Anchors: Gardens by the Bay (Cloud Forest and Flower Dome), Sentosa (Universal Studios Singapore, S.E.A. Aquarium, beaches), Mandai Wildlife Reserve (Night Safari and Bird Paradise), and Marina Bay waterfront promenades.

Dubai Tourism & Transit Reference:
- Public Transit: Dubai Metro (Red & Green Lines), Dubai Tram, and traditional Dubai Creek wooden abras operate via the rechargeable Nol Card.
- Indian & Vegetarian Dining Zones: Bur Dubai (Meena Bazaar / Al Fahidi) and Al Karama feature extensive pure vegetarian, Gujarati, Rajasthani, and South Indian dining options, alongside metro access.
- Family & Couple Anchors: Downtown Dubai (Burj Khalifa, Dubai Mall, Dubai Fountain), Al Fahidi Historical Neighbourhood, Museum of the Future, Dubai Marina promenade, and Desert Conservation Reserve evening excursions.`;

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  refreshTrigger = 0,
}) => {
  const isAdmin = isAdminUser(user);

  const [activeTab, setActiveTab] = useState<AdminTab>('rag');
  const [docs, setDocs] = useState<RagDocument[]>([]);
  const [totalChunks, setTotalChunks] = useState(0);
  const [inquiries, setInquiries] = useState<AdminInquiryRow[]>([]);
  const [itineraries, setItineraries] = useState<AdminItineraryRow[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);

  const [loadingData, setLoadingData] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Upload form state
  const [kbTitle, setKbTitle] = useState('');
  const [kbTag, setKbTag] = useState<'Singapore' | 'Dubai' | 'General'>('General');
  const [kbFileName, setKbFileName] = useState('');
  const [kbText, setKbText] = useState('');
  const [kbBase64, setKbBase64] = useState('');
  const [kbMimeType, setKbMimeType] = useState('');

  // RAG retrieval tester state
  const [ragTestQuery, setRagTestQuery] = useState('');
  const [ragTestFilter, setRagTestFilter] = useState('All');
  const [ragMatches, setRagMatches] = useState<RagSearchMatch[]>([]);
  const [searchingRag, setSearchingRag] = useState(false);

  const buildInquiriesSheet = useCallback(() => {
    const rows = inquiries.map((inq) => ({
      ID: inq.id,
      'Full Name': inq.name,
      Email: inq.email,
      Destination: inq.destination,
      Message: inq.message,
      'Submitted Date': inq.createdAtLabel,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet['!cols'] = [
      { wch: 22 },
      { wch: 24 },
      { wch: 28 },
      { wch: 20 },
      { wch: 48 },
      { wch: 16 },
    ];
    return sheet;
  }, [inquiries]);

  const buildUsersSheet = useCallback(() => {
    const rows = usersList.map((u) => ({
      UID: u.uid,
      'Display Name': u.displayName,
      Email: u.email,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet['!cols'] = [{ wch: 30 }, { wch: 24 }, { wch: 30 }];
    return sheet;
  }, [usersList]);

  const handleDownloadInquiriesExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, buildInquiriesSheet(), 'Contact Inquiries');
    XLSX.writeFile(wb, 'contact-inquiries.xlsx');
  };

  const handleDownloadUsersExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, buildUsersSheet(), 'Registered Travellers');
    XLSX.writeFile(wb, 'registered-travellers.xlsx');
  };

  const loadAdminOverview = useCallback(async () => {
    if (!user || !isAdmin) return;
    setLoadingData(true);
    setErrorMsg(null);

    try {
      const token = await user.getIdToken();
      const ragRes = await fetch('/api/rag/docs', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (ragRes.ok) {
        const ragData = await ragRes.json();
        setDocs(ragData.docs || []);
        setTotalChunks(ragData.totalChunks || 0);
      }

      // Load Inquiries from server store + Firestore collectionGroup and deduplicate
      const mergedMap = new Map<string, AdminInquiryRow>();

      const serverInqRes = await fetch('/api/contact/inquiries', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (serverInqRes.ok) {
        const serverInqData = await serverInqRes.json();
        const items = Array.isArray(serverInqData.inquiries) ? serverInqData.inquiries : [];
        for (const item of items) {
          mergedMap.set(String(item.id), {
            id: String(item.id),
            userId: '',
            name: String(item.name || ''),
            email: String(item.email || ''),
            destination: String(item.destination || ''),
            message: String(item.message || ''),
            createdAtLabel: item.createdAt
              ? new Date(item.createdAt).toLocaleDateString()
              : 'Recent',
          });
        }
      }

      try {
        const inqQuery = query(
          collectionGroup(db, 'inquiries'),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
        const inqSnap = await getDocs(inqQuery);
        for (const d of inqSnap.docs) {
          const data = d.data();
          const ts = data.createdAt?.toDate ? data.createdAt.toDate() : null;
          mergedMap.set(d.id, {
            id: d.id,
            userId: String(data.ownerId || ''),
            name: String(data.name || ''),
            email: String(data.email || ''),
            destination: String(data.destination || ''),
            message: String(data.message || ''),
            createdAtLabel: ts ? ts.toLocaleDateString() : 'Recent',
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'inquiries');
      }

      setInquiries(Array.from(mergedMap.values()));

      // Load Saved Itineraries via collectionGroup
      try {
        const itinQuery = query(
          collectionGroup(db, 'itineraries'),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
        const itinSnap = await getDocs(itinQuery);
        setItineraries(
          itinSnap.docs.map((d) => {
            const data = d.data();
            const ts = data.createdAt?.toDate ? data.createdAt.toDate() : null;
            return {
              id: d.id,
              ownerId: String(data.ownerId || ''),
              title: String(data.title || ''),
              destination: String(data.destination || ''),
              audience: String(data.audience || ''),
              createdAtLabel: ts ? ts.toLocaleDateString() : 'Recent',
            };
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'itineraries');
      }

      // Load Users
      try {
        const usersSnap = await getDocs(query(collection(db, 'users'), limit(50)));
        setUsersList(
          usersSnap.docs.map((d) => {
            const data = d.data();
            return {
              uid: d.id,
              displayName: String(data.displayName || ''),
              email: String(data.email || ''),
            };
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin data.');
    } finally {
      setLoadingData(false);
    }
  }, [user, isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      loadAdminOverview();
    }
  }, [isAdmin, refreshTrigger, loadAdminOverview]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);
    setStatusMessage(null);
    setKbFileName(file.name);
    if (!kbTitle.trim()) {
      setKbTitle(file.name.replace(/\.[^.]+$/, ''));
    }

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setKbBase64(base64);
        setKbMimeType('application/pdf');
        setKbText('');
      };
      reader.readAsDataURL(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        setKbText(String(reader.result || ''));
        setKbBase64('');
        setKbMimeType('');
      };
      reader.readAsText(file);
    }
  };

  const uploadKnowledgePayload = async (payload: {
    title: string;
    destinationTag: 'Singapore' | 'Dubai' | 'General';
    fileName: string;
    textContent?: string;
    base64Data?: string;
    mimeType?: string;
  }) => {
    if (!user) return;
    setUploading(true);
    setErrorMsg(null);
    setStatusMessage(null);

    try {
      const token = await user.getIdToken();
      const response = await fetch('/api/rag/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to upload knowledge document.');
      }

      const uploadedDoc = data.doc as RagDocument;

      // Mirror metadata into Firestore /knowledge_docs/{docId}
      const fsPath = `knowledge_docs/${uploadedDoc.docId}`;
      try {
        await setDoc(doc(db, 'knowledge_docs', uploadedDoc.docId), {
          docId: uploadedDoc.docId,
          title: uploadedDoc.title.slice(0, 180),
          destinationTag: uploadedDoc.destinationTag,
          fileName: uploadedDoc.fileName.slice(0, 180),
          chunkCount: uploadedDoc.chunkCount,
          uploadedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, fsPath);
      }

      setDocs((prev) => [uploadedDoc, ...prev]);
      setTotalChunks(data.totalChunks || 0);
      setStatusMessage(
        `Indexed "${uploadedDoc.title}" into ${uploadedDoc.chunkCount} vector chunks.`
      );
      setKbTitle('');
      setKbFileName('');
      setKbText('');
      setKbBase64('');
      setKbMimeType('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbTitle.trim()) {
      setErrorMsg('Enter a document title before uploading.');
      return;
    }
    if (!kbText.trim() && !kbBase64) {
      setErrorMsg('Select a file (.txt, .md, .csv, .json, .pdf) or paste reference text.');
      return;
    }

    await uploadKnowledgePayload({
      title: kbTitle.trim(),
      destinationTag: kbTag,
      fileName: kbFileName || `${kbTitle.trim()}.txt`,
      textContent: kbText.trim() || undefined,
      base64Data: kbBase64 || undefined,
      mimeType: kbMimeType || undefined,
    });
  };

  const handleLoadStarterPack = async () => {
    await uploadKnowledgePayload({
      title: 'Singapore & Dubai Verified Transit & Dining Guide',
      destinationTag: 'General',
      fileName: 'sg-dxb-verified-guide.txt',
      textContent: STARTER_KB_TEXT,
    });
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!user) return;
    setErrorMsg(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/rag/docs/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed.');

      try {
        await deleteDoc(doc(db, 'knowledge_docs', docId));
      } catch {
        // Ignore if metadata doc was absent
      }

      setDocs(data.docs || []);
      setTotalChunks(data.totalChunks || 0);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete document.');
    }
  };

  const handleDeleteInquiry = async (userId: string, inquiryId: string) => {
    if (user) {
      try {
        const token = await user.getIdToken();
        await fetch(`/api/contact/inquiries/${encodeURIComponent(inquiryId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Continue to Firestore cleanup
      }
    }

    if (userId) {
      const path = `users/${userId}/inquiries/${inquiryId}`;
      try {
        await deleteDoc(doc(db, 'users', userId, 'inquiries', inquiryId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }

    setInquiries((prev) => prev.filter((item) => item.id !== inquiryId));
  };

  const handleTestRagSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !ragTestQuery.trim()) return;
    setSearchingRag(true);
    setErrorMsg(null);

    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/rag/query', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          queryText: ragTestQuery.trim(),
          destinationFilter: ragTestFilter,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'RAG query failed.');
      setRagMatches(data.matches || []);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to run retrieval test.');
    } finally {
      setSearchingRag(false);
    }
  };

  if (!user || !isAdmin) {
    return null;
  }

  return (
    <section id="admin" className="mx-auto max-w-[1280px] px-6 py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Admin Dashboard
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Knowledge Base RAG uploads, contact inquiries, and saved itineraries.
            </p>
          </div>

          <button
            type="button"
            onClick={loadAdminOverview}
            disabled={loadingData}
            className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {loadingData ? 'Refreshing...' : 'Refresh Data'}
          </button>
        </div>

        <div className="mt-6 space-y-8">
            {/* KPI Summary Row */}
            <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-6 md:grid-cols-4">
              <div>
                <p className="text-xs text-slate-500">Knowledge Docs</p>
                <p className="font-mono mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {docs.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Indexed RAG Chunks</p>
                <p className="font-mono mt-1 text-2xl font-bold text-[#1D4ED8] tabular-nums">
                  {totalChunks}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Contact Inquiries</p>
                <p className="font-mono mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {inquiries.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Registered Travellers</p>
                <p className="font-mono mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {usersList.length}
                </p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            {statusMessage && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{statusMessage}</span>
              </div>
            )}

            {/* Admin Tabs */}
            <div
              role="tablist"
              aria-label="Admin dashboard sections"
              className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'rag'}
                onClick={() => setActiveTab('rag')}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'rag'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Knowledge Base (RAG)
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
                Contact Inquiries ({inquiries.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'trips'}
                onClick={() => setActiveTab('trips')}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'trips'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Saved Plans & Users ({itineraries.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'excel'}
                onClick={() => setActiveTab('excel')}
                className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'excel'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Excel Download
              </button>
            </div>

            {/* TAB 1: KNOWLEDGE BASE & RAG UPLOAD */}
            {activeTab === 'rag' && (
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
                <div className="space-y-6 lg:col-span-5">
                  <form
                    onSubmit={handleUploadSubmit}
                    className="rounded-xl border border-slate-200 p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        Upload Knowledge Document
                      </h3>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={handleLoadStarterPack}
                        className="text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        Load Starter Pack
                      </button>
                    </div>

                    <div>
                      <label
                        htmlFor="kb-title"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Document Title
                      </label>
                      <input
                        id="kb-title"
                        type="text"
                        value={kbTitle}
                        onChange={(e) => setKbTitle(e.target.value)}
                        placeholder="e.g., Singapore Vegetarian Dining Directory"
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="kb-tag"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Destination Scope
                      </label>
                      <select
                        id="kb-tag"
                        value={kbTag}
                        onChange={(e) =>
                          setKbTag(e.target.value as 'Singapore' | 'Dubai' | 'General')
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                      >
                        <option value="General">General (Singapore & Dubai)</option>
                        <option value="Singapore">Singapore</option>
                        <option value="Dubai">Dubai</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="kb-file"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Upload File (.txt, .md, .csv, .json, .pdf)
                      </label>
                      <input
                        id="kb-file"
                        type="file"
                        accept=".txt,.md,.csv,.json,.pdf"
                        onChange={handleFileChange}
                        className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-100"
                      />
                      {kbFileName && (
                        <p className="mt-1 font-mono text-[11px] text-slate-500">
                          Selected: {kbFileName}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="kb-text"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Or Paste Knowledge Content
                      </label>
                      <textarea
                        id="kb-text"
                        rows={5}
                        value={kbText}
                        onChange={(e) => {
                          setKbText(e.target.value);
                          setKbBase64('');
                          setKbMimeType('');
                        }}
                        placeholder="Paste attraction notes, hotel area policies, transit tips, or local guides..."
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={uploading}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
                    >
                      {uploading ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Embedding & Indexing...</span>
                        </>
                      ) : (
                        <>
                          <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Upload & Index for RAG</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>

                <div className="space-y-6 lg:col-span-7">
                  {/* Indexed Knowledge Documents */}
                  <div className="rounded-xl border border-slate-200 p-5">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Indexed Knowledge Base Documents
                    </h3>

                    {docs.length === 0 ? (
                      <div className="py-8 text-center">
                        <Database className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
                        <p className="mt-2 text-xs text-slate-500">
                          No knowledge documents indexed yet. Upload a guide or click Load Starter
                          Pack to activate RAG retrieval in the Travel Assistant.
                        </p>
                      </div>
                    ) : (
                      <div className="mt-4 overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="border-b border-slate-200 text-slate-500">
                            <tr>
                              <th className="py-2 pr-3">Title</th>
                              <th className="py-2 pr-3">Scope</th>
                              <th className="py-2 pr-3 text-right">Chunks</th>
                              <th className="py-2 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {docs.map((d) => (
                              <tr key={d.docId}>
                                <td className="py-2.5 pr-3">
                                  <p className="font-semibold text-slate-900">{d.title}</p>
                                  <p className="font-mono text-[11px] text-slate-500">
                                    {d.fileName}
                                  </p>
                                </td>
                                <td className="py-2.5 pr-3 text-slate-600">{d.destinationTag}</td>
                                <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-900">
                                  {d.chunkCount}
                                </td>
                                <td className="py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteDoc(d.docId)}
                                    aria-label={`Delete ${d.title}`}
                                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* RAG Retrieval Tester */}
                  <div className="rounded-xl border border-slate-200 p-5">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Test Semantic Retrieval
                    </h3>
                    <form onSubmit={handleTestRagSearch} className="mt-3 flex flex-wrap gap-2">
                      <div className="relative flex-1 min-w-[200px]">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={ragTestQuery}
                          onChange={(e) => setRagTestQuery(e.target.value)}
                          placeholder="Query indexed embeddings..."
                          className="w-full rounded-lg border border-slate-200 py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                        />
                      </div>
                      <select
                        aria-label="Filter RAG test scope"
                        value={ragTestFilter}
                        onChange={(e) => setRagTestFilter(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
                      >
                        <option value="All">All Scopes</option>
                        <option value="Singapore">Singapore</option>
                        <option value="Dubai">Dubai</option>
                      </select>
                      <button
                        type="submit"
                        disabled={searchingRag || !ragTestQuery.trim()}
                        className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        {searchingRag ? 'Searching...' : 'Retrieve'}
                      </button>
                    </form>

                    {ragMatches.length > 0 && (
                      <div className="mt-4 space-y-2.5">
                        {ragMatches.map((m) => (
                          <div
                            key={m.chunkId}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between text-slate-500">
                              <span className="font-semibold text-slate-900">
                                {m.docTitle} · {m.destinationTag}
                              </span>
                              <span className="font-mono text-[#1D4ED8] tabular-nums">
                                score {m.score}
                              </span>
                            </div>
                            <p className="mt-1.5 leading-relaxed text-slate-700">{m.text}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: CONTACT INQUIRIES */}
            {activeTab === 'inquiries' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center gap-2.5">
                    <FileSpreadsheet
                      className="h-5 w-5 shrink-0 text-[#1D4ED8]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-slate-900">
                        Export Contact Form Details
                      </p>
                      <p className="text-xs text-slate-600">
                        Download all submitted contact inquiries as an Excel spreadsheet (.xlsx).
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={inquiries.length === 0}
                    onClick={handleDownloadInquiriesExcel}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Excel (.xlsx)</span>
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  {inquiries.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">
                      No persisted contact inquiries yet.
                    </p>
                  ) : (
                    <table className="w-full border-collapse text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Traveller</th>
                          <th className="px-4 py-3">Destination</th>
                          <th className="px-4 py-3">Message</th>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {inquiries.map((inq) => (
                          <tr key={inq.id}>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">{inq.name}</p>
                              <p className="text-xs text-slate-500">{inq.email}</p>
                            </td>
                            <td className="px-4 py-3 text-xs font-medium text-[#1D4ED8]">
                              {inq.destination}
                            </td>
                            <td className="max-w-md px-4 py-3 text-xs text-slate-700">
                              {inq.message}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums">
                              {inq.createdAtLabel}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteInquiry(inq.userId, inq.id)}
                                aria-label={`Delete inquiry from ${inq.name}`}
                                className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: SAVED PLANS & USERS */}
            {activeTab === 'trips' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-5">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Saved Travel Assistant Plans ({itineraries.length})
                  </h3>
                  {itineraries.length === 0 ? (
                    <p className="py-6 text-xs text-slate-500">No saved plans yet.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-slate-100 text-xs">
                      {itineraries.map((it) => (
                        <li key={it.id} className="flex items-center justify-between py-2.5">
                          <div>
                            <p className="font-semibold text-slate-900">{it.title}</p>
                            <p className="text-slate-500">
                              {it.destination} · {it.audience}
                            </p>
                          </div>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {it.createdAtLabel}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Registered Travellers ({usersList.length})
                    </h3>
                    <button
                      type="button"
                      disabled={usersList.length === 0}
                      onClick={handleDownloadUsersExcel}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Excel (.xlsx)</span>
                    </button>
                  </div>
                  {usersList.length === 0 ? (
                    <p className="py-6 text-xs text-slate-500">No registered profiles yet.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-slate-100 text-xs">
                      {usersList.map((u) => (
                        <li key={u.uid} className="flex items-center justify-between py-2.5">
                          <div>
                            <p className="font-semibold text-slate-900">{u.displayName}</p>
                            <p className="text-slate-500">{u.email}</p>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400">
                            {u.uid.slice(0, 8)}...
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: EXCEL DOWNLOAD */}
            {activeTab === 'excel' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Contact Form Inquiries (.xlsx)
                    </h3>
                    <p className="mt-1 text-xs text-slate-600">
                      Exports {inquiries.length} submitted contact inquiry record(s) with full name,
                      email, destination, message, and date.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={inquiries.length === 0}
                    onClick={handleDownloadInquiriesExcel}
                    className="inline-flex w-fit items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Contact Inquiries</span>
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Registered Travellers (.xlsx)
                    </h3>
                    <p className="mt-1 text-xs text-slate-600">
                      Exports {usersList.length} registered user profile(s).
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={usersList.length === 0}
                    onClick={handleDownloadUsersExcel}
                    className="inline-flex w-fit items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download Travellers</span>
                  </button>
                </div>
              </div>
            )}
        </div>
      </div>
    </section>
  );
};
