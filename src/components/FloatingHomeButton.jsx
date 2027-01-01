import React, { useState, useEffect } from 'react';
import { RealisticHome } from './RealisticIcons';
import { soundController } from '../utils/audio';
import { scrollToTarget } from '../utils/smoothScroll';

export default function FloatingHomeButton() {
  const [isVisible, setIsVisible] = useState(false);
  const [isPressed, setIsPressed] = useState(false);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const pastThreshold = (window.pageYOffset || window.scrollY || 0) > 350;
          setIsVisible((prev) => (prev !== pastThreshold ? pastThreshold : prev));
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToHome = () => {
    soundController.playClick?.();
    scrollToTarget(0);
    // Clear URL hash to keep URL clean
    if (window.location.hash) {
      try {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch (e) {}
    }
  };

  if (!isVisible) return null;

  return (
    <aside
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-3 sm:bottom-6 sm:right-6 z-40 pointer-events-auto animate-in fade-in slide-in-from-bottom-3 duration-300"
      aria-label="Back to top and home page"
    >
      <button
        type="button"
        onPointerDown={() => setIsPressed(true)}
        onPointerUp={() => setTimeout(() => setIsPressed(false), 350)}
        onPointerLeave={() => setIsPressed(false)}
        onClick={scrollToHome}
        style={{
          borderColor: isPressed ? '#c084fc' : 'rgba(192, 132, 252, 0.6)',
          boxShadow: isPressed
            ? '0 0 25px rgba(192, 132, 252, 0.85)'
            : '0 10px 30px rgba(0,0,0,0.8), 0 0 15px rgba(168, 85, 247, 0.4)',
        }}
        className="group flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 rounded-full bg-obsidian-950/90 hover:bg-obsidian-900 border border-white/20 hover:border-cyan-400/60 shadow-[0_10px_30px_rgba(0,0,0,0.8),0_0_20px_rgba(6,182,212,0.25)] hover:shadow-neon-cyan backdrop-blur-xl transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer text-slate-200 hover:text-white"
        title="Quick jump to Home Page (Top)"
      >
        <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/10 border border-white/20 flex items-center justify-center group-hover:bg-white/15 group-hover:border-cyan-400/50 transition-all shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)]">
          <RealisticHome className="w-4 h-4 sm:w-[18px] sm:h-[18px] drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)] group-hover:-translate-y-0.5 transition-transform" />
        </div>
        <span className="text-[11px] sm:text-xs font-outfit font-extrabold tracking-wide uppercase text-transparent bg-clip-text bg-gradient-to-r from-cyan-200 via-white to-sky-300">
          Home
        </span>
      </button>
    </aside>
  );
}
