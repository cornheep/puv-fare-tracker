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

function hidePreloader() {
  try {
    sessionStorage.setItem("estriboPreloaderSeen", "true");
  } catch (e) {}
  const preloader = document.getElementById("page-preloader");
  if (!preloader || preloader.dataset.dismissed === "true") return;
  preloader.dataset.dismissed = "true";
  preloader.classList.add("is-done");
  window.setTimeout(() => preloader.remove(), 450);
}

window.addEventListener("load", () => {
  window.setTimeout(hidePreloader, 1000);
});
window.setTimeout(hidePreloader, 3500);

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

function hidePreloader() {
  try {
    sessionStorage.setItem("estriboPreloaderSeen", "true");
  } catch (e) {}
  const preloader = document.getElementById("page-preloader");
  if (!preloader || preloader.dataset.dismissed === "true") return;
  preloader.dataset.dismissed = "true";
  preloader.classList.add("is-done");
  window.setTimeout(() => preloader.remove(), 450);
}

window.addEventListener("load", () => {
  window.setTimeout(hidePreloader, 1000);
});
window.setTimeout(hidePreloader, 3500);

document.addEventListener("DOMContentLoaded", () => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const scrollRevealItems = document.querySelectorAll("[data-about-reveal]");
  if (scrollRevealItems.length > 0) {
    if ("IntersectionObserver" in window && !reducedMotion.matches) {
      const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -32px 0px" });

      scrollRevealItems.forEach((item) => revealObserver.observe(item));
    } else {
      scrollRevealItems.forEach((item) => item.classList.add("is-visible"));
    }
  }

  const modal = document.getElementById("welcome-modal");
  const notice = document.getElementById("welcome-notice");
  const summary = document.getElementById("welcome-summary");
  const tutorial = document.getElementById("welcome-tutorial");
  const nextButton = document.getElementById("welcome-next");
  const continueButton = document.getElementById("welcome-continue");
  const startTutorialButton = document.getElementById("welcome-start-tutorial");
  const skipCheckbox = document.getElementById("welcome-skip");
  const tutorialDontShowCheckbox = document.getElementById("tutorial-dont-show");
  const tutorialStepBadge = document.getElementById("tutorial-step-badge");
  const tutorialProgress = document.getElementById("tutorial-progress");
  const tutorialIcon = document.getElementById("tutorial-icon");
  const tutorialTitle = document.getElementById("tutorial-title");
  const tutorialDescription = document.getElementById("tutorial-description");
  const tutorialTip = document.getElementById("tutorial-tip");
  const tutorialPrevButton = document.getElementById("tutorial-prev");
  const tutorialNextButton = document.getElementById("tutorial-next");
  const tutorialSkipButton = document.getElementById("tutorial-skip");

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

  const tutorialSteps = [
    {
      title: "1. Add your transit stops",
      description: "Start on the Stops page to create the terminals, landmarks, or street corners in your network.",
      tip: "Use the search bar (or press /) to filter stops, press N to add a stop, or toggle Edit to update or remove entries.",
      icon: '<svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z"></path><circle cx="12" cy="10" r="3"></circle></svg>',
    },
    {
      title: "2. Connect neighboring stops",
      description: "Go to Connections to set the two-way distance in kilometers between any two stops that link directly.",
      tip: "Routes use these distances to calculate total trip kilometers, so connect adjacent stops before estimating fares.",
      icon: '<svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>',
    },
    {
      title: "3. Build ordered routes",
      description: "Open Routes to arrange at least two stops in travel order, or combine existing saved route legs.",
      tip: "If any two neighboring stops are not connected yet, the route card will show a helpful reminder.",
      icon: '<svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"></circle><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"></path><circle cx="18" cy="5" r="3"></circle></svg>',
    },
    {
      title: "4. Calculate sample fares",
      description: "Visit the Fare Calculator, choose a saved route and passenger category, and view the full segment-by-segment breakdown.",
      tip: "Press Ctrl+Enter (or Cmd+Enter) anytime to quickly calculate the fare.",
      icon: '<svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"></rect><line x1="8" y1="6" x2="16" y2="6"></line><line x1="8" y1="10" x2="10" y2="10"></line><line x1="14" y1="10" x2="16" y2="10"></line><line x1="8" y1="14" x2="10" y2="14"></line><line x1="14" y1="14" x2="16" y2="14"></line><line x1="8" y1="18" x2="16" y2="18"></line></svg>',
    },
  ];

  let currentTutorialStep = 0;

  function dismissWelcomeModal() {
    const dontShowAgain = skipCheckbox.checked || (tutorialDontShowCheckbox && tutorialDontShowCheckbox.checked);
    try {
      sessionStorage.setItem(sessionKey, "true");
      if (dontShowAgain) {
        localStorage.setItem(preferenceKey, "true");
      }
    } catch (error) {
      // The dialog can still be dismissed even when storage is unavailable.
    }

    window.setDialogOpen(modal, false);
  }

  function renderTutorialStep() {
    if (!tutorial) return;
    const step = tutorialSteps[currentTutorialStep];
    tutorialStepBadge.textContent = `Step ${currentTutorialStep + 1} of ${tutorialSteps.length}`;
    tutorialIcon.innerHTML = step.icon;
    tutorialTitle.textContent = step.title;
    tutorialDescription.textContent = step.description;
    tutorialTip.textContent = step.tip;

    tutorialProgress.replaceChildren();
    tutorialSteps.forEach((_, index) => {
      const bar = document.createElement("span");
      bar.className = `h-1.5 rounded-full transition-colors ${index <= currentTutorialStep ? "bg-maroon" : "bg-border-light"}`;
      tutorialProgress.appendChild(bar);
    });

    tutorialPrevButton.disabled = currentTutorialStep === 0;
    tutorialNextButton.textContent = currentTutorialStep === tutorialSteps.length - 1
      ? "Finish & explore"
      : "Next step";
  }

  window.setDialogOpen(modal, true);
  requestAnimationFrame(() => nextButton.focus());

  nextButton.addEventListener("click", () => {
    notice.classList.add("hidden");
    summary.classList.remove("hidden");
    modal.setAttribute("aria-labelledby", "summary-title");
    modal.setAttribute("aria-describedby", "summary-description");
    (startTutorialButton || continueButton).focus();
  });

  if (skipCheckbox && tutorialDontShowCheckbox) {
    skipCheckbox.addEventListener("change", () => {
      tutorialDontShowCheckbox.checked = skipCheckbox.checked;
    });
    tutorialDontShowCheckbox.addEventListener("change", () => {
      skipCheckbox.checked = tutorialDontShowCheckbox.checked;
    });
  }

  continueButton.addEventListener("click", dismissWelcomeModal);

  if (startTutorialButton && tutorial) {
    startTutorialButton.addEventListener("click", () => {
      summary.classList.add("hidden");
      tutorial.classList.remove("hidden");
      currentTutorialStep = 0;
      renderTutorialStep();
      modal.setAttribute("aria-labelledby", "tutorial-title");
      modal.setAttribute("aria-describedby", "tutorial-description");
      tutorialNextButton.focus();
    });

    tutorialPrevButton.addEventListener("click", () => {
      if (currentTutorialStep > 0) {
        currentTutorialStep -= 1;
        renderTutorialStep();
      }
    });

    tutorialNextButton.addEventListener("click", () => {
      if (currentTutorialStep < tutorialSteps.length - 1) {
        currentTutorialStep += 1;
        renderTutorialStep();
      } else {
        dismissWelcomeModal();
      }
    });

    tutorialSkipButton.addEventListener("click", dismissWelcomeModal);
  }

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

function hidePreloader() {
  try {
    sessionStorage.setItem("estriboPreloaderSeen", "true");
  } catch (e) {}
  const preloader = document.getElementById("page-preloader");
  if (!preloader || preloader.dataset.dismissed === "true") return;
  preloader.dataset.dismissed = "true";
  preloader.classList.add("is-done");
  window.setTimeout(() => preloader.remove(), 450);
}

window.addEventListener("load", () => {
  window.setTimeout(hidePreloader, 1000);
});
window.setTimeout(hidePreloader, 3500);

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
