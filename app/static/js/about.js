document.addEventListener("DOMContentLoaded", () => {
  const section = document.getElementById("developers");
  if (!section) return;

  const revealItems = section.querySelectorAll("[data-developer-reveal]");
  const parallaxItems = section.querySelectorAll("[data-developer-parallax]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  if ("IntersectionObserver" in window && !reducedMotion.matches) {
    section.classList.add("developer-motion-ready");
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12 });

    revealItems.forEach((item, index) => {
      item.style.transitionDelay = `${Math.min(index % 5, 4) * 70}ms`;
      revealObserver.observe(item);
    });
  }

  if (reducedMotion.matches) return;

  let frameRequested = false;
  function updateParallax() {
    if (!section.isConnected) return;
    const sectionRect = section.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    if (sectionRect.bottom < 0 || sectionRect.top > viewportHeight) {
      frameRequested = false;
      return;
    }

    const sectionCenter = sectionRect.top + sectionRect.height / 2;
    const progress = (viewportHeight / 2 - sectionCenter) / (viewportHeight + sectionRect.height / 2);
    const boundedProgress = Math.max(-1, Math.min(1, progress));
    parallaxItems.forEach((item, index) => {
      const speed = index === 0 ? -18 : 10 + (index % 4) * 5;
      item.style.setProperty("--developer-parallax-y", `${boundedProgress * speed}px`);
    });
    frameRequested = false;
  }

  function requestParallaxUpdate() {
    if (frameRequested) return;
    frameRequested = true;
    window.requestAnimationFrame(updateParallax);
  }

  window.addEventListener("scroll", requestParallaxUpdate, { passive: true });
  window.addEventListener("resize", requestParallaxUpdate);
  requestParallaxUpdate();
});
