import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { AdminDashboard } from './components/AdminDashboard';
import { ContactFormSection } from './components/ContactFormSection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeSection } from './components/HomeSection';
import { StepByStepConsultant } from './components/StepByStepConsultant';
import { AppView, TopNav } from './components/TopNav';
import { UserDashboard } from './components/UserDashboard';
import { DEFAULT_INTAKE } from './data/destinations';
import {
  auth,
  db,
  ensureUserProfile,
  handleFirestoreError,
  isAdminUser,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  ConsultationIntake,
  SavedConsultation,
} from './types/consultant';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>('home');
  const [intake, setIntake] = useState<ConsultationIntake>(DEFAULT_INTAKE);
  const [savedConsultations, setSavedConsultations] = useState<SavedConsultation[]>([]);
  const [activeConsultationId, setActiveConsultationId] = useState<string | null>(null);
  const [inquiryRefreshKey, setInquiryRefreshKey] = useState(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setSavedConsultations([]);
        setActiveConsultationId(null);
        setActiveView((prev) =>
          prev === 'user-dashboard' || prev === 'admin' ? 'home' : prev
        );
        return;
      }

      if (isAdminUser(nextUser)) {
        setActiveView((prev) => (prev === 'user-dashboard' ? 'admin' : prev));
      } else {
        setActiveView((prev) => (prev === 'admin' ? 'user-dashboard' : prev));
      }

      try {
        await ensureUserProfile(nextUser);
        const path = `users/${nextUser.uid}/itineraries`;
        try {
          const q = query(
            collection(db, 'users', nextUser.uid, 'itineraries'),
            where('ownerId', '==', nextUser.uid),
            orderBy('createdAt', 'desc'),
            limit(25)
          );
          const snap = await getDocs(q);
          const loaded: SavedConsultation[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              title: String(data.title || `${data.destination} · ${data.audience}`),
              intake: {
                ...DEFAULT_INTAKE,
                destination: data.destination || 'Singapore',
                audience: data.audience || 'Indian Travellers & Families',
              },
              turns: [
                {
                  role: 'model',
                  text: String(data.briefText || ''),
                  timestamp: new Date().toISOString(),
                },
              ],
              updatedAt: new Date().toISOString(),
            };
          });
          if (loaded.length > 0) {
            setSavedConsultations(loaded);
            setActiveConsultationId(loaded[0].id);
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      } catch (err) {
        console.error('Auth sync error:', err);
      }
    });
    return unsubscribe;
  }, []);

  const handleGoogleAuth = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
      setSavedConsultations([]);
      setActiveConsultationId(null);
      setActiveView((prev) =>
        prev === 'user-dashboard' || prev === 'admin' ? 'home' : prev
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign out failed.';
      setAuthError(msg);
    }
  };

  const handleSaveConsultation = async (consultation: SavedConsultation, isNew: boolean) => {
    setSavedConsultations((prev) => {
      const exists = prev.some((c) => c.id === consultation.id);
      if (exists) {
        return prev.map((c) => (c.id === consultation.id ? consultation : c));
      }
      return [consultation, ...prev];
    });
    setActiveConsultationId(consultation.id);

    if (user && isNew) {
      const latestBrief =
        [...consultation.turns].reverse().find((t) => t.role === 'model')?.text || '';
      if (latestBrief) {
        await ensureUserProfile(user);
        const path = `users/${user.uid}/itineraries/${consultation.id}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'itineraries', consultation.id), {
            ownerId: user.uid,
            title: consultation.title.slice(0, 160),
            destination: consultation.intake.destination,
            audience: consultation.intake.audience,
            briefText: latestBrief.slice(0, 30000),
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
    }
  };

  const handleDeleteConsultation = async (id: string) => {
    setSavedConsultations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (activeConsultationId === id) {
        setActiveConsultationId(remaining[0]?.id || null);
      }
      return remaining;
    });

    if (user) {
      const path = `users/${user.uid}/itineraries/${id}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'itineraries', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }
  };

  const handleSelectConsultation = (id: string) => {
    setActiveConsultationId(id);
    const target = savedConsultations.find((c) => c.id === id);
    if (target) {
      setIntake(target.intake);
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
        <TopNav
          user={user}
          authReady={authReady}
          authLoading={authLoading}
          authError={authError}
          activeView={activeView}
          onSelectView={setActiveView}
          onGoogleAuth={handleGoogleAuth}
          onSignOut={handleSignOut}
        />

        <main>
          {activeView === 'home' && <HomeSection />}

          {activeView === 'travel-assistant' && (
            <StepByStepConsultant
              user={user}
              intake={intake}
              onChangeIntake={setIntake}
              savedConsultations={savedConsultations}
              activeConsultationId={activeConsultationId}
              onSelectConsultation={handleSelectConsultation}
              onSaveConsultation={handleSaveConsultation}
              onDeleteConsultation={handleDeleteConsultation}
              onResetIntake={() => setIntake(DEFAULT_INTAKE)}
              onGoogleAuth={handleGoogleAuth}
            />
          )}

          {activeView === 'user-dashboard' && authReady && user && !isAdminUser(user) && (
            <UserDashboard
              user={user}
              savedConsultations={savedConsultations}
              refreshTrigger={inquiryRefreshKey}
              onOpenInAssistant={(id) => {
                handleSelectConsultation(id);
                setActiveView('travel-assistant');
              }}
              onDeleteConsultation={handleDeleteConsultation}
            />
          )}

          {activeView === 'contact-form' && (
            <ContactFormSection
              user={user}
              onInquirySubmitted={() => setInquiryRefreshKey((prev) => prev + 1)}
            />
          )}

          {activeView === 'admin' && authReady && isAdminUser(user) && (
            <AdminDashboard
              user={user}
              refreshTrigger={inquiryRefreshKey}
            />
          )}
        </main>
      </div>
    </ErrorBoundary>
  );
}
