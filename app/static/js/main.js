const dialogTimers = new WeakMap();
const dialogFrames = new WeakMap();
const activeDialogs = new Set();
const DIALOG_TRANSITION_MS = 220;

window.setDialogOpen = (dialog, isOpen) => {
  window.clearTimeout(dialogTimers.get(dialog));
  cancelAnimationFrame(dialogFrames.get(dialog));

  if (isOpen) {
    activeDialogs.add(dialog);
    dialog.classList.remove("hidden");
    dialog.classList.add("flex");
    dialog.setAttribute("aria-hidden", "false");
    dialog.dataset.open = "false";
    document.body.classList.add("overflow-hidden");
    dialogFrames.set(dialog, requestAnimationFrame(() => {
      dialog.dataset.open = "true";
    }));
    return;
  }

  dialog.dataset.open = "false";
  dialog.setAttribute("aria-hidden", "true");
  dialogTimers.set(dialog, window.setTimeout(() => {
    dialog.classList.add("hidden");
    dialog.classList.remove("flex");
    activeDialogs.delete(dialog);
    if (activeDialogs.size === 0) document.body.classList.remove("overflow-hidden");
  }, DIALOG_TRANSITION_MS));
};

document.addEventListener("DOMContentLoaded", () => {
  const confirmDialog = document.getElementById("confirm-dialog");
  const confirmMessage = document.getElementById("confirm-message");
  const confirmAccept = document.getElementById("confirm-accept");
  const confirmCancel = document.getElementById("confirm-cancel");
  let resolveConfirmation;
  let previousFocus;

  function closeConfirmation(confirmed) {
    if (!resolveConfirmation) return;
    window.setDialogOpen(confirmDialog, false);
    const resolve = resolveConfirmation;
    resolveConfirmation = null;
    resolve(confirmed);
    window.setTimeout(() => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    }, DIALOG_TRANSITION_MS);
  }

  if (confirmDialog && confirmMessage && confirmAccept && confirmCancel) {
    confirmAccept.addEventListener("click", () => closeConfirmation(true));
    confirmCancel.addEventListener("click", () => closeConfirmation(false));
    confirmDialog.addEventListener("click", (event) => {
      if (event.target === confirmDialog) closeConfirmation(false);
    });
    document.addEventListener("keydown", (event) => {
      if (!resolveConfirmation) return;
      if (event.key === "Escape") {
        closeConfirmation(false);
        return;
      }
      if (event.key === "Tab") {
        const focusable = [confirmCancel, confirmAccept];
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    window.confirmAction = (message) => {
      if (resolveConfirmation) closeConfirmation(false);
      previousFocus = document.activeElement;
      confirmMessage.textContent = message;
      window.setDialogOpen(confirmDialog, true);
      requestAnimationFrame(() => confirmCancel.focus());
      return new Promise((resolve) => {
        resolveConfirmation = resolve;
      });
    };
  }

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

  let menuHideTimer;

  function openMenu() {
    window.clearTimeout(menuHideTimer);
    menu.classList.remove("hidden");
    backdrop.classList.remove("hidden");
    requestAnimationFrame(() => {
      menu.classList.add("is-open");
      menu.classList.remove("opacity-0");
      backdrop.classList.remove("opacity-0");
    });
    menu.setAttribute("aria-hidden", "false");
    toggle.setAttribute("aria-expanded", "true");
    document.body.classList.add("overflow-hidden");
    close.classList.remove("hidden");
    close.classList.add("flex");
  }

  function closeMenu() {
    menu.classList.remove("is-open");
    menu.classList.add("opacity-0");
    menu.setAttribute("aria-hidden", "true");
    toggle.setAttribute("aria-expanded", "false");
    document.body.classList.remove("overflow-hidden");
    backdrop.classList.add("opacity-0");
    close.classList.add("hidden");
    close.classList.remove("flex");
    menuHideTimer = window.setTimeout(() => {
      menu.classList.add("hidden");
      backdrop.classList.add("hidden");
    }, 250);
  }

  toggle.addEventListener("click", openMenu);
  close.addEventListener("click", closeMenu);
  backdrop.addEventListener("click", closeMenu);
  menu.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") closeMenu();
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) closeMenu();
  });
});

