document.addEventListener("DOMContentLoaded", () => {
  const undoButton = document.getElementById("undo-button");
  const redoButton = document.getElementById("redo-button");
  if (undoButton && redoButton) {
    undoButton.addEventListener("click", () => runHistoryAction("undo"));
    redoButton.addEventListener("click", () => runHistoryAction("redo"));
    refreshHistoryState();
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

let historyRequestInFlight = false;

async function refreshHistoryState() {
  const result = await apiRequest("/api/status");
  if (!result.success) return;
  const undoButton = document.getElementById("undo-button");
  const redoButton = document.getElementById("redo-button");
  if (!undoButton || !redoButton) return;
  const canUndo = result.data.can_undo;
  const canRedo = result.data.can_redo;
  const historyControls = undoButton.closest('[role="group"]');
  if (historyControls) historyControls.hidden = !canUndo && !canRedo;
  undoButton.disabled = historyRequestInFlight || !canUndo;
  redoButton.disabled = historyRequestInFlight || !canRedo;
}

async function runHistoryAction(action) {
  if (historyRequestInFlight) return;
  historyRequestInFlight = true;
  const undoButton = document.getElementById("undo-button");
  const redoButton = document.getElementById("redo-button");
  undoButton.disabled = true;
  redoButton.disabled = true;
  undoButton.setAttribute("aria-busy", "true");
  redoButton.setAttribute("aria-busy", "true");

  const result = await apiRequest("/api/" + action, "POST");
  if (!result.success) {
    showMessage(result.error, true);
  } else {
    showMessage(result.message);
    window.dispatchEvent(new CustomEvent("history:applied", { detail: result.data }));
  }

  historyRequestInFlight = false;
  undoButton.removeAttribute("aria-busy");
  redoButton.removeAttribute("aria-busy");
  await refreshHistoryState();
}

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
    const result = await response.json();
    if (
      result.success && method !== "GET" &&
      /^\/api\/(stops|connections|routes)(\/\d+)?$/.test(url)
    ) {
      await refreshHistoryState();
    }
    return result;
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
