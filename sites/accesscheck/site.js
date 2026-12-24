import { App, matchPeerEvidenceReceipt } from "./js/app.js";

const DIALOGS = {
  update_requirements: {
    title: "Approve change to your accessibility requirements?",
    sentence:
      "The assistant wants to change your accessibility requirements. Review every change below before applying it.",
    confirm: "Apply requirement change",
    decline: "Keep current requirements",
  },
  send_followup_inquiry: {
    title: "Approve follow-up accessibility question?",
    sentence:
      "This records an approved inquiry receipt on this page (no email is sent automatically by this demo site). Review the exact venue, recipient, and question below.",
    confirm: "Approve follow-up",
    decline: "Don't approve",
  },
};

function openConfirmDialog({ title, sentence, confirm, decline, details, opener }) {
  return new Promise((resolve) => {
    const returnTarget = opener || document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "confirm-dialog";
    const h = document.createElement("h2");
    h.id = "confirm-dialog-title";
    h.textContent = title;
    h.className = "confirm-title";
    h.tabIndex = -1;
    dialog.setAttribute("aria-labelledby", h.id);

    const p = document.createElement("p");
    p.textContent = sentence;
    p.className = "confirm-sentence";
    const pre = document.createElement("pre");
    pre.className = "confirm-details";
    pre.textContent = details;

    const row = document.createElement("div");
    row.className = "confirm-buttons";
    const noBtn = document.createElement("button");
    noBtn.type = "button";
    noBtn.className = "btn btn-secondary";
    noBtn.textContent = decline;
    const yesBtn = document.createElement("button");
    yesBtn.type = "button";
    yesBtn.className = "btn";
    yesBtn.textContent = confirm;

    const finish = (value) => {
      dialog.close();
      dialog.remove();
      // Restore keyboard focus per WCAG 2.2 modal guidance.
      if (returnTarget && returnTarget.isConnected && typeof returnTarget.focus === "function") {
        returnTarget.focus();
      } else {
        const fallback = document.querySelector("#live-status");
        if (fallback) fallback.focus();
      }
      resolve(value);
    };
    noBtn.onclick = () => finish(false);
    yesBtn.onclick = () => finish(true);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish(false);
    });
    row.append(noBtn, yesBtn);
    dialog.append(h, p, pre, row);
    document.body.append(dialog);
    dialog.showModal();
    h.focus();
  });
}

function formatActionDetails(actionName, args) {
  if (actionName === "update_requirements") {
    const check = App.page.checkRequirementChange(args);
    if (!check.ok) return { refusal: check.reason };
    if (!check.changes.length) {
      return { refusal: "No requirement values would change from your current settings." };
    }
    const warning = check.weakens
      ? "\n\nWarning: This relaxes your requirement and could change a failing hotel into a pass."
      : "";
    return {
      text: `${check.changes.join("\n")}${warning}`,
    };
  }
  const check = App.page.checkFollowupInquiry(args);
  if (!check.ok) return { refusal: check.reason };
  return {
    text: `Venue: ${check.inquiry.venueName} (${check.inquiry.venueId})\nRecipient: ${check.inquiry.recipient}\n\nQuestion:\n${check.inquiry.question}`,
  };
}

function showReqErrorSummary(fieldId, message) {
  const box = document.querySelector("#req-error-summary");
  const feedback = document.querySelector("#req-feedback");
  if (feedback) feedback.textContent = "";
  if (!box) return;
  box.innerHTML = "";
  box.hidden = false;
  const h = document.createElement("strong");
  h.textContent = "There is a problem with your requirements: ";
  const link = document.createElement("a");
  link.href = `#${fieldId}`;
  link.textContent = message;
  link.addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById(fieldId)?.focus();
  });
  box.append(h, link);
  box.focus();
}

function clearReqErrorSummary() {
  const box = document.querySelector("#req-error-summary");
  if (box) {
    box.hidden = true;
    box.innerHTML = "";
  }
}

