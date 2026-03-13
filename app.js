/**
 * Quota Calculator — client-side only, no persistence.
 * All state lives in the DOM; export/import via JSON.
 */

(function () {
  "use strict";

  const APP_ID = "QuotaCalculator";
  const DATA_VERSION = 1;

  // ----- Helpers -----

  function byId(id) {
    const el = document.getElementById(id);
    if (!el) throw new Error("Missing element: " + id);
    return el;
  }

  function parseNum(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }

  function clampNum(value, min, max) {
    const n = parseNum(value, 0);
    if (min !== undefined && n < min) return min;
    if (max !== undefined && n > max) return max;
    return n;
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  }

  function formatPct(value) {
    return Math.round(value * 10) / 10 + "%";
  }

  // ----- State from DOM -----

  function getCompensation() {
    const base = clampNum(byId("baseSplit").value, 0, 100);
    const commission = clampNum(byId("commissionSplit").value, 0, 100);
    const ote = Math.max(0, parseNum(byId("ote").value, 0));
    return { baseSplitPct: base, commissionSplitPct: commission, ote };
  }

  function getWeightings() {
    const w1 = clampNum(byId("weight1").value, 0, 100);
    const w2 = clampNum(byId("weight2").value, 0, 100);
    const w3 = clampNum(byId("weight3").value, 0, 100);
    return { weight1: w1, weight2: w2, weight3: w3 };
  }

  function getTargets() {
    return {
      target1: Math.max(0, parseNum(byId("target1").value, 0)),
      target2: Math.max(0, parseNum(byId("target2").value, 0)),
      target3: Math.max(0, parseNum(byId("target3").value, 0)),
    };
  }

  function getActuals() {
    return {
      actual1: Math.max(0, parseNum(byId("actual1").value, 0)),
      actual2: Math.max(0, parseNum(byId("actual2").value, 0)),
      actual3: Math.max(0, parseNum(byId("actual3").value, 0)),
    };
  }

  function getAccelerator() {
    return Math.max(1, parseNum(byId("acceleratorFactor").value, 1));
  }

  function getSubcalcInputs() {
    return {
      lastYear: Math.max(0, parseNum(byId("lastYear").value, 0)),
      renewalRate: clampNum(byId("renewalRate").value, 0, 100),
      expansionRate: clampNum(byId("expansionRate").value, 0, 100),
    };
  }

  // ----- Validation -----

  function validateSplit() {
    const { baseSplitPct, commissionSplitPct } = getCompensation();
    const sum = baseSplitPct + commissionSplitPct;
    const errEl = byId("splitError");
    if (Math.abs(sum - 100) > 0.01) {
      errEl.textContent = "Base + Commission split must equal 100%.";
      return false;
    }
    errEl.textContent = "";
    return true;
  }

  function validateWeightings() {
    const { weight1, weight2, weight3 } = getWeightings();
    const sum = weight1 + weight2 + weight3;
    const errEl = byId("weightError");
    byId("weightSumValue").textContent = Math.round(sum * 100) / 100;
    if (Math.abs(sum - 100) > 0.01) {
      errEl.textContent = "Weights must sum to 100%.";
      return false;
    }
    errEl.textContent = "";
    return true;
  }

  // ----- Formulas -----

  function attainment(actual, target) {
    if (target <= 0) return 0;
    const pct = (actual / target) * 100;
    return Math.max(0, pct);
  }

  function computeResults() {
    const comp = getCompensation();
    const weights = getWeightings();
    const targets = getTargets();
    const actuals = getActuals();
    const acc = getAccelerator();

    const basePay = (comp.ote * comp.baseSplitPct) / 100;
    const v100 = (comp.ote * comp.commissionSplitPct) / 100;

    const a1 = attainment(actuals.actual1, targets.target1);
    const a2 = attainment(actuals.actual2, targets.target2);
    const a3 = attainment(actuals.actual3, targets.target3);

    // Weighted attainment: (w1/100)*a1 + (w2/100)*a2 + (w3/100)*a3 → result in 0–100%
    const weightedAttainment =
      (weights.weight1 / 100) * a1 +
      (weights.weight2 / 100) * a2 +
      (weights.weight3 / 100) * a3;

    let variablePay;
    if (weightedAttainment <= 100) {
      variablePay = v100 * (weightedAttainment / 100);
    } else {
      const overagePct = (weightedAttainment - 100) / 100;
      variablePay = v100 + v100 * overagePct * acc;
    }

    const totalPay = basePay + variablePay;

    return {
      attainmentPct: weightedAttainment,
      basePay,
      variablePay,
      totalPay,
      perQuota: { q1: a1, q2: a2, q3: a3 },
    };
  }

  // ----- Sub-calculator -----

  function runSubcalc() {
    const { lastYear, renewalRate, expansionRate } = getSubcalcInputs();
    const renewal = (lastYear * renewalRate) / 100;
    const expansion = (lastYear * expansionRate) / 100;
    const total = renewal + expansion;
    byId("suggestedQ1").textContent = formatCurrency(expansion);
    byId("suggestedQ2").textContent = formatCurrency(total);
  }

  function applySubcalc() {
    const { lastYear, renewalRate, expansionRate } = getSubcalcInputs();
    const renewal = (lastYear * renewalRate) / 100;
    const expansion = (lastYear * expansionRate) / 100;
    const total = renewal + expansion;
    byId("target1").value = Math.round(expansion * 100) / 100;
    byId("target2").value = Math.round(total * 100) / 100;
    updateResults();
  }

  // ----- Results UI -----

  function updateResults() {
    const r = computeResults();
    const fill = byId("progressFill");
    const bar = byId("progressBar");
    const pct = r.attainmentPct;
    fill.style.width = Math.min(pct, 100) + "%";
    fill.classList.toggle("over", pct > 100);
    bar.setAttribute("aria-valuenow", Math.round(pct * 10) / 10);
    bar.setAttribute("aria-valuemax", pct > 100 ? Math.ceil(pct) : 100);
    byId("attainmentValue").textContent = formatPct(pct);
    byId("perQuota1").textContent = formatPct(r.perQuota.q1);
    byId("perQuota2").textContent = formatPct(r.perQuota.q2);
    byId("perQuota3").textContent = formatPct(r.perQuota.q3);
    byId("basePay").textContent = formatCurrency(r.basePay);
    byId("variablePay").textContent = formatCurrency(r.variablePay);
    byId("totalPay").textContent = formatCurrency(r.totalPay);
  }

  // ----- Scenarios -----

  let scenarios = [null, null, null];

  function captureScenario(index) {
    const r = computeResults();
    const comp = getCompensation();
    const actuals = getActuals();
    const targets = getTargets();
    scenarios[index] = {
      name: "Scenario " + (index + 1),
      attainmentPct: r.attainmentPct,
      basePay: r.basePay,
      variablePay: r.variablePay,
      totalPay: r.totalPay,
      inputs: {
        actual1: actuals.actual1,
        actual2: actuals.actual2,
        actual3: actuals.actual3,
        target1: targets.target1,
        target2: targets.target2,
        target3: targets.target3,
      },
    };
    renderScenarioTable();
  }

  function renderScenarioTable() {
    const cells = [
      ["s1-attainment", "s1-base", "s1-variable", "s1-total"],
      ["s2-attainment", "s2-base", "s2-variable", "s2-total"],
      ["s3-attainment", "s3-base", "s3-variable", "s3-total"],
    ];
    for (let i = 0; i < 3; i++) {
      const s = scenarios[i];
      const [idAtt, idBase, idVar, idTotal] = cells[i];
      if (s) {
        byId(idAtt).textContent = formatPct(s.attainmentPct);
        byId(idBase).textContent = formatCurrency(s.basePay);
        byId(idVar).textContent = formatCurrency(s.variablePay);
        byId(idTotal).textContent = formatCurrency(s.totalPay);
      } else {
        byId(idAtt).textContent = "—";
        byId(idBase).textContent = "—";
        byId(idVar).textContent = "—";
        byId(idTotal).textContent = "—";
      }
    }
  }

  // ----- Export -----

  function buildExportData() {
    const comp = getCompensation();
    const weights = getWeightings();
    const targets = getTargets();
    const actuals = getActuals();
    const sub = getSubcalcInputs();
    return {
      version: DATA_VERSION,
      app: APP_ID,
      exportedAt: new Date().toISOString(),
      compensation: {
        baseSplitPct: comp.baseSplitPct,
        commissionSplitPct: comp.commissionSplitPct,
        ote: comp.ote,
      },
      weightings: {
        quota1Pct: weights.weight1,
        quota2Pct: weights.weight2,
        quota3Pct: weights.weight3,
      },
      targets: {
        quota1Expansion: targets.target1,
        quota2Total: targets.target2,
        quota3Tokens: targets.target3,
      },
      actuals: {
        achievedQuota1: actuals.actual1,
        achievedQuota2: actuals.actual2,
        achievedQuota3: actuals.actual3,
      },
      acceleratorFactor: getAccelerator(),
      subCalculator: {
        lastYearNumber: sub.lastYear,
        assumedRenewalRatePct: sub.renewalRate,
        assumedExpansionRatePct: sub.expansionRate,
      },
      scenarios: scenarios.map(function (s) {
        if (!s) return null;
        return {
          name: s.name,
          attainmentPct: s.attainmentPct,
          basePay: s.basePay,
          variablePay: s.variablePay,
          totalPay: s.totalPay,
          inputs: s.inputs,
        };
      }),
    };
  }

  function exportJson() {
    const data = buildExportData();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "quota-calculator-export.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  // ----- Import -----

  function isPlainObject(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
  }

  function loadFromData(data) {
    if (data.app !== APP_ID || !Number.isFinite(data.version)) {
      return "Invalid file: wrong app or version.";
    }

    const c = data.compensation;
    const w = data.weightings;
    const t = data.targets;
    const a = data.actuals;
    const sub = data.subCalculator;

    if (!isPlainObject(c)) return "Missing or invalid compensation.";
    if (!isPlainObject(w)) return "Missing or invalid weightings.";
    if (!isPlainObject(t)) return "Missing or invalid targets.";
    if (!isPlainObject(a)) return "Missing or invalid actuals.";

    byId("baseSplit").value = parseNum(c.baseSplitPct, 60);
    byId("commissionSplit").value = parseNum(c.commissionSplitPct, 40);
    byId("ote").value = parseNum(c.ote, 0);

    byId("weight1").value = parseNum(w.quota1Pct, 33.33);
    byId("weight2").value = parseNum(w.quota2Pct, 33.33);
    byId("weight3").value = parseNum(w.quota3Pct, 33.34);

    byId("target1").value = parseNum(t.quota1Expansion, 0);
    byId("target2").value = parseNum(t.quota2Total, 0);
    byId("target3").value = parseNum(t.quota3Tokens, 0);

    byId("actual1").value = parseNum(a.achievedQuota1, 0);
    byId("actual2").value = parseNum(a.achievedQuota2, 0);
    byId("actual3").value = parseNum(a.achievedQuota3, 0);

    byId("acceleratorFactor").value = Math.max(1, parseNum(data.acceleratorFactor, 4));

    if (isPlainObject(sub)) {
      byId("lastYear").value = parseNum(sub.lastYearNumber, 0);
      byId("renewalRate").value = parseNum(sub.assumedRenewalRatePct, 90);
      byId("expansionRate").value = parseNum(sub.assumedExpansionRatePct, 30);
    }

    if (Array.isArray(data.scenarios) && data.scenarios.length >= 3) {
      scenarios = [
        data.scenarios[0] && isPlainObject(data.scenarios[0]) ? data.scenarios[0] : null,
        data.scenarios[1] && isPlainObject(data.scenarios[1]) ? data.scenarios[1] : null,
        data.scenarios[2] && isPlainObject(data.scenarios[2]) ? data.scenarios[2] : null,
      ];
      scenarios[0] = scenarios[0] && scenarios[0].attainmentPct !== undefined && scenarios[0].attainmentPct !== null ? scenarios[0] : null;
      scenarios[1] = scenarios[1] && scenarios[1].attainmentPct !== undefined && scenarios[1].attainmentPct !== null ? scenarios[1] : null;
      scenarios[2] = scenarios[2] && scenarios[2].attainmentPct !== undefined && scenarios[2].attainmentPct !== null ? scenarios[2] : null;
    } else {
      scenarios = [null, null, null];
    }

    validateSplit();
    validateWeightings();
    runSubcalc();
    updateResults();
    renderScenarioTable();
    return null;
  }

  function importFile(file) {
    const errEl = byId("importError");
    errEl.textContent = "";

    if (!file || file.type !== "application/json") {
      errEl.textContent = "Please choose a JSON file.";
      return;
    }

    const reader = new FileReader();
    reader.onload = function () {
      let data;
      try {
        const text = typeof reader.result === "string" ? reader.result : "";
        data = JSON.parse(text);
      } catch (e) {
        errEl.textContent = "Invalid JSON in file.";
        return;
      }
      const err = loadFromData(data);
      if (err) {
        errEl.textContent = err;
      }
    };
    reader.onerror = function () {
      errEl.textContent = "Could not read file.";
    };
    reader.readAsText(file, "UTF-8");
  }

  // ----- Event binding -----

  function addListeners() {
    const inputs = [
      "baseSplit",
      "commissionSplit",
      "ote",
      "weight1",
      "weight2",
      "weight3",
      "target1",
      "target2",
      "target3",
      "actual1",
      "actual2",
      "actual3",
      "acceleratorFactor",
      "lastYear",
      "renewalRate",
      "expansionRate",
    ];
    inputs.forEach(function (id) {
      const el = byId(id);
      el.addEventListener("input", function () {
        validateSplit();
        validateWeightings();
        runSubcalc();
        updateResults();
      });
      el.addEventListener("change", function () {
        validateSplit();
        validateWeightings();
        updateResults();
      });
    });

    byId("applySubcalc").addEventListener("click", applySubcalc);
    byId("capture1").addEventListener("click", function () {
      captureScenario(0);
    });
    byId("capture2").addEventListener("click", function () {
      captureScenario(1);
    });
    byId("capture3").addEventListener("click", function () {
      captureScenario(2);
    });
    byId("exportBtn").addEventListener("click", exportJson);
    byId("importFile").addEventListener("change", function (e) {
      const file = e.target.files && e.target.files[0];
      importFile(file);
      e.target.value = "";
    });
  }

  // ----- Init -----

  function init() {
    addListeners();
    validateSplit();
    validateWeightings();
    runSubcalc();
    updateResults();
    renderScenarioTable();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
