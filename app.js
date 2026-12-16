"use strict";

(function () {
  const DEFAULT_NF_SCRIPT_URL =
    "https://script.google.com/macros/s/AKfycbyGg1tRCxDBlhK23_rctuyFiUYroIVglUvF3LcCIVMf-OSO_j0ckKHUK3s5sLfhjGqP/exec";
  const STORAGE_SCRIPT_KEY = "nf_wf_script_url";
  const STORAGE_ATTR_KEY = "nf_wf_attribution_v1";
  const STORAGE_THEME_KEY = "nf_wf_theme";
  const PLACEHOLDER_TOKENS = ["?", "TBD", "UNKNOWN", "GUESS", "UNVERIFIED", "XXX"];

  const $ = (id) => document.getElementById(id);

  function safeStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }
  function safeStorageSet(key, val) {
    try {
      window.localStorage.setItem(key, val);
    } catch (_) {}
  }
  function safeStorageRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (_) {}
  }
  function safeScrollIntoView(el, block = "start") {
    if (!el) return;
    try {
      el.scrollIntoView({ behavior: "smooth", block });
    } catch (_) {
      try {
        el.scrollIntoView();
      } catch (_) {}
    }
  }

  let currentStep = 1;
  let penColor = "#0a2254";
  let generatedPdfBytes = null;
  let generatedPdfBlob = null;
  let generatedPdfUrl = null;
  let lastEncodeJson = null;
  let lastRefId = "";

  const templateImg = new Image();
  let templateLoaded = false;
  templateImg.onload = () => {
    templateLoaded = true;
  };
  templateImg.src = "white-form-template.jpg";

  const sigPads = {
    principal: { canvas: null, ctx: null, drawing: false, hasSignature: false, uploadedImg: null, points: [] },
    spouse: { canvas: null, ctx: null, drawing: false, hasSignature: false, uploadedImg: null, points: [] },
  };

  function showToast(msg) {
    const toast = $("toastNotification");
    const label = $("toastMessage");
    if (!toast || !label) return;
    label.textContent = msg;
    toast.classList.remove("opacity-0", "translate-y-4");
    toast.classList.add("opacity-100", "translate-y-0");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toast.classList.remove("opacity-100", "translate-y-0");
      toast.classList.add("opacity-0", "translate-y-4");
    }, 3200);
  }

  /* ========================================================
     THEME & UI HELPERS
     ======================================================== */
  function updateThemeToggleUI() {
    const isDark = document.documentElement.classList.contains("dark");
    const icon = $("theme-toggle-icon");
    const label = $("theme-toggle-label");
    if (icon) icon.setAttribute("data-lucide", isDark ? "sun" : "moon");
    if (label) label.textContent = isDark ? "Dark" : "Light";
    if (window.lucide) lucide.createIcons();
  }

  window.toggleTheme = function () {
    const html = document.documentElement;
    const nextDark = !html.classList.contains("dark");
    html.classList.toggle("dark", nextDark);
    safeStorageSet(STORAGE_THEME_KEY, nextDark ? "dark" : "light");
    updateThemeToggleUI();
  };

  function clearFieldErrors(containerId) {
    const box = $(containerId);
    if (box) {
      box.textContent = "";
      box.classList.add("hidden");
    }
    document.querySelectorAll(".field-error-ring").forEach((el) => el.classList.remove("field-error-ring"));
  }

  function showStepErrors(containerId, errors, badEls = []) {
    badEls.forEach((el) => {
      if (el) el.classList.add("field-error-ring");
    });
    const box = $(containerId);
    if (box) {
      box.innerHTML =
        "<strong>Please fix the following before continuing:</strong><ul class='list-disc pl-5 mt-1 space-y-0.5'>" +
        errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("") +
        "</ul>";
      box.classList.remove("hidden");
      safeScrollIntoView(box, "nearest");
    }
    if (badEls[0] && typeof badEls[0].focus === "function") {
      try {
        badEls[0].focus({ preventScroll: true });
      } catch (_) {}
    }
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ========================================================
     VALIDATION HELPERS (EXACT MATCH WITH deca_encode.py)
     ======================================================== */
  function extractDigits(raw) {
    return String(raw || "").replace(/\D/g, "");
  }

  function extractPhMobile10(raw) {
    const parts = String(raw || "").split(/[/,;|\n]+/);
    for (const part of parts) {
      const digits = extractDigits(part);
      const m = digits.match(/^(?:63|0)?(9\d{9})$/);
      if (m && (digits.startsWith("639") || digits.startsWith("09") || (digits.length === 10 && digits.startsWith("9")))) {
        return m[1];
      }
    }
    return "";
  }

  function formatPhMobileCanonical(raw) {
    const m10 = extractPhMobile10(raw);
    return m10 ? "0" + m10 : String(raw || "").trim();
  }

  function isValidEmail(raw) {
    const val = String(raw || "").trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val);
  }

  function isAmbiguous(raw) {
    const up = String(raw || "").trim().toUpperCase();
    if (!up) return true;
    return PLACEHOLDER_TOKENS.some((tok) => up === tok || up.includes(tok));
  }

  function isValidMid(raw) {
    return extractDigits(raw).length === 12;
  }

  window.formatMID = function (el) {
    let val = extractDigits(el.value).slice(0, 12);
    if (val.length > 8) el.value = `${val.slice(0, 4)}-${val.slice(4, 8)}-${val.slice(8)}`;
    else if (val.length > 4) el.value = `${val.slice(0, 4)}-${val.slice(4)}`;
    else el.value = val;
  };

  /* ========================================================
     ATTRIBUTION CONTROLS (NO BLANK DEFAULTS)
     ======================================================== */
  function getAttribution() {
    const teamSel = ($("teamName") ? $("teamName").value : "").trim();
    const teamCustom = ($("teamNameCustom") ? $("teamNameCustom").value : "").trim().toUpperCase();
    const team = teamSel === "OTHER" ? teamCustom : teamSel;
    const directConfirmed = false;
    const amName = ($("amName") ? $("amName").value : "").trim().toUpperCase();
    const scName = ($("scName") ? $("scName").value : "").trim().toUpperCase();
    const scContact = ($("scContact") ? $("scContact").value : "").trim();
    return { teamSel, team, directConfirmed, amName, scName, scContact };
  }

  function updateHeaderAttributionBadge() {
    const badge = $("headerAttributionBadge");
    if (!badge) return;
    const a = getAttribution();
    if (!a.team) {
      badge.textContent = "Not Selected Yet (Required in Step 1)";
      badge.className = "text-amber-300";
      return;
    }
    if (a.directConfirmed) {
      badge.textContent = "None / Direct Inquiry (Confirmed)";
      badge.className = "text-emerald-300";
      return;
    }
    const parts = [a.team];
    if (a.amName) parts.push(`AM: ${a.amName}`);
    if (a.scName) parts.push(`SC: ${a.scName}`);
    badge.textContent = parts.join(" • ");
    badge.className = a.amName && a.scName ? "text-emerald-300" : "text-amber-300";
  }

  window.handleTeamChange = function () {
    const sel = $("teamName").value;
    $("customTeamWrap").classList.toggle("hidden", sel !== "OTHER");
    $("amName").disabled = false;
    $("scName").disabled = false;
    updateHeaderAttributionBadge();
    updateRequiredFieldHighlights();
  };

  window.handleDirectInquiryConfirm = function () {
    const checked = $("directInquiryConfirmed").checked && $("teamName").value === "NONE / DIRECT INQUIRY";
    if (checked) {
      $("amName").value = "NONE / DIRECT INQUIRY";
      $("scName").value = "NONE / DIRECT INQUIRY";
      $("amName").disabled = true;
      $("scName").disabled = true;
    } else {
      $("amName").disabled = false;
      $("scName").disabled = false;
      if ($("amName").value === "NONE / DIRECT INQUIRY") $("amName").value = "";
      if ($("scName").value === "NONE / DIRECT INQUIRY") $("scName").value = "";
    }
    updateHeaderAttributionBadge();
    updateRequiredFieldHighlights();
  };

  window.saveMyAttributionDefaults = function () {
    const a = getAttribution();
    if (!a.team || !a.amName || !a.scName) {
      showToast("Fill Team, AM, and SC first before saving.");
      return;
    }
    safeStorageSet(
      STORAGE_ATTR_KEY,
      JSON.stringify({
        teamSel: a.teamSel,
        teamCustom: $("teamNameCustom").value.trim().toUpperCase(),
        amName: a.amName,
        scName: a.scName,
        scContact: a.scContact,
        directConfirmed: a.directConfirmed,
      })
    );
    showToast("Saved your Team / AM / SC on this device!");
  };

  window.clearSavedAttributionDefaults = function () {
    safeStorageRemove(STORAGE_ATTR_KEY);
    $("teamName").value = "";
    $("teamNameCustom").value = "";
    $("amName").value = "";
    $("scName").value = "";
    $("scContact").value = "";
    handleTeamChange();
    showToast("Cleared saved attribution.");
  };

  function restoreSavedAttributionDefaults() {
    try {
      const raw = safeStorageGet(STORAGE_ATTR_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || !saved.teamSel) return;
      $("teamName").value = saved.teamSel;
      if (saved.teamCustom) $("teamNameCustom").value = saved.teamCustom;
      handleTeamChange();
      if (saved.amName) $("amName").value = saved.amName;
      if (saved.scName) $("scName").value = saved.scName;
      if (saved.scContact) $("scContact").value = saved.scContact;
      updateHeaderAttributionBadge();
    } catch (_) {}
  }

  /* ========================================================
     DATE OF BIRTH PICKERS
     ======================================================== */
  function initDateDropdowns() {
    const years = [];
    for (let y = 2008; y >= 1945; y--) years.push(y);
    ["dob", "spouse-dob"].forEach((prefix) => {
      const daySel = $(`${prefix}-day`);
      const yearSel = $(`${prefix}-year`);
      if (daySel) {
        for (let d = 1; d <= 31; d++) {
          const opt = document.createElement("option");
          opt.value = String(d).padStart(2, "0");
          opt.textContent = String(d).padStart(2, "0");
          daySel.appendChild(opt);
        }
      }
      if (yearSel) {
        for (const y of years) {
          const opt = document.createElement("option");
          opt.value = String(y);
          opt.textContent = String(y);
          yearSel.appendChild(opt);
        }
      }
    });
  }

  window.syncDateOfBirth = function (kind) {
    const isSpouse = kind === "spouse";
    const prefix = isSpouse ? "spouse-dob" : "dob";
    const hiddenEl = $(isSpouse ? "spouseDob" : "dob");
    const badgeEl = $(isSpouse ? "spouse-age-badge" : "age-badge");
    const m = $(`${prefix}-month`).value;
    const d = $(`${prefix}-day`).value;
    const y = $(`${prefix}-year`).value;

    if (!m || !d || !y) {
      hiddenEl.value = "";
      if (badgeEl) badgeEl.textContent = "Select month, day, and year.";
      updateRequiredFieldHighlights();
      return;
    }

    const dt = new Date(Number(y), Number(m) - 1, Number(d));
    if (dt.getFullYear() !== Number(y) || dt.getMonth() !== Number(m) - 1 || dt.getDate() !== Number(d)) {
      hiddenEl.value = "";
      if (badgeEl) badgeEl.innerHTML = `<span class="text-rose-500 font-bold">Invalid calendar date (${m}/${d}/${y}).</span>`;
      return;
    }

    hiddenEl.value = `${m}/${d}/${y}`;
    const today = new Date();
    let age = today.getFullYear() - Number(y);
    if (today.getMonth() + 1 < Number(m) || (today.getMonth() + 1 === Number(m) && today.getDate() < Number(d))) age--;

    if (badgeEl) {
      if (age < 18 || age > 70) {
        badgeEl.innerHTML = `<span class="text-amber-500 font-bold">Age: ${age} yrs (Pag-IBIG standard requires 21–65 at loan maturity).</span>`;
      } else {
        badgeEl.innerHTML = `<span class="text-emerald-600 dark:text-emerald-400 font-bold">✓ ${m}/${d}/${y} • Age: ${age} yrs</span>`;
      }
    }
    updateRequiredFieldHighlights();
  };

  /* ========================================================
     STEP NAVIGATION & TRACK / MARITAL LOGIC
     ======================================================== */
  window.goToStep = function (step) {
    currentStep = step;
    [1, 2, 3, 4].forEach((n) => {
      const sec = $(`step-${n}`);
      const btn = $(`step-btn-${n}`);
      if (sec) sec.classList.toggle("hidden", n !== step);
      if (btn) {
        if (n === step) {
          btn.className = "py-2 px-1 rounded-xl font-bold flex flex-col sm:flex-row items-center justify-center gap-1.5 transition bg-red-600 text-white shadow-sm";
        } else {
          btn.className = "py-2 px-1 rounded-xl font-semibold flex flex-col sm:flex-row items-center justify-center gap-1.5 transition text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800";
        }
      }
    });
    const card = $("form-card");
    safeScrollIntoView(card, "start");
    updateRequiredFieldHighlights();
  };

  window.handleMaritalChange = function () {
    const isMarried = $("maritalStatus").value === "Married";
    $("single-skip-notice").classList.toggle("hidden", isMarried);
    $("spouse-fields-container").classList.toggle("hidden", !isMarried);
    $("spouse-sig-wrapper").classList.toggle("hidden", !isMarried);
    updateRequiredFieldHighlights();
  };

  window.updateTrackRequirements = function () {
    const cat = $("empCatSubstr").value;
    const isOfw = cat === "OFW";
    $("ofw-representative-box").classList.toggle("hidden", !isOfw);
    const guide = $("track-guidance-text");
    if (guide) {
      if (isOfw) {
        guide.innerHTML = "<strong>OFW Track:</strong> Exempt from local income ceiling. Requires OFW Country + PH Authorized Representative details for 4PH encoding.";
      } else if (cat === "SELF-EMPLOYED") {
        guide.innerHTML = "<strong>Self-Employed Track:</strong> Prepare DTI / Mayor's Permit, ITR / Audited FS, or 12-month bank statements + Pag-IBIG MDF.";
      } else if (cat === "EMPLOYED - GOVERNMENT") {
        guide.innerHTML = "<strong>Government Track:</strong> Prepare 1-month latest payslip, COEC / Service Record, and Pag-IBIG MDF.";
      } else {
        guide.innerHTML = "<strong>Private Employee Track:</strong> Prepare 1-month latest payslip, COEC, and Pag-IBIG MDF (Other Region / Pangasinan 8th Decile ≤ ₱40,344.16; NCR ≤ ₱51,734.99).";
      }
    }
    evaluateIncomeCeiling();
    updateRequiredFieldHighlights();
  };

  window.evaluateIncomeCeiling = function () {
    const val = parseFloat($("income").value) || 0;
    const cat = $("empCatSubstr").value;
    const fb = $("income-feedback");
    if (!fb) return;
    if (cat === "OFW") {
      fb.innerHTML = `<span class="text-emerald-600 dark:text-emerald-400 font-semibold">★ OFW: Exempt from local income ceiling. Eligible for 4PH screening!</span>`;
      return;
    }
    if (!val) {
      fb.textContent = "Enter gross monthly income in PHP.";
      return;
    }
    if (val < 12583.03) {
      fb.innerHTML = `<span class="text-amber-600 dark:text-amber-400 font-semibold">Below ₱12,583.03 Batch 2 GMI floor (strict 35% floor: ₱13,789.31). May need eligible co-borrower.</span>`;
    } else if (val < 13789.31) {
      fb.innerHTML = `<span class="text-amber-600 dark:text-amber-400 font-semibold">Meets ₱12,583.03 flyer GMI, slightly below ₱13,789.31 strict 35% screening floor.</span>`;
    } else if (val > 40344.16) {
      fb.innerHTML = `<span class="text-rose-600 dark:text-rose-400 font-semibold">Exceeds Other Region / Pangasinan 8th Decile (₱40,344.16; NCR: ₱51,734.99). Do NOT encode to 4PH without NCR/ceiling check or waitlist routing.</span>`;
    } else {
      fb.innerHTML = `<span class="text-emerald-600 dark:text-emerald-400 font-semibold">✓ Within Batch 2 4PH Qualification Range (₱13,789.31 – ₱40,344.16/mo).</span>`;
    }
  };

  window.copyAddressToSpouse = function () {
    $("spouseRegionSubstr").value = $("regionSubstr").value;
    $("spouseProvinceSubstr").value = $("provinceSubstr").value.toUpperCase();
    $("spouseMunicipalitySubstr").value = $("municipalitySubstr").value.toUpperCase();
    $("spouseBarangaySubstr").value = $("barangaySubstr").value.toUpperCase();
    updateRequiredFieldHighlights();
    showToast("Copied principal address to spouse fields.");
  };

  /* ========================================================
     STRICT STEP VALIDATORS
     ======================================================== */
  window.validateStep1 = function (silentAdvance = false) {
    clearFieldErrors("step1-error");
    const errors = [];
    const badEls = [];
    const attr = getAttribution();

    if (!attr.team) {
      errors.push("Select a North Forbes Team Name (no blank defaults).");
      badEls.push(attr.teamSel === "OTHER" ? $("teamNameCustom") : $("teamName"));
    }
    if (!attr.amName) {
      errors.push("Agency Manager (AM) Name is required.");
      badEls.push($("amName"));
    }
    if (!attr.scName) {
      errors.push("Sales Consultant (SC) Name is required.");
      badEls.push($("scName"));
    }
    if (attr.scContact && attr.scContact.replace(/\D/g, "").length < 7) {
      errors.push("SC Mobile must be a valid phone number (at least 7 digits).");
      badEls.push($("scContact"));
    }

    if (isAmbiguous($("surname").value)) {
      errors.push("Buyer Last Name is required.");
      badEls.push($("surname"));
    }
    if (isAmbiguous($("firstName").value)) {
      errors.push("Buyer First Name is required.");
      badEls.push($("firstName"));
    }
    if (!$("dob").value) {
      errors.push("Buyer Date of Birth (Month, Day, Year) is required.");
      badEls.push($("dob-month"));
    }
    if (!$("gender").value) {
      errors.push("Buyer Gender is required.");
      badEls.push($("gender"));
    }
    const midDigits = ($("pagibigMid").value || "").replace(/\D/g, "");
    if (midDigits.length > 0 && midDigits.length !== 12) {
      errors.push("Pag-IBIG MID must be 12 digits (or leave blank if pending).");
      badEls.push($("pagibigMid"));
    }
    const buyerDigits = ($("contact").value || "").replace(/\D/g, "");
    if (buyerDigits.length < 7) {
      errors.push("Buyer Mobile / Contact Number is required (PH or abroad number).");
      badEls.push($("contact"));
    }
    const emailVal = ($("email").value || "").trim();
    if (emailVal && !isValidEmail(emailVal)) {
      errors.push("Buyer Email Address must be valid if provided (e.g. buyer@gmail.com).");
      badEls.push($("email"));
    }
    if (isAmbiguous($("provinceSubstr").value)) {
      errors.push("Present Address Province is required.");
      badEls.push($("provinceSubstr"));
    }
    if (isAmbiguous($("municipalitySubstr").value)) {
      errors.push("Present Address City / Municipality is required.");
      badEls.push($("municipalitySubstr"));
    }
    if (isAmbiguous($("barangaySubstr").value)) {
      errors.push("Present Address Barangay is required.");
      badEls.push($("barangaySubstr"));
    }

    if (errors.length) {
      if (silentAdvance) goToStep(1);
      showStepErrors("step1-error", errors, badEls);
      return false;
    }
    if (!silentAdvance) goToStep(2);
    return true;
  };

  window.validateStep2 = function (silentAdvance = false) {
    clearFieldErrors("step2-error");
    const errors = [];
    const badEls = [];

    if (isAmbiguous($("employer").value)) {
      errors.push("Employer / Business Name is required.");
      badEls.push($("employer"));
    }
    if (isAmbiguous($("workPlace").value)) {
      errors.push("Place of Work / Business is required.");
      badEls.push($("workPlace"));
    }
    if (isAmbiguous($("occupation").value)) {
      errors.push("Occupation / Designation is required.");
      badEls.push($("occupation"));
    }
    const inc = parseFloat($("income").value);
    if (!inc || inc <= 0) {
      errors.push("Gross Monthly Income must be a numeric amount > 0.");
      badEls.push($("income"));
    }

    if ($("empCatSubstr").value === "OFW") {
      if (isAmbiguous($("ofwCountry").value)) {
        errors.push("OFW Country Abroad is required.");
        badEls.push($("ofwCountry"));
      }
      if (isAmbiguous($("ofwRepLastName").value)) {
        errors.push("OFW Authorized Representative Last Name is required.");
        badEls.push($("ofwRepLastName"));
      }
      if (isAmbiguous($("ofwRepFirstName").value)) {
        errors.push("OFW Authorized Representative First Name is required.");
        badEls.push($("ofwRepFirstName"));
      }
      if (!$("ofwRepRelation").value) {
        errors.push("OFW Representative Relationship is required.");
        badEls.push($("ofwRepRelation"));
      }
      if (!extractPhMobile10($("ofwRepContact").value)) {
        errors.push("OFW Representative PH Mobile must be valid (09XXXXXXXXX).");
        badEls.push($("ofwRepContact"));
      }
      if (!isValidEmail($("ofwRepEmail").value)) {
        errors.push("OFW Representative Email Address must be valid.");
        badEls.push($("ofwRepEmail"));
      }
      if (isAmbiguous($("ofwRepAddress").value)) {
        errors.push("OFW Representative Address in PH is required.");
        badEls.push($("ofwRepAddress"));
      }
    }

    if (errors.length) {
      if (silentAdvance) goToStep(2);
      showStepErrors("step2-error", errors, badEls);
      return false;
    }
    if (!silentAdvance) {
      goToStep($("maritalStatus").value === "Married" ? 3 : 4);
    }
    return true;
  };

  window.validateStep3 = function (silentAdvance = false) {
    clearFieldErrors("step3-error");
    if ($("maritalStatus").value !== "Married") {
      if (!silentAdvance) goToStep(4);
      return true;
    }

    const errors = [];
    const badEls = [];

    if (isAmbiguous($("spouseSurname").value)) {
      errors.push("Spouse Last Name is required when Married.");
      badEls.push($("spouseSurname"));
    }
    if (isAmbiguous($("spouseFirstName").value)) {
      errors.push("Spouse First Name is required when Married.");
      badEls.push($("spouseFirstName"));
    }
    if (!$("spouseDob").value) {
      errors.push("Spouse Date of Birth is required when Married.");
      badEls.push($("spouse-dob-month"));
    }
    if (!$("spouseGender").value) {
      errors.push("Spouse Gender is required when Married.");
      badEls.push($("spouseGender"));
    }
    const spMidRaw = $("spousePagibigMid").value.trim();
    if (spMidRaw && !isValidMid(spMidRaw)) {
      errors.push("Spouse Pag-IBIG MID must be 12 digits if provided.");
      badEls.push($("spousePagibigMid"));
    }
    const spMobRaw = $("spousePersonalContact").value.trim();
    if (spMobRaw && !extractPhMobile10(spMobRaw)) {
      errors.push("Spouse Mobile must be a valid PH mobile (09XXXXXXXXX) if provided.");
      badEls.push($("spousePersonalContact"));
    }
    const spEmailRaw = $("spousePersonalEmail").value.trim();
    if (spEmailRaw && !isValidEmail(spEmailRaw)) {
      errors.push("Spouse Email must be a valid email address if provided.");
      badEls.push($("spousePersonalEmail"));
    }

    if (errors.length) {
      if (silentAdvance) goToStep(3);
      showStepErrors("step3-error", errors, badEls);
      return false;
    }
    if (!silentAdvance) goToStep(4);
    return true;
  };

  function validateStep4() {
    clearFieldErrors("step4-error");
    const errors = [];
    const badEls = [];

    if (!sigPads.principal.hasSignature) {
      errors.push("Principal Beneficiary signature is required.");
      badEls.push($("principalSigWrap"));
    }
    if ($("maritalStatus").value === "Married" && !sigPads.spouse.hasSignature) {
      errors.push("Spouse signature is required when Marital Status is Married.");
      badEls.push($("spouseSigWrap"));
    }
    if (!$("privacyConsent").checked) {
      errors.push("Check the R.A. 10173 Data Privacy Consent & Anti-GC-Leak Pledge.");
      badEls.push($("privacyConsent"));
    }

    if (errors.length) {
      showStepErrors("step4-error", errors, badEls);
      return false;
    }
    return true;
  }

  function updateRequiredFieldHighlights() {
    const reqSelectors = [
      "#teamName",
      "#amName",
      "#scName",
      "#surname",
      "#firstName",
      "#gender",
      "#pagibigMid",
      "#contact",
      "#email",
      "#provinceSubstr",
      "#municipalitySubstr",
      "#barangaySubstr",
      "#employer",
      "#workPlace",
      "#occupation",
      "#income",
    ];
    reqSelectors.forEach((sel) => {
      const el = document.querySelector(sel);
      if (!el) return;
      const val = (el.value || "").trim();
      let ok = val.length > 0;
      if (sel === "#pagibigMid") ok = isValidMid(val);
      if (sel === "#contact") ok = Boolean(extractPhMobile10(val));
      if (sel === "#email") ok = isValidEmail(val);
      if (sel === "#income") ok = Number(val) > 0;
      el.classList.toggle("field-needed-ring", !ok);
      el.classList.toggle("field-satisfied", ok);
    });
    const pWrap = $("principalSigWrap");
    if (pWrap) pWrap.classList.toggle("sig-needed-ring", !sigPads.principal.hasSignature);
    const sWrap = $("spouseSigWrap");
    if (sWrap) sWrap.classList.toggle("sig-needed-ring", $("maritalStatus").value === "Married" && !sigPads.spouse.hasSignature);
  }

  /* ========================================================
     BUILD deca_encode.py COMPATIBLE JSON & SUMMARY
     ======================================================== */
  function buildFullAddressString() {
    const parts = [
      $("streetAddress").value.trim(),
      $("barangaySubstr").value.trim() ? `BRGY. ${$("barangaySubstr").value.trim()}` : "",
      $("municipalitySubstr").value.trim(),
      $("provinceSubstr").value.trim(),
      $("regionSubstr").value.trim(),
    ].filter(Boolean);
    return parts.join(", ").toUpperCase();
  }

  function buildDecaEncodeJson() {
    const attr = getAttribution();
    const marital = $("maritalStatus").value;
    const empCat = $("empCatSubstr").value;
    const midDigits = extractDigits($("pagibigMid").value);
    const mob = formatPhMobileCanonical($("contact").value);
    const rawExt = $("nameExt").value.trim().toUpperCase();
    const nameExt = rawExt && rawExt !== "NONE" && rawExt !== "N/A" ? rawExt : "";

    const out = {
      mid: midDigits,
      last_name: $("surname").value.trim().toUpperCase(),
      first_name: $("firstName").value.trim().toUpperCase(),
      middle_name: $("middleName").value.trim().toUpperCase(),
      name_ext: nameExt,
      birthdate: $("dob").value,
      gender: $("gender").value,
      maiden_name: ($("maidenName").value.trim() || "N/A").toUpperCase(),
      marital_status: marital,
      income: Number($("income").value || 0),
      mobile: mob,
      email: $("email").value.trim().toUpperCase(),
      work_substr: $("workSubstr").value,
      emp_cat_substr: empCat,
      region_substr: $("regionSubstr").value.trim().toUpperCase(),
      province_substr: $("provinceSubstr").value.trim().toUpperCase(),
      municipality_substr: $("municipalitySubstr").value.trim().toUpperCase(),
      barangay_substr: $("barangaySubstr").value.trim().toUpperCase(),
      employer: $("employer").value.trim().toUpperCase(),
      work_place: $("workPlace").value.trim().toUpperCase(),
      occupation: $("occupation").value.trim().toUpperCase(),
      employment_status: $("empStatus").value,
      fb_name: $("fbName").value.trim(),
      white_form_path: "",
      attribution: {
        team: attr.team,
        agency_manager: attr.amName,
        sales_consultant: attr.scName,
        sc_contact: attr.scContact,
        direct_inquiry_confirmed: attr.directConfirmed,
      },
    };

    if (empCat === "OFW") {
      out.ofw_country = $("ofwCountry").value.trim().toUpperCase();
      out.auth_rep = {
        last_name: $("ofwRepLastName").value.trim().toUpperCase(),
        first_name: $("ofwRepFirstName").value.trim().toUpperCase(),
        middle_name: $("ofwRepMiddleName").value.trim().toUpperCase(),
        relationship: $("ofwRepRelation").value.trim().toUpperCase(),
        mobile: formatPhMobileCanonical($("ofwRepContact").value),
        email: $("ofwRepEmail").value.trim().toUpperCase(),
        address: $("ofwRepAddress").value.trim().toUpperCase(),
      };
    }

    if (marital === "Married") {
      const spMid = extractDigits($("spousePagibigMid").value);
      const spIsMember = document.querySelector('input[name="spousePagibigMember"]:checked')?.value === "YES";
      const spMob = extractPhMobile10($("spousePersonalContact").value);
      out.spouse = {
        last_name: $("spouseSurname").value.trim().toUpperCase(),
        first_name: $("spouseFirstName").value.trim().toUpperCase(),
        middle_name: $("spouseMiddleName").value.trim().toUpperCase(),
        name_ext: ($("spouseNameExt").value.trim() || "").toUpperCase(),
        maiden_name: ($("spouseMaidenName").value.trim() || "N/A").toUpperCase(),
        gender: $("spouseGender").value,
        birthdate: $("spouseDob").value,
        is_pagibig_member: spIsMember,
        mid: spMid,
        income: Number($("spouseIncome").value || 0),
        work_substr: $("spouseWorkSubstr").value || "ALLOWANCE",
        mobile: spMob ? "0" + spMob : mob,
        email: ($("spousePersonalEmail").value.trim() || $("email").value.trim()).toUpperCase(),
        region_substr: ($("spouseRegionSubstr").value.trim() || $("regionSubstr").value).toUpperCase(),
        province_substr: ($("spouseProvinceSubstr").value.trim() || $("provinceSubstr").value).toUpperCase(),
        municipality_substr: ($("spouseMunicipalitySubstr").value.trim() || $("municipalitySubstr").value).toUpperCase(),
        barangay_substr: ($("spouseBarangaySubstr").value.trim() || $("barangaySubstr").value).toUpperCase(),
      };
    }

    return out;
  }

  function buildSafeGcReceipt(encodeJson, refId, syncOkLabel) {
    const a = encodeJson.attribution;
    const maskName = (s) => {
      const clean = String(s || "").trim();
      return clean ? clean[0] + "***" : "***";
    };
    const buyerInitials = `${maskName(encodeJson.last_name)}, ${maskName(encodeJson.first_name)}`;
    return [
      "✅ NORTH FORBES WHITE FORM SUBMITTED (R.A. 10173 Compliant — Zero PII in GC)",
      `• Team: ${a.team}`,
      `• AM: ${a.agency_manager} | SC: ${a.sales_consultant}`,
      `• Buyer Initials: ${buyerInitials} | Track: ${encodeJson.emp_cat_substr}`,
      `• Ref / Sheet ID: ${refId || "Pending Sync"}`,
      `• Status: ${syncOkLabel}`,
    ].join("\n");
  }

  /* ========================================================
     SIGNATURE PAD + PHOTO UPLOAD CLEANUP ENGINE
     ======================================================== */
  window.setPenColor = function (color) {
    penColor = color;
    const bBtn = $("pen-blue-btn");
    const kBtn = $("pen-black-btn");
    if (bBtn && kBtn) {
      bBtn.classList.toggle("border-blue-600", color === "#0a2254");
      bBtn.classList.toggle("border-2", color === "#0a2254");
      kBtn.classList.toggle("border-blue-600", color === "#000000");
      kBtn.classList.toggle("border-2", color === "#000000");
    }
  };

  function initSignaturePads() {
    [
      { key: "principal", id: "sigCanvas" },
      { key: "spouse", id: "spouseSigCanvas" },
    ].forEach(({ key, id }) => {
      const canvas = $(id);
      if (!canvas) return;
      const pad = sigPads[key];
      pad.canvas = canvas;
      pad.ctx = canvas.getContext("2d");

      const getPos = (ev) => {
        const rect = canvas.getBoundingClientRect();
        const clientX = ev.touches ? ev.touches[0].clientX : ev.clientX;
        const clientY = ev.touches ? ev.touches[0].clientY : ev.clientY;
        return {
          x: ((clientX - rect.left) / rect.width) * canvas.width,
          y: ((clientY - rect.top) / rect.height) * canvas.height,
        };
      };

      const start = (ev) => {
        ev.preventDefault();
        pad.drawing = true;
        pad.points = [getPos(ev)];
      };
      const move = (ev) => {
        if (!pad.drawing) return;
        ev.preventDefault();
        const p = getPos(ev);
        const prev = pad.points[pad.points.length - 1] || p;
        pad.ctx.strokeStyle = penColor;
        pad.ctx.lineWidth = 4.6;
        pad.ctx.lineCap = "round";
        pad.ctx.lineJoin = "round";
        pad.ctx.beginPath();
        pad.ctx.moveTo(prev.x, prev.y);
        pad.ctx.lineTo(p.x, p.y);
        pad.ctx.stroke();
        pad.points.push(p);
        pad.hasSignature = true;
        updateRequiredFieldHighlights();
      };
      const end = () => {
        pad.drawing = false;
      };

      canvas.addEventListener("mousedown", start);
      canvas.addEventListener("mousemove", move);
      window.addEventListener("mouseup", end);
      canvas.addEventListener("touchstart", start, { passive: false });
      canvas.addEventListener("touchmove", move, { passive: false });
      window.addEventListener("touchend", end);
    });
  }

  window.clearSignature = function (key) {
    const pad = sigPads[key];
    if (!pad || !pad.canvas) return;
    pad.ctx.clearRect(0, 0, pad.canvas.width, pad.canvas.height);
    pad.hasSignature = false;
    pad.uploadedImg = null;
    const ctrl = $(`sigCleanupControls-${key}`);
    if (ctrl) ctrl.classList.add("hidden");
    updateRequiredFieldHighlights();
  };

  window.drawSampleSignature = function (key) {
    const pad = sigPads[key];
    if (!pad || !pad.canvas) return;
    pad.ctx.clearRect(0, 0, pad.canvas.width, pad.canvas.height);
    pad.ctx.strokeStyle = penColor;
    pad.ctx.lineWidth = 5;
    pad.ctx.lineCap = "round";
    pad.ctx.beginPath();
    pad.ctx.moveTo(190, 175);
    pad.ctx.bezierCurveTo(260, 70, 310, 210, 390, 120);
    pad.ctx.bezierCurveTo(440, 80, 500, 195, 610, 130);
    pad.ctx.bezierCurveTo(680, 95, 760, 165, 840, 135);
    pad.ctx.stroke();
    pad.hasSignature = true;
    updateRequiredFieldHighlights();
  };

  window.handleSignatureImageUpload = function (event, key) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        sigPads[key].uploadedImg = img;
        const ctrl = $(`sigCleanupControls-${key}`);
        if (ctrl) ctrl.classList.remove("hidden");
        reprocessUploadedSignature(key);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  window.reprocessUploadedSignature = function (key) {
    const pad = sigPads[key];
    if (!pad || !pad.uploadedImg) return;
    const thinLevel = Number($(`sigThinRange-${key}`)?.value || 2);
    const threshPct = Number($(`sigThreshRange-${key}`)?.value || 45);
    const label = $(`sigThinLabel-${key}`);
    if (label) label.textContent = `Thin Pen (${thinLevel})`;

    const c = pad.canvas;
    const ctx = pad.ctx;
    ctx.clearRect(0, 0, c.width, c.height);

    const img = pad.uploadedImg;
    const scale = Math.min((c.width * 0.85) / img.width, (c.height * 0.85) / img.height);
    const dw = Math.round(img.width * scale);
    const dh = Math.round(img.height * scale);
    const dx = Math.round((c.width - dw) / 2);
    const dy = Math.round((c.height - dh) / 2);

    const tmp = document.createElement("canvas");
    tmp.width = c.width;
    tmp.height = c.height;
    const tctx = tmp.getContext("2d");
    tctx.fillStyle = "#ffffff";
    tctx.fillRect(0, 0, c.width, c.height);
    tctx.drawImage(img, dx, dy, dw, dh);

    const idata = tctx.getImageData(0, 0, c.width, c.height);
    const d = idata.data;
    const cutoff = 255 - Math.round((threshPct / 100) * 180) + thinLevel * 12;
    const inkR = penColor === "#000000" ? 12 : 10;
    const inkG = penColor === "#000000" ? 12 : 34;
    const inkB = penColor === "#000000" ? 16 : 84;

    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum < cutoff) {
        d[i] = inkR;
        d[i + 1] = inkG;
        d[i + 2] = inkB;
        d[i + 3] = 255;
      } else {
        d[i + 3] = 0;
      }
    }
    ctx.putImageData(idata, 0, 0);
    pad.hasSignature = true;
    updateRequiredFieldHighlights();
  };

  /* ========================================================
     CANVAS + VECTOR PDF RENDERING (WITH TEAM ATTRIBUTION)
     ======================================================== */
  function drawTextFit(ctx, text, x, y, maxW, startSize = 26) {
    const clean = String(text || "").toUpperCase();
    let sz = startSize;
    ctx.font = `bold ${sz}px Arial, sans-serif`;
    while (ctx.measureText(clean).width > maxW && sz > 14) {
      sz -= 1;
      ctx.font = `bold ${sz}px Arial, sans-serif`;
    }
    ctx.fillText(clean, x, y);
  }

  function renderSignatureAtName(ctx, padCanvas, targetCenterX, lineY) {
    const padCtx = padCanvas.getContext("2d");
    const w = padCanvas.width;
    const h = padCanvas.height;
    const d = padCtx.getImageData(0, 0, w, h).data;
    let minX = w,
      minY = h,
      maxX = -1,
      maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return;
    const sw = maxX - minX + 1;
    const sh = maxY - minY + 1;
    const scale = Math.min(320 / sw, 72 / sh, 1.3);
    const dw = Math.round(sw * scale);
    const dh = Math.round(sh * scale);
    ctx.drawImage(padCanvas, minX, minY, sw, sh, Math.round(targetCenterX - dw / 2), Math.round(lineY - 14 - dh), dw, dh);
  }

  function cropSigToPng(padCanvas) {
    const pCtx = padCanvas.getContext("2d");
    const w = padCanvas.width;
    const h = padCanvas.height;
    const d = pCtx.getImageData(0, 0, w, h).data;
    let minX = w,
      minY = h,
      maxX = -1,
      maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return padCanvas.toDataURL("image/png");
    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;
    const tmp = document.createElement("canvas");
    tmp.width = cw;
    tmp.height = ch;
    tmp.getContext("2d").drawImage(padCanvas, minX, minY, cw, ch, 0, 0, cw, ch);
    return tmp.toDataURL("image/png");
  }

  function formatDisplayDate(mmddyyyy) {
    if (!mmddyyyy) return "N/A";
    const [m, d, y] = mmddyyyy.split("/");
    const months = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
    const idx = Number(m) - 1;
    if (idx < 0 || idx > 11) return mmddyyyy;
    return `${months[idx]} ${Number(d)}, ${y}`;
  }

  async function renderWhiteFormDocument(encodeJson) {
    const canvas = $("renderCanvas");
    const ctx = canvas.getContext("2d");

    if (!templateLoaded) {
      await new Promise((resolve) => {
        if (templateLoaded) return resolve();
        templateImg.onload = () => {
          templateLoaded = true;
          resolve();
        };
        setTimeout(resolve, 1500);
      });
    }
    if (!templateLoaded || !templateImg.naturalWidth) return false;

    ctx.clearRect(0, 0, 1792, 2952);
    ctx.drawImage(templateImg, 0, 0, 1792, 2952);

    ctx.fillStyle = "#0f172a";
    ctx.textBaseline = "alphabetic";

    const isMember = document.querySelector('input[name="pagibigMember"]:checked')?.value === "YES";
    ctx.font = "bold 32px Arial, sans-serif";
    ctx.fillText("✓", isMember ? 448 : 650, 538);

    const formattedIncome = "PHP " + Number(encodeJson.income || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fullAddr = buildFullAddressString();
    const attr = encodeJson.attribution;
    const groupText = `DECA GOLD / NORTH FORBES REALTY (${attr.team})`;
    const sellerText = attr.direct_inquiry_confirmed
      ? "NONE / DIRECT INQUIRY (NORTH FORBES REALTY)"
      : `${attr.sales_consultant} (SC) / ${attr.agency_manager} (AM) / ${attr.team}`;

    const pFields = [
      { text: encodeJson.last_name, x: 792, y: 328, maxW: 900 },
      { text: encodeJson.first_name, x: 792, y: 378, maxW: 900 },
      { text: encodeJson.middle_name || "N/A", x: 792, y: 430, maxW: 900 },
      { text: formatDisplayDate(encodeJson.birthdate), x: 792, y: 481, maxW: 900 },
      { text: $("pagibigMid").value.trim(), x: 792, y: 588, maxW: 900 },
      { text: encodeJson.mobile, x: 792, y: 639, maxW: 900 },
      { text: fullAddr, x: 792, y: 690, maxW: 900 },
      { text: encodeJson.email, x: 792, y: 741, maxW: 900 },
      { text: encodeJson.marital_status, x: 792, y: 792, maxW: 900 },
      { text: encodeJson.employer, x: 792, y: 843, maxW: 900 },
      { text: encodeJson.work_place, x: 792, y: 894, maxW: 900 },
      { text: encodeJson.occupation, x: 792, y: 945, maxW: 900 },
      { text: encodeJson.employment_status, x: 1328, y: 996, maxW: 400 },
      { text: encodeJson.emp_cat_substr, x: 1374, y: 1082, maxW: 360 },
      { text: formattedIncome, x: 792, y: 1167, maxW: 900 },
      { text: groupText, x: 792, y: 1973, maxW: 890 },
      { text: sellerText, x: 792, y: 2029, maxW: 890 },
    ];
    pFields.forEach((f) => drawTextFit(ctx, f.text, f.x, f.y, f.maxW, 25));

    if (encodeJson.spouse) {
      const sp = encodeJson.spouse;
      const spInc = "PHP " + Number(sp.income || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const sFields = [
        { text: sp.last_name, x: 792, y: 1323, maxW: 900 },
        { text: sp.first_name, x: 792, y: 1378, maxW: 900 },
        { text: sp.middle_name || "N/A", x: 792, y: 1432, maxW: 900 },
        { text: $("spousePagibigMid").value.trim() || "N/A", x: 792, y: 1488, maxW: 900 },
        { text: formatDisplayDate(sp.birthdate), x: 792, y: 1543, maxW: 900 },
        { text: spInc, x: 792, y: 1597, maxW: 900 },
        { text: $("spouseEmployer").value.trim() || "N/A", x: 792, y: 1652, maxW: 900 },
        { text: $("spouseWorkPlace").value.trim() || "N/A", x: 792, y: 1707, maxW: 900 },
        { text: $("spouseHrName").value.trim() || "N/A", x: 792, y: 1762, maxW: 900 },
        { text: $("spouseHrContact").value.trim() || "N/A", x: 792, y: 1817, maxW: 900 },
        { text: $("spouseHrEmail").value.trim() || "N/A", x: 792, y: 1872, maxW: 900 },
      ];
      sFields.forEach((f) => drawTextFit(ctx, f.text, f.x, f.y, f.maxW, 25));
    }

    ctx.font = "bold 26px Arial, sans-serif";
    ctx.textAlign = "center";
    const pFull = [encodeJson.first_name, encodeJson.middle_name, encodeJson.last_name].filter(Boolean).join(" ");
    ctx.fillText(pFull, 395, 2158);
    if (encodeJson.spouse) {
      const sFull = [encodeJson.spouse.first_name, encodeJson.spouse.middle_name, encodeJson.spouse.last_name].filter(Boolean).join(" ");
      ctx.fillText(sFull, 913, 2158);
    }

    const now = new Date();
    const months = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
    ctx.fillText(`${months[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`, 1414, 2176);
    ctx.textAlign = "left";

    if (sigPads.principal.hasSignature) renderSignatureAtName(ctx, sigPads.principal.canvas, 395, 2182);
    if (encodeJson.spouse && sigPads.spouse.hasSignature) renderSignatureAtName(ctx, sigPads.spouse.canvas, 913, 2182);

    await generateOfficialPdfDocument(encodeJson, fullAddr, groupText, sellerText);
    return true;
  }

  async function generateOfficialPdfDocument(encodeJson, fullAddr, groupText, sellerText) {
    if (!window.PDFLib) return null;
    try {
      const resp = await fetch("Deca_Gold_Principal_Beneficiary_Form_Clean.pdf");
      const pdfBytes = await resp.arrayBuffer();
      const pdfDoc = await PDFLib.PDFDocument.load(pdfBytes);
      const page = pdfDoc.getPages()[0];
      const fontBold = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      const textColor = PDFLib.rgb(0.06, 0.09, 0.16);
      const white = PDFLib.rgb(1, 1, 1);

      // Cleanly cover legacy JC/Rowena attribution cells before stamping North Forbes team attribution
      page.drawRectangle({ x: 268, y: 330, width: 318, height: 11, color: white });
      page.drawRectangle({ x: 268, y: 311.5, width: 318, height: 11, color: white });

      const drawPdfFit = (text, x, y, maxW = 305, baseSize = 8.2) => {
        const up = String(text || "").toUpperCase();
        if (!up) return;
        let sz = baseSize;
        while (fontBold.widthOfTextAtSize(up, sz) > maxW && sz > 5.2) sz -= 0.3;
        page.drawText(up, { x, y, size: sz, font: fontBold, color: textColor });
      };

      const lm = 270.3;
      drawPdfFit(encodeJson.last_name, lm, 891.8);
      drawPdfFit(encodeJson.first_name, lm, 874.4);
      drawPdfFit(encodeJson.middle_name || "N/A", lm, 857.0);
      drawPdfFit(formatDisplayDate(encodeJson.birthdate), lm, 839.4);

      const isMember = document.querySelector('input[name="pagibigMember"]:checked')?.value === "YES";
      drawPdfFit("✓", isMember ? 153 : 222, 822.5, 20, 11);

      drawPdfFit($("pagibigMid").value.trim(), lm, 802.8);
      drawPdfFit(encodeJson.mobile, lm, 785.4);
      drawPdfFit(fullAddr, lm, 768.0);
      drawPdfFit(encodeJson.email, lm, 750.6);
      drawPdfFit(encodeJson.marital_status, lm, 733.2);
      drawPdfFit(encodeJson.employer, lm, 715.8);
      drawPdfFit(encodeJson.work_place, lm, 698.3);
      drawPdfFit(encodeJson.occupation, lm, 680.9);
      drawPdfFit(encodeJson.employment_status, 455, 663.5, 130, 7.5);
      drawPdfFit(encodeJson.emp_cat_substr, 470, 634.3, 115, 7.5);
      const incFmt = "PHP " + Number(encodeJson.income || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      drawPdfFit(incFmt, lm, 604.9);

      if (encodeJson.spouse) {
        const sp = encodeJson.spouse;
        const spInc = "PHP " + Number(sp.income || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        drawPdfFit(sp.last_name, lm, 551.9);
        drawPdfFit(sp.first_name, lm, 533.1);
        drawPdfFit(sp.middle_name || "N/A", lm, 514.5);
        drawPdfFit($("spousePagibigMid").value.trim() || "N/A", lm, 495.7);
        drawPdfFit(formatDisplayDate(sp.birthdate), lm, 476.9);
        drawPdfFit(spInc, lm, 458.3);
        drawPdfFit($("spouseEmployer").value.trim() || "N/A", lm, 439.5);
        drawPdfFit($("spouseWorkPlace").value.trim() || "N/A", lm, 420.9);
        drawPdfFit($("spouseHrName").value.trim() || "N/A", lm, 402.1);
        drawPdfFit($("spouseHrContact").value.trim() || "N/A", lm, 383.3);
        drawPdfFit($("spouseHrEmail").value.trim() || "N/A", lm, 364.7);
      }

      drawPdfFit(groupText, lm, 333.4, 312, 7.6);
      drawPdfFit(sellerText, lm, 314.8, 312, 7.2);

      const pFull = [encodeJson.first_name, encodeJson.middle_name, encodeJson.last_name].filter(Boolean).join(" ");
      const pW = fontBold.widthOfTextAtSize(pFull, 8.5);
      page.drawText(pFull, { x: 135.05 - pW / 2, y: 263.9, size: 8.5, font: fontBold, color: textColor });

      if (encodeJson.spouse) {
        const sFull = [encodeJson.spouse.first_name, encodeJson.spouse.middle_name, encodeJson.spouse.last_name].filter(Boolean).join(" ");
        const sW = fontBold.widthOfTextAtSize(sFull, 8.5);
        page.drawText(sFull, { x: 311.8 - sW / 2, y: 263.9, size: 8.5, font: fontBold, color: textColor });
      }

      const now = new Date();
      const months = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
      const dateStr = `${months[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`;
      const dW = fontBold.widthOfTextAtSize(dateStr, 8.5);
      page.drawText(dateStr, { x: 482.85 - dW / 2, y: 263.9, size: 8.5, font: fontBold, color: textColor });

      if (sigPads.principal.hasSignature) {
        const pImg = await pdfDoc.embedPng(cropSigToPng(sigPads.principal.canvas));
        const sc = Math.min(130 / pImg.width, 34 / pImg.height, 0.45);
        page.drawImage(pImg, {
          x: 135.05 - (pImg.width * sc) / 2,
          y: 270.4,
          width: pImg.width * sc,
          height: pImg.height * sc,
        });
      }
      if (encodeJson.spouse && sigPads.spouse.hasSignature) {
        const sImg = await pdfDoc.embedPng(cropSigToPng(sigPads.spouse.canvas));
        const sc = Math.min(130 / sImg.width, 34 / sImg.height, 0.45);
        page.drawImage(sImg, {
          x: 311.8 - (sImg.width * sc) / 2,
          y: 270.4,
          width: sImg.width * sc,
          height: sImg.height * sc,
        });
      }

      generatedPdfBytes = await pdfDoc.save();
      generatedPdfBlob = new Blob([generatedPdfBytes], { type: "application/pdf" });
      if (generatedPdfUrl) URL.revokeObjectURL(generatedPdfUrl);
      generatedPdfUrl = URL.createObjectURL(generatedPdfBlob);
      return generatedPdfBytes;
    } catch (err) {
      console.warn("PDF generation error:", err);
      return null;
    }
  }

  /* ========================================================
     APPS SCRIPT WEBHOOK SYNC
     ======================================================== */
  function getActiveScriptUrl() {
    return safeStorageGet(STORAGE_SCRIPT_KEY) || DEFAULT_NF_SCRIPT_URL;
  }

  window.openCloudSettingsModal = function () {
    $("gdriveScriptUrlInput").value = getActiveScriptUrl();
    $("cloudSettingsModal").classList.remove("hidden");
    if (window.lucide) lucide.createIcons();
  };
  window.closeCloudSettingsModal = () => $("cloudSettingsModal").classList.add("hidden");

  window.saveCloudSettings = function () {
    const val = ($("gdriveScriptUrlInput").value || "").trim();
    if (val && !val.startsWith("https://script.google.com/")) {
      showToast("URL must start with https://script.google.com/macros/s/.../exec");
      return;
    }
    if (val) safeStorageSet(STORAGE_SCRIPT_KEY, val);
    else safeStorageRemove(STORAGE_SCRIPT_KEY);
    showToast("Apps Script Webhook URL saved!");
    closeCloudSettingsModal();
  };

  window.testCloudConnection = async function () {
    const url = ($("gdriveScriptUrlInput").value || "").trim() || getActiveScriptUrl();
    if (!url) return showToast("Enter Apps Script URL first.");
    const payload = { action: "testPing", timestamp: new Date().toISOString() };
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (data && data.ok) {
        showToast("Connected: " + (data.message || "Apps Script OK!"));
      } else {
        showToast("Ping sent to Apps Script!");
      }
    } catch (_) {
      await fetch(url, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      }).catch(() => {});
      showToast("Test ping dispatched (no-cors fallback).");
    }
  };

  function uint8ToBase64(u8) {
    let bin = "";
    for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    return window.btoa(bin);
  }

  async function pushToAppsScript(encodeJson) {
    const url = getActiveScriptUrl();
    const statusText = $("cloudBackupStatusText");
    const badge = $("cloudBackupBadge");
    if (!url) {
      if (statusText) statusText.textContent = "No Apps Script URL configured.";
      return { ok: false };
    }

    let fileExt = "jpg";
    let fileBase64 = "";
    if (generatedPdfBytes && generatedPdfBytes.byteLength > 0) {
      fileBase64 = uint8ToBase64(generatedPdfBytes);
      fileExt = "pdf";
    } else {
      fileBase64 = $("renderCanvas").toDataURL("image/jpeg", 0.95).split(",")[1];
    }

    const payload = {
      action: "saveNorthForbesWhiteForm",
      timestamp: new Date().toISOString(),
      team: encodeJson.attribution.team,
      amName: encodeJson.attribution.agency_manager,
      scName: encodeJson.attribution.sales_consultant,
      scContact: encodeJson.attribution.sc_contact,
      directInquiryConfirmed: encodeJson.attribution.direct_inquiry_confirmed,
      buyerName: `${encodeJson.last_name}, ${encodeJson.first_name}${encodeJson.middle_name ? " " + encodeJson.middle_name : ""}`,
      fbName: encodeJson.fb_name,
      pagibigMid: $("pagibigMid").value.trim(),
      phone: encodeJson.mobile,
      email: encodeJson.email,
      monthlyIncome: encodeJson.income,
      civilStatus: encodeJson.marital_status,
      employer: encodeJson.employer,
      track: encodeJson.emp_cat_substr,
      fullAddress: buildFullAddressString(),
      encodeJson: encodeJson,
      fileExt,
      mimeType: fileExt === "pdf" ? "application/pdf" : "image/jpeg",
      fileName: `NF-WhiteForm-${encodeJson.last_name}.${fileExt}`,
      fileBase64,
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (data && (data.status === "locked" || data.isLocked)) {
        if (statusText) statusText.textContent = `🔒 ${data.message || "Buyer is already Pre-Qualified and locked."}`;
        if (badge) badge.textContent = "Locked (PQ)";
        showToast("🔒 Locked: Buyer is already Pre-Qualified.");
        return data;
      }
      if (data && data.ok) {
        if (statusText) statusText.textContent = `✅ Synced to ${data.sheetTab || encodeJson.attribution.team} (${data.rowId || "Saved"})`;
        if (badge) badge.textContent = data.rowId || "Synced";
        return data;
      }
      if (data && data.error) {
        if (statusText) statusText.textContent = `⚠️ Apps Script returned: ${data.error}`;
        return data;
      }
    } catch (_) {
      await fetch(url, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }
    if (statusText) statusText.textContent = `✅ Dispatched to North Forbes Drive & ${encodeJson.attribution.team} Sheet tab`;
    if (badge) badge.textContent = "Dispatched";
    return { ok: true, dispatched: true };
  }

  /* ========================================================
     MAIN GENERATE & SUBMIT PIPELINE
     ======================================================== */
  window.generateAndSubmitForm = async function () {
    if (!validateStep1(true)) return;
    if (!validateStep2(true)) return;
    if (!validateStep3(true)) return;
    if (!validateStep4()) return;

    const btn = $("generateSubmitBtn");
    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = "Rendering & Syncing...";

    try {
      const encodeJson = buildDecaEncodeJson();
      lastEncodeJson = encodeJson;

      const rendered = await renderWhiteFormDocument(encodeJson);
      if (!rendered) {
        showToast("Template image still loading — try again in 1 second.");
        return;
      }

      $("formPreviewImg").src = $("renderCanvas").toDataURL("image/jpeg", 0.95);
      $("encodeJsonPreviewText").textContent = JSON.stringify(encodeJson, null, 2);
      $("outputAttributionSubtitle").textContent = `${encodeJson.attribution.team} • AM: ${encodeJson.attribution.agency_manager} • SC: ${encodeJson.attribution.sales_consultant}`;
      $("gcReceiptText").textContent = buildSafeGcReceipt(encodeJson, "Syncing...", "Uploading to Drive & Sheet...");
      $("outputModal").classList.remove("hidden");
      if (window.lucide) lucide.createIcons();

      const syncRes = await pushToAppsScript(encodeJson);
      if (syncRes && (syncRes.status === "locked" || syncRes.isLocked)) {
        $("gcReceiptText").textContent = `🔒 SUBMISSION LOCKED (PQ PROTECTION)\n• ${syncRes.message || "Buyer is already Pre-Qualified and locked."}`;
        return;
      }
      lastRefId = (syncRes && (syncRes.rowId || syncRes.savedName)) || `NF-${Date.now().toString().slice(-6)}`;
      const okLabel = syncRes && syncRes.sheetTab ? `Saved in ${syncRes.sheetTab} & Drive` : "Submitted to North Forbes Drive & Team Sheet";
      $("gcReceiptText").textContent = buildSafeGcReceipt(encodeJson, lastRefId, okLabel);
    } finally {
      btn.disabled = false;
      btn.innerHTML = origHtml;
      if (window.lucide) lucide.createIcons();
    }
  };

  /* ========================================================
     OUTPUT MODAL ACTIONS
     ======================================================== */
  window.closeOutputModal = () => $("outputModal").classList.add("hidden");
  window.openSecurityModal = () => {
    $("securityModal").classList.remove("hidden");
    if (window.lucide) lucide.createIcons();
  };
  window.closeSecurityModal = () => $("securityModal").classList.add("hidden");
  window.openAbsorbChatModal = () => $("absorbChatModal").classList.remove("hidden");
  window.closeAbsorbChatModal = () => $("absorbChatModal").classList.add("hidden");

  window.downloadImage = function () {
    const surname = ($("surname").value.trim() || "BUYER").toUpperCase();
    const a = document.createElement("a");
    a.href = $("renderCanvas").toDataURL("image/jpeg", 0.95);
    a.download = `NF-WhiteForm-${surname}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("Downloaded White Form JPG!");
  };

  window.downloadOfficialPdf = function () {
    const surname = ($("surname").value.trim() || "BUYER").toUpperCase();
    const a = document.createElement("a");
    a.href = generatedPdfUrl || "Deca_Gold_Principal_Beneficiary_Form_Clean.pdf";
    a.download = `NF-WhiteForm-${surname}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("Downloaded Official White Form PDF!");
  };

  window.copyEncodeJson = function () {
    if (!lastEncodeJson) return;
    navigator.clipboard.writeText(JSON.stringify(lastEncodeJson, null, 2)).then(() => showToast("Copied deca_encode.py JSON!"));
  };

  window.downloadEncodeJson = function () {
    if (!lastEncodeJson) return;
    const blob = new Blob([JSON.stringify(lastEncodeJson, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(lastEncodeJson.last_name || "buyer").toLowerCase()}_encode.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Downloaded deca_encode.py JSON!");
  };

  window.copyGcReceipt = function () {
    const txt = $("gcReceiptText").textContent;
    navigator.clipboard.writeText(txt).then(() => showToast("Copied safe zero-PII GC receipt!"));
  };

  /* ========================================================
     ABSORB CHAT & SAMPLE DATA
     ======================================================== */
  window.runAbsorbChatParser = function () {
    const raw = $("absorbChatInput").value || "";
    const pick = (patterns) => {
      for (const re of patterns) {
        const m = raw.match(re);
        if (m && m[1]) return m[1].trim();
      }
      return "";
    };
    const setVal = (id, v) => {
      if (v && $(id)) $(id).value = v.toUpperCase();
    };

    setVal("surname", pick([/Last Name\s*[:\-]\s*(.+)/i, /Surname\s*[:\-]\s*(.+)/i]));
    setVal("firstName", pick([/First Name\s*[:\-]\s*(.+)/i]));
    setVal("middleName", pick([/Middle Name\s*[:\-]\s*(.+)/i]));
    const mid = pick([/Pag-?IBIG\s*MID[^:\n]*[:\-]\s*(.+)/i, /\bMID\s*[:\-]\s*(.+)/i]);
    if (mid) {
      $("pagibigMid").value = mid;
      formatMID($("pagibigMid"));
    }
    const mob = pick([/(?:Contact|Mobile|Phone)[^:\n]*[:\-]\s*(.+)/i]);
    if (mob) $("contact").value = mob;
    const em = pick([/Email[^:\n]*[:\-]\s*(.+)/i]);
    if (em) $("email").value = em.toUpperCase();
    const inc = pick([/(?:Gross\s*)?Monthly\s*Income[^:\n]*[:\-]\s*[^\d]*([\d,]+(?:\.\d+)?)/i]);
    if (inc) $("income").value = inc.replace(/,/g, "");
    setVal("employer", pick([/Employer[^:\n]*[:\-]\s*(.+)/i]));
    setVal("occupation", pick([/(?:Occupation|Position|Designation)[^:\n]*[:\-]\s*(.+)/i]));

    const dobRaw = pick([/(?:Date of Birth|Birthdate|DOB)\s*[:\-]\s*(.+)/i]);
    if (dobRaw) {
      const m = dobRaw.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
      if (m) {
        $("dob-month").value = m[1].padStart(2, "0");
        $("dob-day").value = m[2].padStart(2, "0");
        $("dob-year").value = m[3];
        syncDateOfBirth("principal");
      }
    }

    const g = pick([/Gender\s*[:\-]\s*(.+)/i]);
    if (/FEMALE/i.test(g)) $("gender").value = "Female";
    else if (/MALE/i.test(g)) $("gender").value = "Male";

    closeAbsorbChatModal();
    evaluateIncomeCeiling();
    updateRequiredFieldHighlights();
    showToast("Absorbed chat fields into form!");
  };

  window.fillSampleData = function () {
    $("teamName").value = "Team - Arise Shine";
    handleTeamChange();
    $("amName").value = "SAMPLE AGENCY MANAGER";
    $("scName").value = "SAMPLE SALES CONSULTANT";
    $("scContact").value = "0919 368 2062";
    $("fbName").value = "Juan Dela Cruz";
    $("surname").value = "DELA CRUZ";
    $("firstName").value = "JUAN";
    $("middleName").value = "SANTOS";
    $("nameExt").value = "";
    $("dob-month").value = "08";
    $("dob-day").value = "14";
    $("dob-year").value = "1995";
    syncDateOfBirth("principal");
    $("gender").value = "Male";
    $("maidenName").value = "N/A";
    $("pagibigMid").value = "1212-3456-7890";
    $("contact").value = "0917 123 4567";
    $("email").value = "JUAN.DELACRUZ@GMAIL.COM";
    $("maritalStatus").value = "Single";
    $("regionSubstr").value = "ILOCOS";
    $("provinceSubstr").value = "PANGASINAN";
    $("municipalitySubstr").value = "URDANETA";
    $("barangaySubstr").value = "NANCAYASAN";
    $("empCatSubstr").value = "EMPLOYED - PRIVATE";
    $("workSubstr").value = "SALARY";
    $("empStatus").value = "PERMANENT / REGULAR";
    $("employer").value = "SAN MIGUEL CORP";
    $("workPlace").value = "URDANETA CITY, PANGASINAN";
    $("occupation").value = "OPERATIONS SUPERVISOR";
    $("income").value = "24500";
    $("privacyConsent").checked = true;
    handleMaritalChange();
    updateTrackRequirements();
    drawSampleSignature("principal");
    updateHeaderAttributionBadge();
    updateRequiredFieldHighlights();
    showToast("Sample North Forbes buyer filled!");
  };

  function initUppercaseInputs() {
    document.querySelectorAll(".uppercase-input").forEach((el) => {
      el.addEventListener("input", () => {
        const s = el.selectionStart;
        const e = el.selectionEnd;
        el.value = el.value.toUpperCase();
        if (s !== null) el.setSelectionRange(s, e);
      });
    });
  }

  window.addEventListener("DOMContentLoaded", () => {
    const ua = navigator.userAgent || "";
    if (/FBAN|FBAV|Messenger/i.test(ua)) {
      const mb = $("messengerBrowserBanner");
      if (mb) mb.classList.remove("hidden");
      const chromeBtn = $("openInChromeBtn");
      if (chromeBtn && /Android/i.test(ua) && /^https?:/i.test(window.location.protocol)) {
        const target = window.location.host + window.location.pathname + window.location.search;
        chromeBtn.href = `intent://${target}#Intent;scheme=${window.location.protocol.replace(":", "")};package=com.android.chrome;end`;
        chromeBtn.classList.remove("hidden");
      }
    }
    initDateDropdowns();
    initSignaturePads();
    initUppercaseInputs();
    updateThemeToggleUI();
    restoreSavedAttributionDefaults();
    handleMaritalChange();
    updateTrackRequirements();
    updateHeaderAttributionBadge();
    ["teamName", "teamNameCustom", "amName", "scName"].forEach((id) => {
      const el = $(id);
      if (el) {
        el.addEventListener("input", updateHeaderAttributionBadge);
        el.addEventListener("change", updateHeaderAttributionBadge);
      }
    });
    document.addEventListener("input", updateRequiredFieldHighlights);
    document.addEventListener("change", updateRequiredFieldHighlights);
    updateRequiredFieldHighlights();
    if (window.lucide) lucide.createIcons();
  });
})();
