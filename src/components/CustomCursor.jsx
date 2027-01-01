import React, { useEffect, useRef } from 'react';

const SPARK_COLORS = ['#00e5ff', '#38bdf8', '#c084fc', '#f472b6', '#fbbf24'];
const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], [role="tab"], [role="menuitem"], .cursor-pointer, [data-h-ch], [data-scr], label';
const TEXT_INPUT_SELECTOR = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="file"]), textarea, [contenteditable="true"]';

export default function CustomCursor() {
  const canvasRef = useRef(null);
  const ringRef = useRef(null);
  const dotRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

    const canvas = canvasRef.current;
    const ring = ringRef.current;
    const dot = dotRef.current;
    if (!canvas || !ring || !dot) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    document.documentElement.classList.add('has-custom-cursor');

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    let mouseX = -100;
    let mouseY = -100;
    let lastEmitX = -100;
    let lastEmitY = -100;
    let ringX = -100;
    let ringY = -100;
    let isVisible = false;
    let isHovering = false;
    let isPressed = false;
    let isTextField = false;
    let isTabVisible = document.visibilityState === 'visible';
    let rafId = null;

    const sparks = [];
    const ripples = [];
    const MAX_SPARKS = 55;

    const emitSparks = (x, y, count, speedScale = 1, burst = false) => {
      for (let i = 0; i < count; i++) {
        if (sparks.length >= MAX_SPARKS) {
          sparks.shift();
        }
        const angle = burst
          ? (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4
          : Math.random() * Math.PI * 2;
        const speed = (burst ? 1.8 + Math.random() * 2.8 : 0.45 + Math.random() * 1.15) * speedScale;
        sparks.push({
          x: x + (burst ? 0 : (Math.random() - 0.5) * 5),
          y: y + (burst ? 0 : (Math.random() - 0.5) * 5),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed + (burst ? 0 : 0.15),
          size: burst ? 1.8 + Math.random() * 2.2 : 1.2 + Math.random() * 1.8,
          alpha: 0.95,
          decay: burst ? 0.028 + Math.random() * 0.018 : 0.024 + Math.random() * 0.02,
          color: SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)],
        });
      }
    };

    const ensureLoop = () => {
      if (!rafId && isTabVisible) {
        rafId = requestAnimationFrame(render);
      }
    };

    const updateElementState = (target) => {
      if (!target || typeof target.closest !== 'function') {
        isHovering = false;
        isTextField = false;
        return;
      }
      isTextField = Boolean(target.closest(TEXT_INPUT_SELECTOR));
      isHovering = !isTextField && Boolean(target.closest(INTERACTIVE_SELECTOR));
    };

    const handlePointerMove = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;

      mouseX = e.clientX;
      mouseY = e.clientY;

      if (!isVisible) {
        isVisible = true;
        ringX = mouseX;
        ringY = mouseY;
        lastEmitX = mouseX;
        lastEmitY = mouseY;
      }

      const dx = mouseX - lastEmitX;
      const dy = mouseY - lastEmitY;
      const dist = Math.hypot(dx, dy);

      if (dist > 6) {
        const count = Math.min(3, Math.max(1, Math.floor(dist / 12)));
        emitSparks(mouseX, mouseY, count, Math.min(1.5, dist / 24), false);
        lastEmitX = mouseX;
        lastEmitY = mouseY;
      }

      updateElementState(e.target);
      ensureLoop();
    };

    const handlePointerDown = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      isPressed = true;
      mouseX = e.clientX;
      mouseY = e.clientY;
      isVisible = true;
      emitSparks(mouseX, mouseY, 10, 1.0, true);
      ripples.push({
        x: mouseX,
        y: mouseY,
        radius: 10,
        maxRadius: 42,
        alpha: 0.75,
      });
      ensureLoop();
    };

    const handlePointerUp = () => {
      isPressed = false;
      ensureLoop();
    };

    const handleMouseLeave = () => {
      isVisible = false;
      isHovering = false;
      isPressed = false;
      ensureLoop();
    };

    const handleVisibilityChange = () => {
      isTabVisible = document.visibilityState === 'visible';
      if (!isTabVisible && rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      } else if (isTabVisible) {
        ensureLoop();
      }
    };

    const render = () => {
      rafId = null;
      if (!isTabVisible) return;

      // Smooth spring-like lerp for outer neon ring
      ringX += (mouseX - ringX) * 0.18;
      ringY += (mouseY - ringY) * 0.18;

      const ringScale = isPressed ? 0.78 : isHovering ? 1.55 : isTextField ? 0.45 : 1;
      const dotScale = isPressed ? 1.45 : isHovering ? 0.55 : 1;
      const showCursor = isVisible && !isTextField;

      dot.style.opacity = showCursor ? '1' : '0';
      dot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%) scale(${dotScale})`;

      ring.style.opacity = showCursor ? (isHovering ? '0.95' : '0.8') : '0';
      ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) scale(${ringScale})`;
      ring.dataset.hover = isHovering ? 'true' : 'false';
      ring.dataset.pressed = isPressed ? 'true' : 'false';

      // Clear & draw spark dots + click ripples
      ctx.clearRect(0, 0, width, height);

      if (ripples.length > 0) {
        let rw = 0;
        for (let i = 0; i < ripples.length; i++) {
          const rp = ripples[i];
          rp.radius += (rp.maxRadius - rp.radius) * 0.14;
          rp.alpha -= 0.04;
          if (rp.alpha > 0.02) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(0, 229, 255, ${rp.alpha.toFixed(3)})`;
            ctx.lineWidth = 1.6;
            ctx.shadowColor = '#c084fc';
            ctx.shadowBlur = 10;
            ctx.stroke();
            ctx.restore();
            ripples[rw++] = rp;
          }
        }
        ripples.length = rw;
      }

      if (sparks.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        let sw = 0;
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.vx *= 0.96;
          sp.vy *= 0.96;
          sp.alpha -= sp.decay;

          if (sp.alpha > 0.02) {
            // Outer colored neon halo
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, sp.size * 2.1, 0, Math.PI * 2);
            ctx.fillStyle = sp.color;
            ctx.globalAlpha = sp.alpha * 0.32;
            ctx.fill();

            // Bright crisp core dot
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, sp.size * 0.85, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = sp.alpha * 0.92;
            ctx.fill();

            sparks[sw++] = sp;
          }
        }
        sparks.length = sw;
        ctx.restore();
      }

      const ringSettled = Math.abs(mouseX - ringX) < 0.25 && Math.abs(mouseY - ringY) < 0.25;
      if (!ringSettled || sparks.length > 0 || ripples.length > 0) {
        rafId = requestAnimationFrame(render);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('resize', resize, { passive: true });

    return () => {
      document.documentElement.classList.remove('has-custom-cursor');
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('mouseleave', handleMouseLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvasRef}
        className="custom-cursor-canvas fixed inset-0 z-[9998] pointer-events-none"
        aria-hidden="true"
      />
      <div
        ref={ringRef}
        className="custom-cursor-ring fixed top-0 left-0 z-[9999] pointer-events-none"
        aria-hidden="true"
      />
      <div
        ref={dotRef}
        className="custom-cursor-dot fixed top-0 left-0 z-[10000] pointer-events-none"
        aria-hidden="true"
      />
    </>
  );
}
