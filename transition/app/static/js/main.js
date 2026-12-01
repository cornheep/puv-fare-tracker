(() => {
  const transitionKey = "estriboPageTransition";
  const root = document.documentElement;
  const supportsPageTransition = Boolean(
    window.CSS?.supports?.("animation-name", "page-transition-out")
    && window.CSS?.supports?.("filter", "blur(6px)")
  );

  function playEntryTransition() {
    try {
      if (sessionStorage.getItem(transitionKey) !== "enter") return;
      sessionStorage.removeItem(transitionKey);
      root.classList.remove("page-transition-leave", "page-transition-enter");
      void root.offsetWidth;
      root.classList.add("page-transition-enter");
      const clearEntryState = (event) => {
        if (event && event.animationName !== "page-transition-in") return;
        root.classList.remove("page-transition-enter");
        root.removeEventListener("animationend", clearEntryState);
        window.clearTimeout(entryTimer);
      };
      const entryTimer = window.setTimeout(() => clearEntryState(), 260);
      root.addEventListener("animationend", clearEntryState);
    } catch (error) {
      // Navigation still works when browser storage is unavailable.
    }
  }

  playEntryTransition();
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      try {
        sessionStorage.setItem(transitionKey, "enter");
      } catch (error) {
        // The restored page still clears any retained exit state below.
      }
    }
    playEntryTransition();
  });

  document.addEventListener("click", (event) => {
    if (
      event.defaultPrevented
      || event.button !== 0
      || event.metaKey
      || event.ctrlKey
      || event.shiftKey
      || event.altKey
    ) return;

    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;

    const destination = new URL(link.href, window.location.href);
    if (
      destination.origin !== window.location.origin
      || (destination.pathname === window.location.pathname
        && destination.search === window.location.search)
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches
      || !supportsPageTransition
    ) return;

    event.preventDefault();
    try {
      sessionStorage.setItem(transitionKey, "enter");
    } catch (error) {
      // The outgoing transition can still play without session storage.
    }
    root.classList.add("page-transition-leave");
    window.setTimeout(() => window.location.assign(destination.href), 160);
  });
})();

document.addEventListener("DOMContentLoaded", () => {
  const undoButton = document.getElementById("undo-button");
  if (undoButton) {
    undoButton.addEventListener("click", async () => {
      if (undoButton.disabled) return;
      undoButton.disabled = true;
      undoButton.setAttribute("aria-busy", "true");
      const result = await apiRequest("/api/undo", "POST");
      if (!result.success) {
        showMessage(result.error, true);
      } else {
        showMessage(result.message);
        window.dispatchEvent(new CustomEvent("undo:complete", { detail: result.data }));
      }
      undoButton.disabled = false;
      undoButton.removeAttribute("aria-busy");
    });
  }

  const toggle = document.getElementById("nav-toggle");
  const close = document.getElementById("nav-close");
  const menu = document.getElementById("mobile-nav");
  const backdrop = document.getElementById("nav-backdrop");

  if (!toggle || !close || !menu || !backdrop) return;

  const previousBodyOverflow = document.body.style.overflow;
  let menuHideTimer;

  function openMenu() {
    window.clearTimeout(menuHideTimer);
    menu.classList.remove("hidden");
    requestAnimationFrame(() => menu.classList.remove("translate-x-full"));
    menu.setAttribute("aria-hidden", "false");
    toggle.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
    backdrop.classList.remove("hidden");
    close.classList.remove("hidden");
    close.classList.add("flex");
  }

  function closeMenu() {
    menu.classList.add("translate-x-full");
    menu.setAttribute("aria-hidden", "true");
    toggle.setAttribute("aria-expanded", "false");
    document.body.style.overflow = previousBodyOverflow;
    backdrop.classList.add("hidden");
    close.classList.add("hidden");
    close.classList.remove("flex");
    menuHideTimer = window.setTimeout(() => menu.classList.add("hidden"), 300);
  }

  toggle.addEventListener("click", openMenu);
  close.addEventListener("click", closeMenu);
  backdrop.addEventListener("click", closeMenu);
  menu.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) closeMenu();
  });
});

document.addEventListener("DOMContentLoaded", () => {
  const modal = document.getElementById("welcome-modal");
  const notice = document.getElementById("welcome-notice");
  const summary = document.getElementById("welcome-summary");
  const nextButton = document.getElementById("welcome-next");
  const continueButton = document.getElementById("welcome-continue");
  const skipCheckbox = document.getElementById("welcome-skip");

  if (!modal || !notice || !summary || !nextButton || !continueButton || !skipCheckbox) return;

  const preferenceKey = "estriboWelcomeDismissed";
  const sessionKey = "estriboWelcomeSeen";
  let hasSeenThisSession = false;
  let hasDismissedOnDevice = false;

  try {
    hasSeenThisSession = sessionStorage.getItem(sessionKey) === "true";
    hasDismissedOnDevice = localStorage.getItem(preferenceKey) === "true";
  } catch (error) {
    // Continue to show the welcome dialog when storage is unavailable.
  }

  if (hasSeenThisSession || hasDismissedOnDevice) return;

  const previousBodyOverflow = document.body.style.overflow;
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  nextButton.focus();

  nextButton.addEventListener("click", () => {
    notice.classList.add("hidden");
    summary.classList.remove("hidden");
    modal.setAttribute("aria-labelledby", "summary-title");
    modal.setAttribute("aria-describedby", "summary-description");
    continueButton.focus();
  });

  continueButton.addEventListener("click", () => {
    try {
      sessionStorage.setItem(sessionKey, "true");
      if (skipCheckbox.checked) {
        localStorage.setItem(preferenceKey, "true");
      }
    } catch (error) {
      // The dialog can still be dismissed even when storage is unavailable.
    }

    modal.classList.add("hidden");
    modal.classList.remove("flex");
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = previousBodyOverflow;
  });

  modal.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;

    const focusableElements = Array.from(
      modal.querySelectorAll("button:not([disabled]), input:not([disabled])")
    ).filter((element) => !element.closest(".hidden"));
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];

    if (event.shiftKey && document.activeElement === firstElement) {
      event.preventDefault();
      lastElement.focus();
    } else if (!event.shiftKey && document.activeElement === lastElement) {
      event.preventDefault();
      firstElement.focus();
    }
  });
});

async function apiRequest(url, method = "GET", body = null) {
  const options = { method: method, headers: { "Content-Type": "application/json" } };
  if (body !== null) {
    options.body = JSON.stringify(body);
  }
  try {
    const response = await fetch(url, options);
    return await response.json();
  } catch (problem) {
    return { success: false, error: "Could not reach the server or the response was invalid." };
  }
}

function showMessage(text, isError = false) {
  const box = document.getElementById("message");
  box.textContent = text;
  box.className = isError
    ? "notice-error mb-4 rounded-lg border px-4 py-3"
    : "notice-success mb-4 rounded-lg border px-4 py-3";
  box.hidden = false;
}

function clearMessage() {
  const box = document.getElementById("message");
  box.hidden = true;
  box.textContent = "";
}
