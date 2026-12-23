import { useEffect, useState, type FormEvent } from 'react';
import { X, Printer, CheckCircle2, LogIn, AlertCircle } from 'lucide-react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BLUEPRINT_LIMITS,
  INITIAL_PUBLIC_TRACKING_NOTE,
  OperationType,
  type MarriageLocation,
  type ServiceDefinition,
} from '../types';
import { KUA_ASSETS, KUA_PROFILE, KUA_SERVICES, WELAHAN_VILLAGES } from '../data/kuaData';
import {
  db,
  generateTicketCode,
  getAuthErrorMessage,
  handleFirestoreError,
  isPermissionDeniedError,
  isQuotaExceededError,
} from '../lib/firebase';

interface ApplicationModalProps {
  isOpen: boolean;
  user: User | null;
  initialService: ServiceDefinition | null;
  initialCheckedCount: number;
  onClose: () => void;
  onRequireSignIn: () => Promise<void>;
  onSubmitted: (ticketCode: string) => void;
}

interface ReceiptData {
  ticketCode: string;
  serviceCode: string;
  serviceTitle: string;
  applicantName: string;
  phone: string;
  village: string;
  preferredDate: string;
  marriageLocation: MarriageLocation;
  checkedCount: number;
  totalRequirements: number;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ApplicationModal({
  isOpen,
  user,
  initialService,
  initialCheckedCount,
  onClose,
  onRequireSignIn,
  onSubmitted,
}: ApplicationModalProps) {
  const [selectedCode, setSelectedCode] = useState<string>(initialService?.code ?? KUA_SERVICES[0].code);
  const [applicantName, setApplicantName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState<string>(WELAHAN_VILLAGES[6]); // Kalipucang Wetan
  const [preferredDate, setPreferredDate] = useState(getTodayIso());
  const [marriageLocation, setMarriageLocation] = useState<MarriageLocation>('kantor');
  const [checkedCount, setCheckedCount] = useState<number>(initialCheckedCount);
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const selectedService = KUA_SERVICES.find((s) => s.code === selectedCode) ?? KUA_SERVICES[0];

  useEffect(() => {
    if (isOpen) {
      setReceipt(null);
      setErrorMsg('');
      const target = initialService ?? KUA_SERVICES[0];
      setSelectedCode(target.code);
      setCheckedCount(Math.min(initialCheckedCount, target.requirements.length));
      setMarriageLocation(target.isMarriageRelated ? 'kantor' : 'none');
      if (user?.displayName && !applicantName) {
        setApplicantName(user.displayName.slice(0, BLUEPRINT_LIMITS.applicantNameMax));
      }
    }
  }, [isOpen, initialService, initialCheckedCount, user?.displayName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleServiceChange = (code: string) => {
    setSelectedCode(code);
    const svc = KUA_SERVICES.find((s) => s.code === code) ?? KUA_SERVICES[0];
    setMarriageLocation(svc.isMarriageRelated ? 'kantor' : 'none');
    setCheckedCount(0);
  };

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setErrorMsg('');
    try {
      await onRequireSignIn();
    } catch (err) {
      setErrorMsg(getAuthErrorMessage(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      setErrorMsg('Silakan masuk dengan akun Google terlebih dahulu agar permohonan tercatat aman.');
      return;
    }

    const cleanName = applicantName.trim();
    const cleanPhone = phone.trim();
    const cleanNotes = notes.trim().slice(0, BLUEPRINT_LIMITS.notesMax);

    if (cleanName.length < BLUEPRINT_LIMITS.applicantNameMin || cleanName.length > BLUEPRINT_LIMITS.applicantNameMax) {
      setErrorMsg('Nama lengkap wajib diisi (2–100 karakter).');
      return;
    }
    if (!BLUEPRINT_LIMITS.phoneRegex.test(cleanPhone)) {
      setErrorMsg('Nomor WhatsApp/HP tidak valid (gunakan 8–20 angka, contoh: 081234567890).');
      return;
    }
    if (!BLUEPRINT_LIMITS.dateRegex.test(preferredDate)) {
      setErrorMsg('Format tanggal rencana kunjungan/akad tidak valid.');
      return;
    }

    const boundedChecked = Math.max(0, Math.min(checkedCount, selectedService.requirements.length));
    const effectiveMarriageLocation: MarriageLocation = selectedService.isMarriageRelated
      ? marriageLocation === 'none'
        ? 'kantor'
        : marriageLocation
      : 'none';

    const ticketCode = generateTicketCode();
    const appRef = doc(collection(db, 'applications'));
    const trackingRef = doc(db, 'tracking_codes', ticketCode);

    setIsSubmitting(true);
    setErrorMsg('');
    try {
      // Atomic batch required by security rules (existsAfter on both documents)
      const batch = writeBatch(db);
      batch.set(appRef, {
        ticketCode,
        ownerId: user.uid,
        serviceCode: selectedService.code,
        serviceTitle: selectedService.title.slice(0, 140),
        category: selectedService.category,
        applicantName: cleanName,
        phone: cleanPhone,
        village: village.slice(0, BLUEPRINT_LIMITS.villageMax),
        preferredDate,
        marriageLocation: effectiveMarriageLocation,
        checkedCount: boundedChecked,
        totalRequirements: selectedService.requirements.length,
        notes: cleanNotes,
        status: 'submitted',
        staffNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(trackingRef, {
        ticketCode,
        applicationId: appRef.id,
        ownerId: user.uid,
        serviceCode: selectedService.code,
        serviceTitle: selectedService.title.slice(0, 140),
        category: selectedService.category,
        status: 'submitted',
        publicNote: INITIAL_PUBLIC_TRACKING_NOTE,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();

      setReceipt({
        ticketCode,
        serviceCode: selectedService.code,
        serviceTitle: selectedService.title,
        applicantName: cleanName,
        phone: cleanPhone,
        village,
        preferredDate,
        marriageLocation: effectiveMarriageLocation,
        checkedCount: boundedChecked,
        totalRequirements: selectedService.requirements.length,
      });
      setNotes('');
      onSubmitted(ticketCode);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setErrorMsg('Kuota harian penyimpanan sedang penuh. Silakan coba kembali besok.');
      } else if (isPermissionDeniedError(err)) {
        setErrorMsg(
          'Permohonan belum dapat disimpan karena aturan keamanan Firestore belum dipublikasikan di proyek pelayanan-terpadu-kua-welahan.',
        );
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'applications');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#17211C]/55 backdrop-blur-[2px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="application-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#FAF8F4] border border-[#E2DCD0] my-auto max-h-[92vh] overflow-y-auto animate-kua-reveal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-[#E2DCD0] px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={KUA_ASSETS.logo}
              alt="Logo Kementerian Agama RI"
              className="h-8 w-8 object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
            <h2
              id="application-modal-title"
              className="font-serif text-2xl font-semibold text-[#17211C] truncate"
            >
              {receipt ? 'Bukti Pendaftaran Digital' : 'Ajukan Layanan KUA Welahan'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup formulir"
            className="h-10 w-10 flex items-center justify-center text-[#17211C] hover:bg-[#EDE9E0] transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Receipt View */}
        {receipt ? (
          <div id="kua-receipt-print" className="p-6 sm:p-10 bg-white space-y-6">
            <div className="flex items-start gap-4 pb-6 border-b border-[#E2DCD0]">
              <img
                src={KUA_ASSETS.logo}
                alt="Logo Kementerian Agama RI"
                className="h-14 w-14 object-contain shrink-0"
                referrerPolicy="no-referrer"
              />
              <div>
                <p className="text-xs text-[#4F5A54]">{KUA_PROFILE.ministry}</p>
                <h3 className="font-serif text-2xl font-semibold text-[#17211C] leading-tight">
                  {KUA_PROFILE.name}
                </h3>
                <p className="text-xs text-[#6B726D] mt-1">{KUA_PROFILE.address}</p>
              </div>
            </div>

            <div className="bg-[#FAF8F4] border border-[#E2DCD0] p-6 text-center">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0F4C36] mb-2">
                <CheckCircle2 className="h-4 w-4" />
                Permohonan Berhasil Tercatat
              </div>
              <p className="text-xs text-[#4F5A54] mb-1">Nomor Registrasi Layanan</p>
              <p className="font-mono text-2xl sm:text-3xl font-medium tracking-wider text-[#17211C] tabular-nums select-all">
                {receipt.ticketCode}
              </p>
              <p className="text-xs text-[#6B726D] mt-2">
                Simpan kode ini untuk melacak status layanan pada menu Lacak.
              </p>
            </div>

            <dl className="divide-y divide-[#E2DCD0] border-t border-b border-[#E2DCD0] text-sm">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#6B726D]">Jenis Layanan</dt>
                <dd className="text-[#17211C] font-medium text-right">
                  {receipt.serviceCode} · {receipt.serviceTitle}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#6B726D]">Nama Pemohon</dt>
                <dd className="text-[#17211C] font-medium text-right">{receipt.applicantName}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#6B726D]">No. WhatsApp / HP</dt>
                <dd className="text-[#17211C] font-mono tabular-nums text-right">{receipt.phone}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#6B726D]">Asal Desa / Wilayah</dt>
                <dd className="text-[#17211C] text-right">{receipt.village}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#6B726D]">Rencana Kunjungan / Akad</dt>
                <dd className="text-[#17211C] font-mono tabular-nums text-right">
                  {receipt.preferredDate}
                </dd>
              </div>
              {receipt.marriageLocation !== 'none' && (
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#6B726D]">Lokasi Akad & Biaya</dt>
                  <dd className="text-[#17211C] font-medium text-right">
                    {receipt.marriageLocation === 'kantor'
                      ? 'Di Kantor KUA (Rp 0 / Gratis)'
                      : 'Luar Kantor KUA (PNBP Rp 600.000)'}
                  </dd>
                </div>
              )}
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[#6B726D]">Kesiapan Berkas Awal</dt>
                <dd className="text-[#17211C] font-mono tabular-nums text-right">
                  {receipt.checkedCount} / {receipt.totalRequirements} dokumen
                </dd>
              </div>
            </dl>

            <p className="text-xs text-[#4F5A54] leading-relaxed">
              Bawa dokumen asli dan fotokopi persyaratan saat datang ke loket pelayanan KUA
              Kecamatan Welahan ({KUA_PROFILE.hoursWeekday} · {KUA_PROFILE.hoursFriday}).
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 border border-[#0F4C36] text-[#0F4C36] text-sm font-medium hover:bg-[#0F4C36]/5 transition-colors whitespace-nowrap"
              >
                <Printer className="h-4 w-4" />
                Cetak / Simpan PDF
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-5 py-3 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] transition-colors whitespace-nowrap"
              >
                Selesai & Lacak Status
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 sm:p-8 space-y-6">
            {user ? (
              <div className="bg-white border border-[#CDE3D6] px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="text-[#0F4C36] font-semibold">Terhubung dengan Akun Google</p>
                  <p className="text-[#4F5A54] truncate">
                    {user.displayName ? `${user.displayName} · ` : ''}
                    {user.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isSigningIn}
                  className="text-[#0F4C36] hover:underline whitespace-nowrap shrink-0"
                >
                  {isSigningIn ? 'Memproses...' : 'Ganti Akun'}
                </button>
              </div>
            ) : (
              <div className="bg-white border border-[#E2DCD0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#17211C]">
                    Masuk Akun Google Diperlukan
                  </p>
                  <p className="text-xs text-[#4F5A54] mt-1 leading-relaxed">
                    Untuk melindungi privasi nomor kontak dan data permohonan Anda sesuai standar
                    keamanan data, pengajuan layanan wajib terhubung dengan akun Google.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isSigningIn}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0F4C36] text-white text-xs font-medium hover:bg-[#0A3526] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogIn className="h-4 w-4" />
                  {isSigningIn ? 'Memproses...' : 'Masuk Google'}
                </button>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] px-4 py-3 text-sm flex items-start gap-2.5"
              >
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label
                  htmlFor="app-service"
                  className="block text-xs font-medium text-[#17211C] mb-1.5"
                >
                  Jenis Layanan (Kepdirjen 888 Tahun 2026)
                </label>
                <select
                  id="app-service"
                  value={selectedCode}
                  onChange={(e) => handleServiceChange(e.target.value)}
                  className="w-full h-11 px-3 bg-white border border-[#D4CCC0] text-sm text-[#17211C] focus:border-[#0F4C36]"
                >
                  {KUA_SERVICES.map((svc) => (
                    <option key={svc.code} value={svc.code}>
                      {svc.code} — {svc.title}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-[#6B726D] mt-1.5">
                  Biaya: {selectedService.fee} · Estimasi: {selectedService.sla}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="app-name"
                    className="block text-xs font-medium text-[#17211C] mb-1.5"
                  >
                    Nama Lengkap Pemohon
                  </label>
                  <input
                    id="app-name"
                    type="text"
                    required
                    minLength={BLUEPRINT_LIMITS.applicantNameMin}
                    maxLength={BLUEPRINT_LIMITS.applicantNameMax}
                    value={applicantName}
                    onChange={(e) => setApplicantName(e.target.value)}
                    placeholder="Contoh: Ahmad Fauzan"
                    className="w-full h-11 px-3 bg-white border border-[#D4CCC0] text-sm text-[#17211C] placeholder:text-[#8E897E] focus:border-[#0F4C36]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="app-phone"
                    className="block text-xs font-medium text-[#17211C] mb-1.5"
                  >
                    Nomor WhatsApp / HP Aktif
                  </label>
                  <input
                    id="app-phone"
                    type="tel"
                    required
                    minLength={BLUEPRINT_LIMITS.phoneMin}
                    maxLength={BLUEPRINT_LIMITS.phoneMax}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="081234567890"
                    className="w-full h-11 px-3 bg-white border border-[#D4CCC0] text-sm font-mono tabular-nums text-[#17211C] placeholder:text-[#8E897E] focus:border-[#0F4C36]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="app-village"
                    className="block text-xs font-medium text-[#17211C] mb-1.5"
                  >
                    Desa / Kelurahan Domisili
                  </label>
                  <select
                    id="app-village"
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    className="w-full h-11 px-3 bg-white border border-[#D4CCC0] text-sm text-[#17211C] focus:border-[#0F4C36]"
                  >
                    {WELAHAN_VILLAGES.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="app-date"
                    className="block text-xs font-medium text-[#17211C] mb-1.5"
                  >
                    {selectedService.isMarriageRelated
                      ? 'Rencana Tanggal Akad'
                      : 'Rencana Tanggal Kunjungan'}
                  </label>
                  <input
                    id="app-date"
                    type="date"
                    required
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="w-full h-11 px-3 bg-white border border-[#D4CCC0] text-sm font-mono tabular-nums text-[#17211C] focus:border-[#0F4C36]"
                  />
                </div>
              </div>

              {selectedService.isMarriageRelated && (
                <div>
                  <span className="block text-xs font-medium text-[#17211C] mb-2">
                    Pilihan Lokasi Akad Nikah
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setMarriageLocation('kantor')}
                      className={`p-3.5 text-left border transition-colors ${
                        marriageLocation === 'kantor'
                          ? 'border-[#0F4C36] bg-[#0F4C36]/5 text-[#0F4C36]'
                          : 'border-[#D4CCC0] bg-white text-[#2B3530] hover:border-[#0F4C36]/50'
                      }`}
                    >
                      <p className="text-sm font-semibold">Di Kantor KUA Welahan</p>
                      <p className="text-xs text-[#4F5A54] mt-0.5">
                        Hari & jam kerja · Gratis (Rp 0)
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMarriageLocation('luar_kantor')}
                      className={`p-3.5 text-left border transition-colors ${
                        marriageLocation === 'luar_kantor'
                          ? 'border-[#0F4C36] bg-[#0F4C36]/5 text-[#0F4C36]'
                          : 'border-[#D4CCC0] bg-white text-[#2B3530] hover:border-[#0F4C36]/50'
                      }`}
                    >
                      <p className="text-sm font-semibold">Di Luar Kantor KUA</p>
                      <p className="text-xs text-[#4F5A54] mt-0.5">
                        Rumah / masjid · PNBP Rp 600.000
                      </p>
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="app-checked" className="font-medium text-[#17211C]">
                    Jumlah Berkas Persyaratan yang Sudah Siap
                  </label>
                  <span className="font-mono tabular-nums text-[#0F4C36]">
                    {checkedCount} / {selectedService.requirements.length} dokumen
                  </span>
                </div>
                <input
                  id="app-checked"
                  type="range"
                  min={0}
                  max={selectedService.requirements.length}
                  value={checkedCount}
                  onChange={(e) => setCheckedCount(Number(e.target.value))}
                  className="w-full accent-[#0F4C36]"
                />
              </div>

              <div>
                <label
                  htmlFor="app-notes"
                  className="block text-xs font-medium text-[#17211C] mb-1.5"
                >
                  Keterangan Tambahan (Opsional)
                </label>
                <textarea
                  id="app-notes"
                  rows={3}
                  maxLength={BLUEPRINT_LIMITS.notesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Tuliskan kebutuhan khusus, nama masjid/lokasi kiblat, atau nomor akta lama jika relevan."
                  className="w-full p-3 bg-white border border-[#D4CCC0] text-sm text-[#17211C] placeholder:text-[#8E897E] focus:border-[#0F4C36] resize-none"
                />
                <p className="text-[11px] text-[#6B726D] text-right font-mono tabular-nums">
                  {notes.length} / {BLUEPRINT_LIMITS.notesMax}
                </p>
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row justify-end gap-3 border-t border-[#E2DCD0]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 text-sm font-medium text-[#4F5A54] hover:text-[#17211C] transition-colors whitespace-nowrap"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !user}
                  className="px-7 py-2.5 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {isSubmitting ? 'Menyimpan Permohonan...' : 'Kirim Permohonan'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
