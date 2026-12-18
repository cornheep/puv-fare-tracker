document.addEventListener("DOMContentLoaded", () => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const aboutRevealItems = document.querySelectorAll("[data-about-reveal]");

  if (aboutRevealItems.length > 0) {
    if ("IntersectionObserver" in window && !reducedMotion.matches) {
      const aboutObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -32px 0px" });

      aboutRevealItems.forEach((item) => aboutObserver.observe(item));
    } else {
      aboutRevealItems.forEach((item) => item.classList.add("is-visible"));
    }
  }
});
