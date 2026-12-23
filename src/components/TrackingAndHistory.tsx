import { useEffect, useState, type FormEvent } from 'react';
import { Search, LogIn, RefreshCw, AlertCircle, CheckCircle2, FileText } from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BLUEPRINT_LIMITS,
  OperationType,
  STATUS_META,
  type ApplicationStatus,
  type ServiceApplication,
  type TrackingCodeRecord,
} from '../types';
import { SERVICE_CATEGORIES } from '../data/kuaData';
import { db, handleFirestoreError, isQuotaExceededError } from '../lib/firebase';

interface TrackingAndHistoryProps {
  user: User | null;
  authReady: boolean;
  initialTicketCode?: string;
  refreshSignal: number;
  onRequireSignIn: () => Promise<void>;
  onOpenApply: () => void;
}

const PROGRESS_ORDER: ApplicationStatus[] = ['submitted', 'verifying', 'processing', 'completed'];

function formatTimestamp(ts?: { toDate?: () => Date } | null): string {
  if (!ts?.toDate) return 'Baru saja';
  return ts.toDate().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function TrackingAndHistory({
  user,
  authReady,
  initialTicketCode,
  refreshSignal,
  onRequireSignIn,
  onOpenApply,
}: TrackingAndHistoryProps) {
  const [ticketInput, setTicketInput] = useState(initialTicketCode ?? '');
  const [lookupResult, setLookupResult] = useState<TrackingCodeRecord | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);

  const [myApps, setMyApps] = useState<ServiceApplication[]>([]);
  const [isLoadingApps, setIsLoadingApps] = useState(false);
  const [appsError, setAppsError] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [editingApp, setEditingApp] = useState<ServiceApplication | null>(null);
  const [editPhone, setEditPhone] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState('');

  useEffect(() => {
    if (initialTicketCode) {
      setTicketInput(initialTicketCode);
      void performLookup(initialTicketCode);
    }
  }, [initialTicketCode]);

  const performLookup = async (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    setLookupError('');
    setLookupResult(null);
    if (!BLUEPRINT_LIMITS.ticketCodeRegex.test(code)) {
      setLookupError('Format kode belum sesuai. Contoh yang valid: KUA-WLH-2026-AB12CD.');
      return;
    }
    setIsLookingUp(true);
    try {
      const snap = await getDoc(doc(db, 'tracking_codes', code));
      if (!snap.exists()) {
        setLookupError('Nomor registrasi tidak ditemukan. Periksa kembali kode Anda.');
        return;
      }
      setLookupResult(snap.data() as TrackingCodeRecord);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setLookupError('Kuota pembacaan harian penuh. Silakan coba esok hari.');
      } else {
        handleFirestoreError(err, OperationType.GET, `tracking_codes/${code}`);
      }
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleLookupSubmit = (e: FormEvent) => {
    e.preventDefault();
    void performLookup(ticketInput);
  };

  const loadMyApplications = async () => {
    if (!authReady || !user) {
      setMyApps([]);
      return;
    }
    setIsLoadingApps(true);
    setAppsError('');
    try {
      const q = query(
        collection(db, 'applications'),
        where('ownerId', '==', user.uid),
        limit(50),
      );
      const snap = await getDocs(q);
      const rows: ServiceApplication[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ServiceApplication, 'id'>),
      }));
      rows.sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() ?? 0;
        const tb = b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
      setMyApps(rows);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setAppsError('Kuota pembacaan harian penuh. Silakan coba esok hari.');
      } else {
        handleFirestoreError(err, OperationType.LIST, 'applications');
      }
    } finally {
      setIsLoadingApps(false);
    }
  };

  useEffect(() => {
    void loadMyApplications();
  }, [authReady, user?.uid, refreshSignal]);

  const handleCancelApp = async (app: ServiceApplication) => {
    if (!user) return;
    setActionBusyId(app.id);
    setAppsError('');
    setFeedbackBanner('');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'applications', app.id), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'tracking_codes', app.ticketCode), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedbackBanner(`Permohonan ${app.ticketCode} berhasil dibatalkan.`);
      await loadMyApplications();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setAppsError('Kuota harian penuh. Tidak dapat memperbarui saat ini.');
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `applications/${app.id}`);
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const openRevisionEditor = (app: ServiceApplication) => {
    setEditingApp(app);
    setEditPhone(app.phone);
    setEditDate(app.preferredDate);
    setEditNotes(app.notes);
    setAppsError('');
  };

  const handleResubmitRevision = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingApp || !user) return;
    if (!BLUEPRINT_LIMITS.phoneRegex.test(editPhone.trim())) {
      setAppsError('Format nomor WhatsApp/HP tidak valid.');
      return;
    }
    if (!BLUEPRINT_LIMITS.dateRegex.test(editDate)) {
      setAppsError('Format tanggal tidak valid.');
      return;
    }
    setActionBusyId(editingApp.id);
    setAppsError('');
    setFeedbackBanner('');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'applications', editingApp.id), {
        phone: editPhone.trim(),
        preferredDate: editDate,
        notes: editNotes.trim().slice(0, BLUEPRINT_LIMITS.notesMax),
        status: 'submitted',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'tracking_codes', editingApp.ticketCode), {
        status: 'submitted',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedbackBanner(`Perbaikan berkas ${editingApp.ticketCode} berhasil dikirim ulang.`);
      setEditingApp(null);
      await loadMyApplications();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `applications/${editingApp.id}`);
    } finally {
      setActionBusyId(null);
    }
  };

  const activeStepIndex = (status: ApplicationStatus): number => {
    if (status === 'revision') return 1;
    if (status === 'cancelled') return -1;
    return PROGRESS_ORDER.indexOf(status);
  };

  return (
    <section id="lacak" className="py-20 sm:py-24 border-t border-[#E2DCD0] bg-white">
      <div className="max-w-[1200px] mx-auto px-6 space-y-16">
        {/* Heading + Public Lookup */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs tracking-wide text-[#A17C2F] font-medium mb-2">
              Transparansi Pelayanan
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#17211C] leading-tight mb-4">
              Lacak Status Permohonan
            </h2>
            <p className="text-sm sm:text-base text-[#4F5A54] leading-relaxed">
              Masukkan nomor registrasi layanan Anda untuk melihat perkembangan verifikasi tanpa
              menampilkan data pribadi kepada pihak lain.
            </p>
          </div>

          <div className="lg:col-span-7 space-y-6">
            <form onSubmit={handleLookupSubmit} className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-[#6B726D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ticketInput}
                  onChange={(e) => setTicketInput(e.target.value.toUpperCase())}
                  placeholder="KUA-WLH-2026-XXXXXX"
                  aria-label="Nomor registrasi layanan"
                  className="w-full h-12 pl-10 pr-4 bg-[#FAF8F4] border border-[#D4CCC0] font-mono text-sm text-[#17211C] placeholder:text-[#8E897E] focus:border-[#0F4C36]"
                />
              </div>
              <button
                type="submit"
                disabled={isLookingUp}
                className="h-12 px-7 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {isLookingUp ? 'Mencari...' : 'Periksa Status'}
              </button>
            </form>

            {lookupError && (
              <div className="border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] px-4 py-3 text-sm flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{lookupError}</span>
              </div>
            )}

            {lookupResult && (
              <div className="border border-[#E2DCD0] bg-[#FAF8F4] p-6 space-y-5 animate-kua-reveal">
                <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#E2DCD0] pb-4">
                  <div>
                    <p className="font-mono text-xs text-[#6B726D] tabular-nums">
                      {lookupResult.ticketCode} · {lookupResult.serviceCode}
                    </p>
                    <h3 className="font-serif text-2xl font-semibold text-[#17211C] mt-1">
                      {lookupResult.serviceTitle}
                    </h3>
                  </div>
                  <span
                    className={`text-sm font-semibold ${STATUS_META[lookupResult.status].colorClass}`}
                  >
                    {STATUS_META[lookupResult.status].label}
                  </span>
                </div>

                {/* Progress Stepper */}
                {lookupResult.status !== 'cancelled' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    {PROGRESS_ORDER.map((step, idx) => {
                      const currentIdx = activeStepIndex(lookupResult.status);
                      const reached = currentIdx >= idx;
                      return (
                        <div key={step} className="space-y-2">
                          <div
                            className={`h-1 w-full ${
                              reached ? 'bg-[#0F4C36]' : 'bg-[#DDD7CB]'
                            }`}
                          />
                          <p
                            className={`text-xs ${
                              reached ? 'text-[#0F4C36] font-semibold' : 'text-[#6B726D]'
                            }`}
                          >
                            {idx + 1}. {STATUS_META[step].label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="text-sm text-[#2B3530] leading-relaxed">
                  {lookupResult.publicNote}
                </p>
                <p className="text-xs text-[#6B726D]">
                  Pembaruan terakhir: {formatTimestamp(lookupResult.updatedAt)} · Data pribadi
                  pemohon disembunyikan pada pencarian publik.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Authenticated Citizen History */}
        <div className="pt-12 border-t border-[#E2DCD0]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#17211C]">
                Riwayat Permohonan Saya
              </h3>
              <p className="text-sm text-[#4F5A54] mt-1">
                Rincian lengkap dan catatan verifikasi hanya dapat dilihat oleh pemilik akun.
              </p>
            </div>
            {user && (
              <button
                type="button"
                onClick={() => void loadMyApplications()}
                disabled={isLoadingApps}
                className="inline-flex items-center gap-2 px-4 py-2 border border-[#D4CCC0] text-xs font-medium text-[#17211C] hover:bg-[#FAF8F4] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingApps ? 'animate-spin' : ''}`} />
                Perbarui Daftar
              </button>
            )}
          </div>

          {feedbackBanner && (
            <div className="mb-5 border border-[#B7E1CC] bg-[#ECF8F1] text-[#0A3D29] px-4 py-3 text-sm flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedbackBanner}</span>
            </div>
          )}

          {appsError && (
            <div className="mb-5 border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] px-4 py-3 text-sm flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{appsError}</span>
            </div>
          )}

          {!user ? (
            <div className="border border-[#E2DCD0] bg-[#FAF8F4] p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div>
                <p className="text-base font-medium text-[#17211C]">
                  Masuk untuk melihat daftar pengajuan Anda
                </p>
                <p className="text-sm text-[#4F5A54] mt-1">
                  Gunakan akun Google yang sama saat mengajukan layanan KUA Welahan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onRequireSignIn()}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="h-4 w-4" />
                Masuk dengan Google
              </button>
            </div>
          ) : isLoadingApps ? (
            <div className="border border-[#E2DCD0] bg-[#FAF8F4] p-8 text-sm text-[#4F5A54]">
              Memuat riwayat permohonan Anda...
            </div>
          ) : myApps.length === 0 ? (
            <div className="border border-[#E2DCD0] bg-[#FAF8F4] p-10 text-center space-y-4">
              <FileText className="h-8 w-8 text-[#A17C2F] mx-auto" />
              <p className="font-serif text-2xl font-semibold text-[#17211C]">
                Belum Ada Permohonan Tercatat
              </p>
              <p className="text-sm text-[#4F5A54] max-w-md mx-auto">
                Ajukan layanan pernikahan, bimbingan perkawinan, wakaf, atau konsultasi syariah
                secara daring untuk mendapatkan nomor registrasi layanan.
              </p>
              <button
                type="button"
                onClick={onOpenApply}
                className="px-6 py-2.5 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] transition-colors whitespace-nowrap"
              >
                Ajukan Layanan Sekarang
              </button>
            </div>
          ) : (
            <div className="border-t border-[#E2DCD0] divide-y divide-[#E2DCD0]">
              {myApps.map((app) => {
                const cat = SERVICE_CATEGORIES.find((c) => c.id === app.category);
                const statusInfo = STATUS_META[app.status];
                const isEditing = editingApp?.id === app.id;
                return (
                  <div key={app.id} className="py-6 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B726D]">
                          <span className="font-mono text-[#A17C2F] font-medium tabular-nums">
                            {app.ticketCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{cat?.shortLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>Desa {app.village}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{app.preferredDate}</span>
                        </div>
                        <h4 className="font-serif text-2xl font-semibold text-[#17211C]">
                          {app.serviceTitle}
                        </h4>
                        <p className="text-xs text-[#4F5A54]">
                          Pemohon: {app.applicantName} · {app.phone} · Kesiapan berkas:{' '}
                          <span className="font-mono tabular-nums">
                            {app.checkedCount}/{app.totalRequirements}
                          </span>
                        </p>
                        {app.notes && (
                          <p className="text-sm text-[#4F5A54] leading-relaxed">
                            Catatan pemohon: {app.notes}
                          </p>
                        )}
                        {app.staffNote && (
                          <p className="text-sm text-[#0F4C36] bg-[#F3F8F5] border border-[#CDE3D6] px-3.5 py-2.5 mt-2">
                            Catatan Petugas KUA: {app.staffNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col md:items-end gap-2 shrink-0">
                        <span className={`text-sm font-semibold ${statusInfo.colorClass}`}>
                          {statusInfo.label}
                        </span>
                        <span className="text-xs text-[#6B726D]">
                          {formatTimestamp(app.updatedAt)}
                        </span>
                        <div className="flex items-center gap-2 pt-1">
                          {app.status === 'revision' && (
                            <button
                              type="button"
                              onClick={() => openRevisionEditor(app)}
                              className="px-3.5 py-1.5 bg-[#0F4C36] text-white text-xs font-medium hover:bg-[#0A3526] transition-colors whitespace-nowrap"
                            >
                              Kirim Perbaikan
                            </button>
                          )}
                          {(app.status === 'submitted' || app.status === 'revision') && (
                            <button
                              type="button"
                              disabled={actionBusyId === app.id}
                              onClick={() => void handleCancelApp(app)}
                              className="px-3.5 py-1.5 border border-[#D4CCC0] text-xs font-medium text-[#6B726D] hover:text-[#991B1B] hover:border-[#FECACA] transition-colors whitespace-nowrap"
                            >
                              {actionBusyId === app.id ? 'Memproses...' : 'Batalkan'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {isEditing && (
                      <form
                        onSubmit={handleResubmitRevision}
                        className="bg-[#FAF8F4] border border-[#E2DCD0] p-5 space-y-4"
                      >
                        <p className="text-sm font-medium text-[#17211C]">
                          Perbarui data permohonan sesuai catatan petugas
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <input
                            type="tel"
                            required
                            value={editPhone}
                            onChange={(e) => setEditPhone(e.target.value)}
                            placeholder="Nomor WhatsApp"
                            className="h-10 px-3 bg-white border border-[#D4CCC0] text-sm font-mono tabular-nums"
                          />
                          <input
                            type="date"
                            required
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            className="h-10 px-3 bg-white border border-[#D4CCC0] text-sm font-mono tabular-nums"
                          />
                        </div>
                        <textarea
                          rows={2}
                          maxLength={BLUEPRINT_LIMITS.notesMax}
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Tambahkan penjelasan perbaikan dokumen..."
                          className="w-full p-3 bg-white border border-[#D4CCC0] text-sm resize-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingApp(null)}
                            className="px-4 py-2 text-xs font-medium text-[#4F5A54]"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            disabled={actionBusyId === app.id}
                            className="px-5 py-2 bg-[#0F4C36] text-white text-xs font-medium hover:bg-[#0A3526]"
                          >
                            Simpan & Kirim Ulang
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
