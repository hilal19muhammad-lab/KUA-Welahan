import { useEffect, useState } from 'react';
import { CheckSquare, Square, X, ArrowRight, ExternalLink } from 'lucide-react';
import type { ServiceDefinition } from '../types';
import { KUA_PROFILE, SERVICE_CATEGORIES } from '../data/kuaData';

interface ServiceDetailDrawerProps {
  service: ServiceDefinition | null;
  onClose: () => void;
  onApply: (service: ServiceDefinition, checkedCount: number) => void;
}

export function ServiceDetailDrawer({ service, onClose, onApply }: ServiceDetailDrawerProps) {
  const [checkedIndices, setCheckedIndices] = useState<Record<number, boolean>>({});

  useEffect(() => {
    setCheckedIndices({});
  }, [service?.code]);

  useEffect(() => {
    if (!service) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [service, onClose]);

  if (!service) return null;

  const category = SERVICE_CATEGORIES.find((c) => c.id === service.category);
  const checkedCount = Object.values(checkedIndices).filter(Boolean).length;
  const totalCount = service.requirements.length;
  const allReady = checkedCount === totalCount;

  const toggleItem = (idx: number) => {
    setCheckedIndices((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#17211C]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#FAF8F4] h-full overflow-y-auto border-l border-[#E2DCD0] flex flex-col animate-kua-reveal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="sticky top-0 z-10 bg-[#FAF8F4]/95 backdrop-blur-sm border-b border-[#E2DCD0] px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-[#4F5A54] min-w-0">
            <span className="font-mono text-[#A17C2F] font-medium whitespace-nowrap">
              {service.code}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{category?.label}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup rincian layanan"
            className="h-10 w-10 flex items-center justify-center text-[#17211C] hover:bg-[#EDE9E0] transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 sm:p-10 space-y-10 flex-1">
          <div>
            <p className="text-xs tracking-wide text-[#4F5A54] mb-3">
              Standar Pelayanan Kepdirjen Bimas Islam No. 888 Tahun 2026
            </p>
            <h2
              id="service-drawer-title"
              className="font-serif text-3xl sm:text-4xl font-semibold text-[#17211C] leading-tight mb-4"
            >
              {service.title}
            </h2>
            <p className="text-base text-[#4F5A54] leading-relaxed max-w-[65ch]">
              {service.summary}
            </p>
          </div>

          {/* Accession Metadata Grid */}
          <dl className="grid grid-cols-1 sm:grid-cols-3 border-t border-b border-[#E2DCD0] divide-y sm:divide-y-0 sm:divide-x divide-[#E2DCD0]">
            <div className="py-4 sm:pr-5">
              <dt className="text-xs text-[#6B726D] mb-1.5">Biaya Layanan</dt>
              <dd className="text-sm font-medium text-[#17211C] leading-snug">{service.fee}</dd>
            </div>
            <div className="py-4 sm:px-5">
              <dt className="text-xs text-[#6B726D] mb-1.5">Estimasi Penyelesaian</dt>
              <dd className="text-sm font-medium text-[#17211C] leading-snug">{service.sla}</dd>
            </div>
            <div className="py-4 sm:pl-5">
              <dt className="text-xs text-[#6B726D] mb-1.5">Produk Layanan</dt>
              <dd className="text-sm font-medium text-[#17211C] leading-snug">
                {service.outputDocument}
              </dd>
            </div>
          </dl>

          {/* Interactive Checklist */}
          <section>
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <h3 className="font-serif text-2xl font-semibold text-[#17211C]">
                Persyaratan Dokumen
              </h3>
              <span className="text-xs font-mono tabular-nums text-[#4F5A54] whitespace-nowrap">
                {checkedCount} / {totalCount} siap
              </span>
            </div>
            <p className="text-xs text-[#6B726D] mb-4">
              Tandai berkas yang sudah Anda siapkan untuk memudahkan verifikasi awal saat pengajuan.
            </p>
            <div className="border-t border-[#E2DCD0] divide-y divide-[#E2DCD0]">
              {service.requirements.map((req, idx) => {
                const isChecked = Boolean(checkedIndices[idx]);
                return (
                  <button
                    key={req}
                    type="button"
                    onClick={() => toggleItem(idx)}
                    className="w-full py-3.5 flex items-start gap-3 text-left hover:bg-[#F3EFE6] transition-colors px-2 -mx-2"
                  >
                    {isChecked ? (
                      <CheckSquare className="h-5 w-5 text-[#0F4C36] shrink-0 mt-0.5" />
                    ) : (
                      <Square className="h-5 w-5 text-[#8A8579] shrink-0 mt-0.5" />
                    )}
                    <span
                      className={`text-sm leading-relaxed ${
                        isChecked ? 'text-[#0F4C36] font-medium' : 'text-[#2B3530]'
                      }`}
                    >
                      {req}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Procedures */}
          <section>
            <h3 className="font-serif text-2xl font-semibold text-[#17211C] mb-4">
              Mekanisme & Prosedur
            </h3>
            <ol className="space-y-4 border-t border-[#E2DCD0] pt-5">
              {service.procedures.map((step, idx) => (
                <li key={step} className="flex items-start gap-4">
                  <span className="font-mono text-xs text-[#A17C2F] tabular-nums pt-1 w-6 shrink-0">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span className="text-sm text-[#2B3530] leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* Related official portals */}
          {service.category === 'nikah' && (
            <div className="bg-white border border-[#E2DCD0] p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#17211C]">Terintegrasi dengan SIMKAH Gen 4</p>
                <p className="text-xs text-[#4F5A54] mt-0.5">
                  Pendaftaran resmi nasional juga dapat diakses melalui portal Kementerian Agama.
                </p>
              </div>
              <a
                href={KUA_PROFILE.simkahUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F4C36] hover:underline whitespace-nowrap shrink-0"
              >
                Buka SIMKAH
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          {service.category === 'wakaf' && (
            <div className="bg-white border border-[#E2DCD0] p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#17211C]">Sistem Informasi Wakaf (SIWAK)</p>
                <p className="text-xs text-[#4F5A54] mt-0.5">
                  Pantau literasi dan regulasi perwakafan nasional melalui portal Kemenag RI.
                </p>
              </div>
              <a
                href={KUA_PROFILE.siwakUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F4C36] hover:underline whitespace-nowrap shrink-0"
              >
                Buka SIWAK
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          {service.category === 'kemasjidan' && (
            <div className="bg-white border border-[#E2DCD0] p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#17211C]">Sistem Informasi Masjid (SIMAS)</p>
                <p className="text-xs text-[#4F5A54] mt-0.5">
                  Direktori profil masjid dan musala terdaftar Kementerian Agama RI.
                </p>
              </div>
              <a
                href={KUA_PROFILE.simasUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F4C36] hover:underline whitespace-nowrap shrink-0"
              >
                Buka SIMAS
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Sticky action bar */}
        <div className="sticky bottom-0 bg-white border-t border-[#E2DCD0] px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#4F5A54]">
            {allReady ? (
              <span className="text-[#0F4C36] font-medium">
                Seluruh dokumen telah Anda tandai siap.
              </span>
            ) : (
              <span>Anda dapat mengajukan sekarang dan melengkapi berkas saat verifikasi.</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onApply(service, checkedCount)}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] transition-colors whitespace-nowrap shrink-0"
          >
            Ajukan Layanan Ini
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