let historyRequestInFlight = false;
let messageTimer;
let toastHideTimer;
let toastClearTimer;
let shakeTimer;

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

  window.setDialogOpen(modal, true);
  requestAnimationFrame(() => nextButton.focus());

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

    window.setDialogOpen(modal, false);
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

function showMessage(text, isError = false, invalidTargets = []) {
  const box = document.getElementById("message");
  if (!box) return;
  window.clearTimeout(messageTimer);
  window.clearTimeout(toastHideTimer);
  window.clearTimeout(toastClearTimer);
  box.querySelector("[data-message-text]").textContent = text;
  box.className = isError
    ? "toast-message notice-error"
    : "toast-message notice-success";
  box.setAttribute("role", isError ? "alert" : "status");
  box.setAttribute("aria-live", isError ? "assertive" : "polite");
  const wasHidden = box.hidden;
  const wasClosing = box.dataset.visible === "false";
  box.hidden = false;
  if (wasHidden || wasClosing) {
    box.dataset.visible = "false";
    requestAnimationFrame(() => {
      if (!box.hidden) box.dataset.visible = "true";
    });
  }

  if (isError) {
    const targets = Array.isArray(invalidTargets) ? invalidTargets : [invalidTargets];
    targets.filter((target) => target instanceof HTMLElement).forEach((target) => {
      target.classList.add("field-invalid");
      target.setAttribute("aria-invalid", "true");
    });
    const source = targets.find((target) => target instanceof HTMLElement) || document.activeElement;
    if (source instanceof HTMLElement && source.matches("input, select, textarea")) source.focus();
    const form = source instanceof HTMLElement ? source.closest("form") : null;
    const dialog = form?.closest('[role="dialog"]');
    const container = form?.closest(".panel") || dialog?.firstElementChild || form;
    if (container) {
      container.classList.remove("shake-horizontal");
      void container.offsetWidth;
      container.classList.add("shake-horizontal");
      window.clearTimeout(shakeTimer);
      shakeTimer = window.setTimeout(() => container.classList.remove("shake-horizontal"), 500);
    }
  }

  messageTimer = window.setTimeout(() => {
    hideMessage();
  }, isError ? 7000 : 4500);
}

function hideMessage() {
  const box = document.getElementById("message");
  if (!box || box.hidden) return;
  box.dataset.visible = "false";
  toastHideTimer = window.setTimeout(() => {
    if (box.dataset.visible === "false") box.hidden = true;
  }, 200);
}

function clearMessage() {
  window.clearTimeout(messageTimer);
  const box = document.getElementById("message");
  if (!box) return;
  if (box.hidden) {
    box.querySelector("[data-message-text]").textContent = "";
    return;
  }
  hideMessage();
  window.clearTimeout(toastClearTimer);
  toastClearTimer = window.setTimeout(() => {
    if (box.dataset.visible === "false") box.querySelector("[data-message-text]").textContent = "";
  }, 200);
}

document.addEventListener("DOMContentLoaded", () => {
  document.querySelector("#message .toast-dismiss")?.addEventListener("click", clearMessage);
});

function clearInvalidState(target) {
  if (!(target instanceof HTMLElement)) return;
  target.classList.remove("field-invalid");
  target.removeAttribute("aria-invalid");
}

document.addEventListener("input", (event) => clearInvalidState(event.target));
document.addEventListener("change", (event) => clearInvalidState(event.target));
document.addEventListener("reset", (event) => {
  if (!(event.target instanceof HTMLFormElement)) return;
  event.target.querySelectorAll(".field-invalid").forEach(clearInvalidState);
  const container = event.target.closest(".panel") || event.target.closest('[role="dialog"]')?.firstElementChild;
  container?.classList.remove("shake-horizontal");
});
