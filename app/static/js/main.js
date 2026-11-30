document.addEventListener("DOMContentLoaded", () => {
  const toggle = document.getElementById("nav-toggle");
  const close = document.getElementById("nav-close");
  const menu = document.getElementById("mobile-nav");
  const backdrop = document.getElementById("nav-backdrop");

  if (!toggle || !close || !menu || !backdrop) return;

  const previousBodyOverflow = document.body.style.overflow;

  function openMenu() {
    menu.classList.remove("translate-x-full");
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
  }

  toggle.addEventListener("click", openMenu);
  close.addEventListener("click", closeMenu);
  backdrop.addEventListener("click", closeMenu);
  menu.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 760) closeMenu();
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
    ? "mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-red-900"
    : "mb-4 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-green-900";
  box.hidden = false;
}

function clearMessage() {
  const box = document.getElementById("message");
  box.hidden = true;
  box.textContent = "";
}