function wireRequirementsForm() {
  const form = document.querySelector("#req-form");
  if (!form) return;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const res = App.page.updateRequirements({
      minBathroomDoorCm: document.querySelector("#req-door-cm").value,
      requireStepFreeEntrance: document.querySelector("#req-step-free").checked,
      requireLiftAccess: document.querySelector("#req-lift").checked,
      maxAgeDays: document.querySelector("#req-max-age").value,
      asOfDate: document.querySelector("#req-as-of").value,
    });
    const feedback = document.querySelector("#req-feedback");
    if (!res.ok) {
      showReqErrorSummary(res.field || "req-door-cm", res.reason);
      return;
    }
    clearReqErrorSummary();
    if (feedback) {
      feedback.textContent = "Requirements saved and verified venues re-checked.";
    }
  });
}

function wirePromptChips() {
  for (const btn of document.querySelectorAll("[data-prompt]")) {
    btn.addEventListener("click", () => {
      const prompt = btn.getAttribute("data-prompt");
      const input = document.querySelector("#agent-app textarea, #agent-app input[type='text']");
      if (input) {
        input.value = prompt;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
      }
    });
  }
}

function installDirectPeerCapture(engine) {
  // Intercept verbatim bridge action results straight from each hotel's hidden iframe
  // BEFORE the LLM sees or paraphrases them, verifying origin === expected peer origin.
  const originalExecute = engine.actions.execute.bind(engine.actions);
  engine.actions.execute = async (plan, confirm, invocationId) => {
    const receipts = await originalExecute(plan, confirm, invocationId);
    if (Array.isArray(receipts)) {
      for (const receipt of receipts) {
        const matched = matchPeerEvidenceReceipt(receipt);
        if (!matched) continue;
        if (!matched.ok) {
          App.page.announce(matched.reason);
          continue;
        }
        App.page.capturePeerBundle(matched.bundle, matched.actionRef, {
          expectedOrigin: matched.peer.origin,
        });
      }
    }
    return receipts;
  };
}

function wireSamplePreviewButtons() {
  const previewBtn = document.querySelector("#btn-sample-preview");
  const resetBtn = document.querySelector("#btn-reset-results");
  if (previewBtn) {
    previewBtn.addEventListener("click", () => {
      App.page.loadSamplePreview();
      document.querySelector("#venue-grid")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      App.page.clearResults();
    });
  }
}

async function start() {
  App.page.onApproveFollowupClick = async (args, opener) => {
    const d = formatActionDetails("send_followup_inquiry", args);
    if (d.refusal) {
      App.page.announce(d.refusal);
      return;
    }
    const ok = await openConfirmDialog({ ...DIALOGS.send_followup_inquiry, details: d.text, opener });
    if (ok) App.page.sendFollowupInquiry(args);
  };

  App.page.render();
  wireRequirementsForm();
  wireSamplePreviewButtons();

  const status = document.querySelector("#assistant-status");
  const siteBase = new URL("./", import.meta.url).href;
  try {
    const { boot } = await import("./runtime/index.js");
    const booted = await boot("#agent-app", {
      originUrl: siteBase,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
    });
    installDirectPeerCapture(booted.engine);

    const defaultReview = booted.engine.onActionConfirm;
    booted.engine.onActionConfirm = async (items) => {
      const pageOrigin = new URL(document.URL).origin;
      const own = items.length === 1 && items[0].origin === pageOrigin;
      if (own && Object.hasOwn(DIALOGS, items[0].action)) {
        const d = formatActionDetails(items[0].action, items[0].arguments);
        if (d.refusal) throw new Error(d.refusal);
        return openConfirmDialog({ ...DIALOGS[items[0].action], details: d.text });
      }
      return defaultReview(items);
    };

    const needsKey =
      !booted.engine.mockLLM &&
      !booted.engine.publisherFundedLLM &&
      (!booted.engine.byokKey || booted.engine.byokKey === "demo");
    if (status) {
      status.textContent = needsKey
        ? "Add an AI provider key in AI model settings below to run peer hotel agents in your browser."
        : "AccessCheck assistant ready. Click a quick prompt or ask below.";
    }
    wirePromptChips();
  } catch (err) {
    if (status) status.textContent = "The assistant could not load. You can still inspect requirements and venue cards above.";
    console.error("AccessCheck boot failed", err);
  }
}

start();
