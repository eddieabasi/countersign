"use strict";
(() => {
  // ../shared/src/reason-copy.ts
  var VERDICT_REASON_COPY = {
    invalid_badge: "This does not look like a Concordium badge.",
    not_found: "No agent is registered for this badge.",
    untrusted_registry: "This badge is not from the Concordium registry Countersign trusts.",
    revoked: "The badge was revoked on Concordium.",
    card_unavailable: "The agent card could not be read, so its fingerprint was not checked.",
    card_hash_mismatch: "The agent card does not match the fingerprint on Concordium.",
    suspended: "Countersign has suspended this agent.",
    not_linked: "This badge is not linked to a verified Countersign business.",
    channel_mismatch: "This badge is being presented on a channel the business did not register.",
    registry_unavailable: "The check could not be completed. Treat this agent as not verified."
  };

  // ../shared/src/scope.ts
  var VERDICT_SCOPE = "Confirms an accountable verified entity stands behind this agent. Does not vouch for goods, prices or agent code.";

  // src/render.ts
  function escapeHtml(value) {
    return value.replace(/[&<>"']/g, (char) => {
      switch (char) {
        case "&":
          return "&amp;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        case '"':
          return "&quot;";
        default:
          return "&#39;";
      }
    });
  }
  var STYLES = `
:host { display: block; }
.cs {
  font: 14px/1.45 system-ui, sans-serif;
  color: #1c1915;
  background: #fffdf8;
  border: 1px solid #e3d9c8;
  border-radius: 12px;
  padding: 12px 14px;
  max-width: 28rem;
  display: block;
}
.cs strong { font-weight: 650; }
.cs .ok { color: #0c6b4d; }
.cs .bad { color: #8d2b2b; }
.cs p { margin: 0.35rem 0 0; }
.cs .scope { color: #6d655c; font-size: 12px; }
.cs a { color: #0c6b4d; }
`;
  function renderWidget(view) {
    const body = view.status === "loading" ? "<p>Checking this agent\u2026</p>" : view.status === "error" ? `<p class="bad">${escapeHtml(view.message)}</p><p class="scope">${escapeHtml(VERDICT_SCOPE)}</p>` : readyBody(view.verdict, view.verifyUrl);
    return `<style>${STYLES}</style><div class="cs">${body}</div>`;
  }
  function readyBody(verdict, verifyUrl) {
    const verified = verdict.status === "VERIFIED";
    const title = verified ? "Verified business" : "Not verified";
    const klass = verified ? "ok" : "bad";
    const name = verdict.merchant?.displayName;
    const reasons = verdict.reasons.map((reason) => `<p>${escapeHtml(VERDICT_REASON_COPY[reason] ?? reason)}</p>`).join("");
    const channels = verdict.agent?.channels?.length ? `<p>Registered channels: ${escapeHtml(verdict.agent.channels.join(", "))}</p>` : "";
    const link = verifyUrl ? `<p><a href="${escapeHtml(verifyUrl)}">Open the full check</a></p>` : "";
    return `<strong class="${klass}">${title}</strong>` + (name ? `<p>${escapeHtml(name)}</p>` : "") + reasons + channels + `<p class="scope">${escapeHtml(VERDICT_SCOPE)}</p>` + link;
  }
  function verifyEndpoint(trustServiceUrl, badge, channel) {
    const base = trustServiceUrl.replace(/\/$/, "");
    const url = new URL(`${base}/verify/${encodeURIComponent(badge)}`);
    if (channel.trim()) url.searchParams.set("channel", channel.trim());
    return url.toString();
  }

  // src/embed.ts
  function mount() {
    const script = document.currentScript;
    if (!(script instanceof HTMLScriptElement)) return;
    const badge = script.dataset["badge"] ?? "";
    const channel = script.dataset["channel"] ?? "";
    const trust = script.dataset["trust"] ?? "";
    const verifyUrl = script.dataset["verify"] ?? "";
    const host = document.createElement("div");
    host.setAttribute("data-countersign", "");
    script.insertAdjacentElement("afterend", host);
    const root = host.attachShadow({ mode: "open" });
    if (!badge.trim() || !trust.trim()) {
      root.innerHTML = renderWidget({
        status: "error",
        message: "This widget is missing its badge or trust service."
      });
      return;
    }
    root.innerHTML = renderWidget({ status: "loading" });
    const url = verifyEndpoint(trust, badge, channel);
    fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    }).then((verdict) => {
      root.innerHTML = renderWidget({
        status: "ready",
        verdict,
        ...verifyUrl ? { verifyUrl } : {}
      });
    }).catch(() => {
      root.innerHTML = renderWidget({
        status: "error",
        message: "The check could not be completed. Treat this agent as not verified."
      });
    });
  }
  mount();
})();
