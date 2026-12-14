import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { db, ensureUserProfile, handleFirestoreError, OperationType } from '../firebase';
import { DestinationChoice } from '../types/consultant';

interface ContactFormSectionProps {
  user: User | null;
  onInquirySubmitted?: () => void;
}

const DESTINATION_OPTIONS: DestinationChoice[] = ['Singapore', 'Dubai', 'Singapore + Dubai'];

export const ContactFormSection: React.FC<ContactFormSectionProps> = ({
  user,
  onInquirySubmitted,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [destination, setDestination] = useState<DestinationChoice>('Singapore');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      if (!name && user.displayName) setName(user.displayName);
      if (!email && user.email) setEmail(user.email);
    }
  }, [user, name, email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmittedNote(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (!trimmedName || !trimmedEmail || !trimmedMessage) {
      setErrorMsg('Please fill out your name, email address, and message.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (trimmedMessage.length < 5) {
      setErrorMsg('Please enter a message of at least 5 characters.');
      return;
    }

    setSubmitting(true);
    const inquiryId = `inq-${Date.now()}`;
    try {
      const apiRes = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inquiryId,
          name: trimmedName,
          email: trimmedEmail,
          destination,
          message: trimmedMessage,
        }),
      });
      const apiData = await apiRes.json();
      if (!apiRes.ok) {
        throw new Error(apiData.error || 'Failed to submit contact form.');
      }

      if (user) {
        await ensureUserProfile(user);
        const path = `users/${user.uid}/inquiries/${inquiryId}`;
        try {
          await setDoc(doc(db, 'users', user.uid, 'inquiries', inquiryId), {
            ownerId: user.uid,
            name: trimmedName.slice(0, 120),
            email: trimmedEmail.slice(0, 200),
            destination,
            message: trimmedMessage.slice(0, 3000),
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }

      onInquirySubmitted?.();
      setSubmittedNote(
        user
          ? 'Your inquiry has been submitted and saved to your Google account.'
          : 'Your inquiry has been submitted.'
      );
      setMessage('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contact-form" className="mx-auto max-w-[1280px] px-6 py-12">
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Contact Form
        </h2>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="contact-name" className="block text-xs font-semibold text-slate-700">
              Full Name
            </label>
            <input
              id="contact-name"
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="contact-email" className="block text-xs font-semibold text-slate-700">
              Email Address
            </label>
            <input
              id="contact-email"
              type="email"
              maxLength={200}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="contact-destination"
              className="block text-xs font-semibold text-slate-700"
            >
              Destination
            </label>
            <select
              id="contact-destination"
              value={destination}
              onChange={(e) => setDestination(e.target.value as DestinationChoice)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            >
              {DESTINATION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="contact-message" className="block text-xs font-semibold text-slate-700">
              Message
            </label>
            <textarea
              id="contact-message"
              rows={4}
              maxLength={3000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share your trip dates, traveller count, or question..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {submittedNote && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{submittedNote}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{submitting ? 'Submitting...' : 'Submit Inquiry'}</span>
          </button>
        </form>
      </div>
    </section>
  );
};
