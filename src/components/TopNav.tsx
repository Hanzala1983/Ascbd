import { useEffect, useRef } from 'react';
import { LogOut } from 'lucide-react';
import { ActiveView, AppLang } from '../types/payroll';

interface TopNavProps {
  activeView: ActiveView;
  onChangeView: (view: ActiveView) => void;
  lang: AppLang;
  onToggleLang: () => void;
  userEmail?: string | null;
  onSignOut?: () => void;
}

const NAV_ITEMS: { id: ActiveView; bn: string; en: string }[] = [
  { id: 'duty-entry', bn: 'সদস্য তালিকা', en: 'Member List' },
  { id: 'work-summary', bn: 'কর্ম বিবরণী', en: 'Work Summary' },
  { id: 'sheet', bn: 'বেতন শীট', en: 'Salary Sheet' },
  { id: 'pdf', bn: 'PDF প্রিভিউ', en: 'PDF Preview' },
  { id: 'leave', bn: 'ছুটি', en: 'Leave' },
  { id: 'former', bn: 'প্রাক্তন সদস্য', en: 'Former Members' },
];

export default function TopNav({
  activeView,
  onChangeView,
  lang,
  onToggleLang,
  userEmail,
  onSignOut,
}: TopNavProps) {
  const isEn = lang === 'en';
  const mobileNavRef = useRef<HTMLElement | null>(null);
  const mobileBtnRefs = useRef<Partial<Record<ActiveView, HTMLButtonElement | null>>>({});
  const hasMountedRef = useRef(false);

  useEffect(() => {
    const nav = mobileNavRef.current;
    const btn = mobileBtnRefs.current[activeView];
    if (!nav || !btn) return;

    const navRect = nav.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (navRect.width <= 0) return;

    const btnCenter =
      btnRect.left - navRect.left + nav.scrollLeft + btnRect.width / 2;
    const targetLeft = btnCenter - nav.clientWidth / 2;
    const maxScroll = Math.max(0, nav.scrollWidth - nav.clientWidth);
    const clampedLeft = Math.max(0, Math.min(targetLeft, maxScroll));

    nav.scrollTo({
      left: clampedLeft,
      behavior: hasMountedRef.current ? 'smooth' : 'auto',
    });
    hasMountedRef.current = true;
  }, [activeView, lang]);

  return (
    <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Brand Emblem & Single-line Wordmark */}
        <button
          type="button"
          onClick={() => onChangeView('duty-entry')}
          className="inline-flex items-center gap-2 sm:gap-3 text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded-md py-1"
        >
          <span className="w-9 h-9 sm:w-11 sm:h-11 rounded-full overflow-hidden shrink-0 ring-1 ring-amber-500/60 shadow-xs bg-slate-950">
            <img
              src="/assets/aistudio/file_00000000b4ec81fa92e5128be7c8d6a7_e57a061f.png"
              alt={isEn ? 'Achilles Security Logo' : 'অ্যাকিলিস সিকিউরিটি লোগো'}
              className="w-full h-full object-cover scale-[1.03]"
            />
          </span>
          <span>{isEn ? 'Security Payroll' : 'নিরাপত্তা পে-রোল'}</span>
        </button>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav
          aria-label={isEn ? 'Main Navigation' : 'প্রধান নেভিগেশন'}
          className="hidden md:flex items-center gap-4 lg:gap-6 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                  isActive
                    ? 'border-slate-900 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {isEn ? item.en : item.bn}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Far-Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            title={isEn ? 'বাংলা ভাষায় পরিবর্তন করুন' : 'Switch to English'}
            aria-label={
              isEn ? 'Switch language to Bengali' : 'Switch language to English'
            }
            className="inline-flex items-center justify-center px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 active:bg-slate-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-slate-900"
          >
            En/বাং
          </button>

          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              title={
                userEmail
                  ? `${userEmail} · ${isEn ? 'Sign Out' : 'লগআউট'}`
                  : isEn
                  ? 'Sign Out'
                  : 'লগআউট'
              }
              aria-label={isEn ? 'Sign Out' : 'লগআউট'}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 active:bg-slate-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-slate-900"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {isEn ? 'Sign Out' : 'লগআউট'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Navigation Bar */}
      <nav
        ref={mobileNavRef}
        aria-label={isEn ? 'Mobile Navigation' : 'মোবাইল নেভিগেশন'}
        className="md:hidden flex items-center gap-1 px-4 py-2 border-t border-slate-100 overflow-x-auto bg-slate-50 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              ref={(el) => {
                mobileBtnRefs.current[item.id] = el;
              }}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isEn ? item.en : item.bn}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
