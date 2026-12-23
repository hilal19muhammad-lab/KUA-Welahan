import { useEffect, useState, type FormEvent } from 'react';
import { Star, X, LogIn, CheckCircle2, AlertCircle, ExternalLink } from 'lucide-react';
import {
  addDoc,
  collection,
  getDocs,
  limit,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { GALLERY_ITEMS, SERVICE_CATEGORIES } from '../data/kuaData';
import {
  BLUEPRINT_LIMITS,
  OperationType,
  type ServiceCategory,
  type ServiceFeedbackRecord,
} from '../types';
import {
  db,
  getAuthErrorMessage,
  handleFirestoreError,
  isPermissionDeniedError,
  isQuotaExceededError,
} from '../lib/firebase';

interface GalleryAndSkmProps {
  user: User | null;
  onRequireSignIn: () => Promise<void>;
}

export function GalleryAndSkm({ user, onRequireSignIn }: GalleryAndSkmProps) {
  const [selectedImage, setSelectedImage] = useState<(typeof GALLERY_ITEMS)[number] | null>(null);
  const [feedbackList, setFeedbackList] = useState<ServiceFeedbackRecord[]>([]);
  const [isLoadingSkm, setIsLoadingSkm] = useState(true);
  const [skmError, setSkmError] = useState('');
  const [skmSuccess, setSkmSuccess] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [serviceCategory, setServiceCategory] = useState<ServiceCategory>('nikah');
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [skmReadBlocked, setSkmReadBlocked] = useState(false);

  useEffect(() => {
    if (user?.displayName && !displayName) {
      setDisplayName(user.displayName.slice(0, BLUEPRINT_LIMITS.feedbackNameMax));
    }
  }, [user?.displayName]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setSkmError('');
    try {
      await onRequireSignIn();
    } catch (err) {
      setSkmError(getAuthErrorMessage(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const loadFeedback = async () => {
    setIsLoadingSkm(true);
    setSkmReadBlocked(false);
    try {
      const q = query(collection(db, 'feedback'), limit(30));
      const snap = await getDocs(q);
      const rows: ServiceFeedbackRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ServiceFeedbackRecord, 'id'>),
      }));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      setFeedbackList(rows);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        console.warn(
          'Akses baca koleksi feedback ditolak. Pastikan firestore.rules sudah dipublikasikan di Firebase Console proyek pelayanan-terpadu-kua-welahan.',
        );
        setFeedbackList([]);
        setSkmReadBlocked(true);
      } else if (!isQuotaExceededError(err)) {
        handleFirestoreError(err, OperationType.LIST, 'feedback');
      }
    } finally {
      setIsLoadingSkm(false);
    }
  };

  useEffect(() => {
    void loadFeedback();
  }, []);

  useEffect(() => {
    if (!selectedImage) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedImage(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedImage]);

  const handleSubmitSkm = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      setSkmError('Silakan masuk dengan akun Google terlebih dahulu untuk mengirim ulasan.');
      return;
    }
    const cleanName = displayName.trim();
    const cleanComment = comment.trim();
    if (cleanName.length < BLUEPRINT_LIMITS.feedbackNameMin) {
      setSkmError('Nama tampilan minimal 2 karakter.');
      return;
    }
    if (cleanComment.length < BLUEPRINT_LIMITS.feedbackCommentMin) {
      setSkmError('Ulasan singkat minimal 4 karakter.');
      return;
    }
    setIsSubmitting(true);
    setSkmError('');
    setSkmSuccess('');
    try {
      await addDoc(collection(db, 'feedback'), {
        ownerId: user.uid,
        displayName: cleanName.slice(0, BLUEPRINT_LIMITS.feedbackNameMax),
        serviceCategory,
        rating,
        comment: cleanComment.slice(0, BLUEPRINT_LIMITS.feedbackCommentMax),
        createdAt: serverTimestamp(),
      });
      setComment('');
      setDisplayName('');
      setRating(5);
      setSkmSuccess('Terima kasih, penilaian Anda membantu peningkatan mutu layanan KUA Welahan.');
      await loadFeedback();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setSkmError('Kuota penyimpanan harian penuh.');
      } else if (isPermissionDeniedError(err)) {
        setSkmError(
          'Ulasan belum dapat disimpan karena aturan firestore.rules belum dipublikasikan di proyek pelayanan-terpadu-kua-welahan.',
        );
      } else {
        handleFirestoreError(err, OperationType.CREATE, 'feedback');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const avgRating =
    feedbackList.length > 0
      ? (feedbackList.reduce((acc, item) => acc + item.rating, 0) / feedbackList.length).toFixed(1)
      : null;

  return (
    <section id="galeri" className="py-20 sm:py-24 border-t border-[#E2DCD0] bg-[#FAF8F4]">
      <div className="max-w-[1200px] mx-auto px-6 space-y-24">
        {/* Editorial Photo Gallery */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs tracking-wide text-[#A17C2F] font-medium mb-2">
                Dokumentasi Resmi
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#17211C]">
                Wajah Pelayanan KUA Welahan
              </h2>
            </div>
            <p className="text-sm text-[#4F5A54] max-w-md">
              Klik dokumentasi untuk melihat foto penuh fasilitas dan kegiatan pelayanan
              masyarakat Kecamatan Welahan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {GALLERY_ITEMS.map((item) => (
              <figure key={item.id} className="group">
                <button
                  type="button"
                  onClick={() => setSelectedImage(item)}
                  className="w-full block overflow-hidden bg-[#EDE9E0] border border-[#E2DCD0] aspect-[4/3] text-left"
                >
                  <img
                    src={item.src}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full transition-transform duration-300 group-hover:scale-[1.02] ${
                      item.id === 'fig-3' ? 'object-contain bg-[#F3EFE6]' : 'object-cover object-center'
                    }`}
                  />
                </button>
                <figcaption className="mt-3 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#6B726D]">
                    <span className="font-mono text-[#A17C2F]">{item.figureLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.date}</span>
                  </div>
                  <h3 className="font-serif text-xl font-semibold text-[#17211C]">{item.title}</h3>
                  <p className="text-xs text-[#4F5A54] leading-relaxed">{item.caption}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>

        {/* Survei Kepuasan Masyarakat (SKM) */}
        <div className="pt-16 border-t border-[#E2DCD0] grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 space-y-6">
            <div>
              <p className="text-xs tracking-wide text-[#A17C2F] font-medium mb-2">
                Survei Kepuasan Masyarakat
              </p>
              <h2 className="font-serif text-3xl font-semibold text-[#17211C] leading-tight">
                Ulasan & Evaluasi Layanan
              </h2>
              <p className="text-sm text-[#4F5A54] leading-relaxed mt-3">
                Penilaian warga yang telah menggunakan layanan KUA Welahan tercatat langsung untuk
                evaluasi mutu pelayanan berkelanjutan.
              </p>
            </div>

            {avgRating && (
              <div className="border-t border-b border-[#E2DCD0] py-5 flex items-baseline gap-4">
                <span className="font-serif text-5xl font-semibold text-[#0F4C36] tabular-nums">
                  {avgRating}
                </span>
                <div className="text-xs text-[#4F5A54]">
                  <p className="font-medium text-[#17211C]">Rata-rata dari 5,0</p>
                  <p className="font-mono tabular-nums mt-0.5">
                    {feedbackList.length} tanggapan warga
                  </p>
                </div>
              </div>
            )}

            <form
              onSubmit={handleSubmitSkm}
              className="bg-white border border-[#E2DCD0] p-6 space-y-4"
            >
              <h3 className="font-serif text-xl font-semibold text-[#17211C]">
                Sampaikan Penilaian Anda
              </h3>

              {user ? (
                <div className="bg-[#F3F8F5] border border-[#CDE3D6] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#0F4C36] truncate">
                    Masuk sebagai <span className="font-medium">{user.displayName || user.email}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={isSigningIn}
                    className="text-[#0F4C36] hover:underline whitespace-nowrap shrink-0"
                  >
                    Ganti
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isSigningIn}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 border border-[#0F4C36] text-[#0F4C36] text-xs font-medium hover:bg-[#0F4C36]/5 disabled:opacity-60 transition-colors"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  {isSigningIn ? 'Membuka Login Google...' : 'Masuk Google untuk Memberi Ulasan'}
                </button>
              )}

              {skmSuccess && (
                <div className="border border-[#B7E1CC] bg-[#ECF8F1] text-[#0A3D29] px-3 py-2 text-xs flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{skmSuccess}</span>
                </div>
              )}

              {skmError && (
                <div className="border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] px-3 py-2 text-xs flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{skmError}</span>
                </div>
              )}

              <div>
                <span className="block text-xs text-[#4F5A54] mb-1.5">Penilaian</span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRating(value)}
                      aria-label={`Nilai ${value} dari 5`}
                      className="h-10 w-10 flex items-center justify-center border border-[#E2DCD0] hover:border-[#A17C2F] transition-colors"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          value <= rating
                            ? 'fill-[#A17C2F] text-[#A17C2F]'
                            : 'text-[#C8C0B2]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  minLength={BLUEPRINT_LIMITS.feedbackNameMin}
                  maxLength={BLUEPRINT_LIMITS.feedbackNameMax}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nama singkat / inisial"
                  className="h-10 px-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm"
                />
                <select
                  value={serviceCategory}
                  onChange={(e) => setServiceCategory(e.target.value as ServiceCategory)}
                  className="h-10 px-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm"
                >
                  {SERVICE_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={3}
                required
                minLength={BLUEPRINT_LIMITS.feedbackCommentMin}
                maxLength={BLUEPRINT_LIMITS.feedbackCommentMax}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Ceritakan pengalaman atau saran perbaikan layanan KUA Welahan..."
                className="w-full p-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm resize-none"
              />

              <button
                type="submit"
                disabled={isSubmitting || !user}
                className="w-full py-2.5 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] disabled:opacity-50 transition-colors"
              >
                {isSubmitting ? 'Mengirim...' : 'Kirim Penilaian'}
              </button>

              <div className="pt-3 border-t border-[#E2DCD0] flex items-center justify-between gap-3 text-xs">
                <span className="text-[#4F5A54]">Ingin menilai langsung di peta?</span>
                <a
                  href="https://www.google.com/maps/search/?api=1&query=KUA+Kecamatan+Welahan+Jepara"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#0F4C36] hover:underline whitespace-nowrap shrink-0"
                >
                  Ulasan Google Maps
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </form>
          </div>

          <div className="lg:col-span-7">
            {isLoadingSkm ? (
              <p className="text-sm text-[#4F5A54]">Memuat tanggapan masyarakat...</p>
            ) : skmReadBlocked ? (
              <div className="border-t border-b border-[#E2DCD0] py-14 text-center space-y-2">
                <p className="font-serif text-2xl text-[#17211C]">
                  Akses Ulasan Belum Diaktifkan
                </p>
                <p className="text-sm text-[#4F5A54] max-w-md mx-auto leading-relaxed">
                  Admin perlu mempublikasikan isi <span className="font-mono text-xs">firestore.rules</span> ke{' '}
                  <span className="font-medium text-[#17211C]">Firebase Console → pelayanan-terpadu-kua-welahan → Firestore Database → Rules</span>.
                </p>
              </div>
            ) : feedbackList.length === 0 ? (
              <div className="border-t border-b border-[#E2DCD0] py-14 text-center">
                <p className="font-serif text-2xl text-[#17211C] mb-2">
                  Belum Ada Tanggapan Tercatat
                </p>
                <p className="text-sm text-[#4F5A54] max-w-sm mx-auto">
                  Jadilah warga pertama yang menyampaikan penilaian atas layanan KUA Kecamatan
                  Welahan.
                </p>
              </div>
            ) : (
              <div className="border-t border-[#E2DCD0] divide-y divide-[#E2DCD0]">
                {feedbackList.map((item) => {
                  const cat = SERVICE_CATEGORIES.find((c) => c.id === item.serviceCategory);
                  return (
                    <article key={item.id} className="py-6 space-y-2">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2 text-xs text-[#6B726D]">
                          <span className="font-semibold text-[#17211C]">{item.displayName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{cat?.shortLabel}</span>
                        </div>
                        <span className="font-mono text-xs text-[#A17C2F] tabular-nums">
                          {item.rating} / 5
                        </span>
                      </div>
                      <p className="text-sm text-[#2B3530] leading-relaxed">{item.comment}</p>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox */}
      {selectedImage && (
        <div
          className="fixed inset-0 z-50 bg-[#111915]/90 flex items-center justify-center p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedImage(null)}
        >
          <div
            className="max-w-4xl w-full bg-[#FAF8F4] border border-[#E2DCD0] overflow-hidden animate-kua-reveal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-[#E2DCD0]">
              <span className="text-xs font-mono text-[#A17C2F]">
                {selectedImage.figureLabel} — {selectedImage.date}
              </span>
              <button
                type="button"
                onClick={() => setSelectedImage(null)}
                aria-label="Tutup foto"
                className="h-9 w-9 flex items-center justify-center text-[#17211C] hover:bg-[#EDE9E0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={selectedImage.src}
              alt={selectedImage.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[70vh] object-contain bg-[#17211C]"
            />
            <div className="p-5">
              <h3 className="font-serif text-xl font-semibold text-[#17211C]">
                {selectedImage.title}
              </h3>
              <p className="text-xs text-[#4F5A54] mt-1 leading-relaxed">{selectedImage.caption}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
