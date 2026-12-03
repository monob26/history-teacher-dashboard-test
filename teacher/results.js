"use strict";
// Only a public Supabase publishable key belongs in this browser file.
const { supabaseUrl: SUPABASE_URL, publishableKey: SUPABASE_PUBLISHABLE_KEY } =
  window.HISTORY_CONFIG;
const TEST_PROJECT = "https://ohkpvuhzvshjglbqyepq.supabase.co";
const el = (id) => document.getElementById(id);
const dashboard = el("dashboard");
const classSelect = el("classSelect"),
  weekSelect = el("weekSelect");
const yearButtons = [...document.querySelectorAll("[data-year]")];
let client = null,
  approved = false,
  year = "10",
  classes = [],
  quizzes = [],
  liveRows = [];
let resultsGeneration = 0,
  selectedClass = null,
  selectedQuiz = null,
  loading = false,
  resultsError = "",
  classCodes = [];
function option(select, value, label) {
  const o = document.createElement("option");
  o.value = value;
  o.textContent = label;
  select.append(o);
}
function cell(row, value, className) {
  const td = document.createElement("td");
  td.textContent = value;
  if (className) td.className = className;
  row.append(td);
}
function emptyRow(text) {
  const tr = document.createElement("tr"),
    td = document.createElement("td");
  td.colSpan = el("pupilNameHeading").hidden ? 5 : 6;
  td.className = "empty";
  td.textContent = text;
  tr.append(td);
  el("results").append(tr);
}
function syncYear() {
  for (const b of yearButtons) b.setAttribute("aria-pressed", String(b.dataset.year === year));
}
function updateSelectors() {
  const priorClass = classSelect.value,
    priorQuiz = weekSelect.value;
  classSelect.replaceChildren();
  const available = classes.filter((c) => String(c.year_group) === year);
  if (!available.length) option(classSelect, "", "No allocated classes");
  else for (const c of available) option(classSelect, c.id, c.class_name);
  if (available.some((c) => c.id === priorClass)) classSelect.value = priorClass;
  selectedClass = available.find((c) => c.id === classSelect.value) || null;
  weekSelect.replaceChildren();
  const availableQuizzes = quizzes.filter(
    (q) =>
      Number(q.year_group) === Number(year) &&
      (!q.class_ids || q.class_ids.includes(selectedClass?.id)),
  );
  if (!availableQuizzes.length) option(weekSelect, "", "No published homework");
  else
    for (const q of availableQuizzes)
      option(weekSelect, q.id, "Week " + q.week_number + " · " + q.quiz_title);
  if (availableQuizzes.some((q) => q.id === priorQuiz)) weekSelect.value = priorQuiz;
  selectedQuiz = availableQuizzes.find((q) => q.id === weekSelect.value) || null;
  classSelect.disabled = !selectedClass;
  weekSelect.disabled = !selectedQuiz;
}
function registerNumber(pupil) {
  const n = Number(pupil.register_number);
  return Number.isInteger(n) && n > 0 ? n : Number.MAX_SAFE_INTEGER;
}
function render() {
  const ready = approved && selectedClass && !loading && !resultsError;
  const hasQuiz = Boolean(selectedQuiz);
  const data = ready
    ? hasQuiz
      ? classCodes.map((pupil) => {
          const result = liveRows.find((row) => row.pupil_code === pupil.pupil_code);
          return {
            ...pupil,
            attempts: 0,
            highest_score: null,
            homework_status: "Not completed",
            ...result,
            pupil_code: pupil.pupil_code,
          };
        })
      : classCodes.map((p) => ({
          pupil_code: p.pupil_code,
          register_number: p.register_number,
          attempts: 0,
          highest_score: null,
          homework_status: "No homework assigned",
        }))
    : [];
  const completed = hasQuiz ? data.filter((p) => Number(p.attempts) > 0).length : 0;
  const passed = hasQuiz ? data.filter((p) => p.homework_status === "Passed").length : 0;
  const values = {
    total: ready ? data.length : "—",
    completed: ready && hasQuiz ? completed : "—",
    passed: ready && hasQuiz ? passed : "—",
    missing: ready && hasQuiz ? data.length - completed : "—",
  };
  for (const [id, value] of Object.entries(values)) el(id).textContent = value;
  el("context").textContent =
    (selectedClass?.class_name || "No class") +
    " · " +
    (selectedQuiz ? "Week " + selectedQuiz.week_number : "No published quiz");
  el("results").replaceChildren();
  const namesVisible = canShowNames();
  el("pupilNameHeading").hidden = !namesVisible;
  el("nameSortControl").hidden = !namesVisible;
  el("clearNames").hidden = !register && !reader;
  el("loadNames").disabled = !approved || checking || leaving;
  if (register && !reader) {
    const matched = namesVisible ? data.filter((p) => nameFor(p)).length : 0;
    const { names, duplicates, invalid } = register;
    const counts = `${names.size} unique codes loaded · ${duplicates} duplicate ${duplicates === 1 ? "code" : "codes"} excluded · ${invalid} invalid ${invalid === 1 ? "row" : "rows"} skipped.`;
    el("registerSummary").textContent =
      namesVisible && ready
        ? `${counts} This class: ${matched} matched · ${data.length - matched} without a name.`
        : counts;
  }
  if (!approved) {
    emptyRow("Sign in to view results.");
    return;
  }
  if (!selectedClass) {
    emptyRow("No classes allocated for this year group.");
    return;
  }
  if (loading) {
    emptyRow("Loading pupil codes…");
    return;
  }
  if (resultsError) {
    emptyRow("Unable to load pupil codes or results: " + resultsError);
    return;
  }
  if (!data.length) {
    emptyRow("No pupil codes found in this class.");
    return;
  }
  const sortByName = namesVisible && el("nameSort").value === "name";
  data.sort((a, b) => {
    if (sortByName) {
      const first = nameFor(a),
        second = nameFor(b);
      if (first && second) {
        const order = collator.compare(first, second);
        if (order) return order;
      } else if (first || second) return first ? -1 : 1;
    }
    return registerNumber(a) - registerNumber(b) || a.pupil_code.localeCompare(b.pupil_code);
  });
  for (const p of data) {
    const tr = document.createElement("tr");
    cell(tr, p.register_number);
    cell(tr, p.pupil_code);
    if (namesVisible) cell(tr, nameFor(p) || "—", "local-pupil-name");
    cell(tr, hasQuiz ? String(p.attempts) : "—");
    cell(
      tr,
      hasQuiz && p.highest_score !== null
        ? p.highest_score + "/" + (selectedQuiz.total_questions || 25)
        : "—",
    );
    const status = hasQuiz ? p.homework_status || "Not completed" : "No homework assigned";
    cell(
      tr,
      status + (p.deadline_status ? " · " + p.deadline_status : ""),
      status === "Passed"
        ? "status passed"
        : status === "Not passed"
          ? "status notpassed"
          : "status missing",
    );
    if (p.first_passed_at)
      tr.lastElementChild.title =
        "First passed: " +
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Europe/London",
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(p.first_passed_at));
    el("results").append(tr);
  }
}
async function loadResults() {
  const generation = ++resultsGeneration;
  liveRows = [];
  classCodes = [];
  resultsError = "";
  loading = Boolean(approved && selectedClass);
  render();
  if (!loading) return;
  const classId = selectedClass.id;
  const quizId = selectedQuiz?.id;
  try {
    const codeRequest = client.rpc("get_history_class_register", { requested_class_id: classId });
    const resultRequest = quizId
      ? client.rpc("quiz_manager_class_results", {
          class_id: classId,
          quiz_id: quizId,
        })
      : Promise.resolve({ data: [], error: null });
    const [codesResult, resultsResult] = await Promise.all([codeRequest, resultRequest]);
    if (generation !== resultsGeneration || !approved) return;
    if (codesResult.error) throw { ...codesResult.error, status: codesResult.status };
    if (resultsResult.error) throw { ...resultsResult.error, status: resultsResult.status };
    classCodes = Array.isArray(codesResult.data) ? codesResult.data : [];
    liveRows = Array.isArray(resultsResult.data) ? resultsResult.data : [];
  } catch (e) {
    if (generation !== resultsGeneration || !approved) return;
    if (
      [401, 403, "401", "403", "42501", "PGRST301"].some(
        (value) => value === e.status || value === e.code,
      )
    ) {
      lockResults("Teacher access could not be verified. Please sign in again.");
      return;
    }
    clearRegister("Pupil names cleared because results could not be verified.");
    resultsError = e.message || "Unknown error";
  } finally {
    if (generation === resultsGeneration) {
      loading = false;
      render();
    }
  }
}

const { normaliseCode, parse } = window.LOCAL_PUPIL_REGISTER;
const sessionBoundary = window.TEACHER_SESSION;
const collator = new Intl.Collator("en-GB", { sensitivity: "base" });
let register = null;
let reader = null;
let identity = null;
let observedIdentity = null;
let checking = false;
let leaving = false;
let locked = false;
let sessionGeneration = 0;
let expiresAt = 0;
let expiryTimer;
const loginPath = "../";

function canShowNames() {
  return (
    register && approved && !checking && !leaving && !document.hidden && Date.now() < expiresAt
  );
}

function nameFor(pupil) {
  return register?.names.get(normaliseCode(pupil.pupil_code));
}

function clearRegister(message = "") {
  const pending = reader;
  reader = null;
  if (pending?.readyState === FileReader.LOADING) pending.abort();
  register = null;
  el("registerFile").value = "";
  el("nameSort").value = "register";
  el("registerSummary").textContent = message;
  render();
}

function lockResults(message) {
  ++sessionGeneration;
  ++resultsGeneration;
  clearTimeout(expiryTimer);
  locked = true;
  checking = false;
  approved = false;
  identity = null;
  expiresAt = 0;
  loading = false;
  classes = quizzes = classCodes = liveRows = [];
  selectedClass = selectedQuiz = null;
  dashboard.hidden = true;
  el("signedIn").hidden = true;
  el("sessionPanel").hidden = false;
  el("sessionStatus").textContent = message;
  window.QUIZ_MANAGER?.disconnect();
  clearRegister();
}

function trackExpiry(session) {
  expiresAt = session.expires_at * 1000;
  clearTimeout(expiryTimer);
  expiryTimer = setTimeout(
    () => {
      if (locked || leaving) return;
      clearRegister("Pupil names cleared because the session expired.");
      revalidate();
    },
    Math.max(0, expiresAt - Date.now()),
  );
}

async function revalidate() {
  if (locked || leaving) return;
  if (sessionBoundary.recovering()) {
    lockResults("Complete password recovery on the sign-in page.");
    return;
  }
  const generation = ++sessionGeneration;
  checking = true;
  // Drop previous result rows before querying fresh allocations and registers.
  ++resultsGeneration;
  classCodes = liveRows = [];
  loading = true;
  render();
  try {
    const { data: before, error: sessionError } = await client.auth.getSession();
    if (generation !== sessionGeneration) return;
    const session = before?.session;
    if (
      sessionError ||
      !session?.user ||
      !session.expires_at ||
      Date.now() >= session.expires_at * 1000
    )
      throw new Error();
    if (identity && identity !== session.user.id) throw new Error();
    const { data: verified, error: userError } = await client.auth.getUser();
    if (generation !== sessionGeneration) return;
    if (userError || verified?.user?.id !== session.user.id) throw new Error();
    const approval = await client.rpc("is_history_teacher");
    if (generation !== sessionGeneration) return;
    if (approval.error || approval.data !== true) throw new Error();
    // RLS continues to govern both queries. No CSV fields participate in requests.
    const [classResult, quizResult, managed, allocations] = await Promise.all([
      client.from("history_classes").select("id,class_name,year_group").order("class_name"),
      client
        .from("history_quizzes")
        .select("id,quiz_title,year_group,topic,week_number,total_questions,pass_mark")
        .eq("is_published", true)
        .order("week_number"),
      client.from("quiz_manager_quizzes").select("id,runtime_quiz_id"),
      client.from("quiz_manager_allocations").select("quiz_id,class_id"),
    ]);
    const { data: after, error: afterError } = await client.auth.getSession();
    if (generation !== sessionGeneration) return;
    if (
      afterError ||
      after?.session?.user?.id !== session.user.id ||
      Date.now() >= after.session.expires_at * 1000 ||
      sessionBoundary.recovering()
    )
      throw new Error();
    if (classResult.error || quizResult.error) throw new Error();

    identity = session.user.id;
    observedIdentity = identity;
    trackExpiry(after.session);
    approved = true;
    classes = classResult.data || [];
    quizzes = quizResult.data || [];
    if (managed.error || allocations.error) window.QUIZ_MANAGER?.disconnect();
    else {
      window.QUIZ_MANAGER?.connect(client, identity);
      quizzes = quizzes.map((quiz) => {
        const match = managed.data.find((item) => item.runtime_quiz_id === quiz.id);
        return match
          ? {
              ...quiz,
              class_ids: allocations.data
                .filter((item) => item.quiz_id === match.id)
                .map((item) => item.class_id),
            }
          : quiz;
      });
    }
    if (!classes.some((item) => String(item.year_group) === year) && classes.length)
      year = String(classes[0].year_group);
    syncYear();
    updateSelectors();
    el("signedInEmail").textContent = verified.user.email || "Approved teacher";
    el("sessionPanel").hidden = true;
    dashboard.hidden = false;
    el("signedIn").hidden = false;
    checking = false;
    await loadResults();
  } catch {
    if (generation === sessionGeneration)
      lockResults("Teacher access could not be verified. Please sign in again.");
  }
}

el("returnToSignIn").href = loginPath + "?signin=1";
async function signOut() {
  if (leaving) return;
  if (approved && window.QUIZ_MANAGER && !window.QUIZ_MANAGER.canLeave()) return;
  leaving = true;
  lockResults("Signing out…");
  el("returnToSignIn").hidden = true;
  el("retrySignOut").hidden = true;
  try {
    const { error } = await client.auth.signOut();
    if (error) throw error;
    location.replace(loginPath);
  } catch {
    el("sessionStatus").textContent = "Sign out could not be confirmed. Reconnect and retry.";
    el("retrySignOut").hidden = false;
  } finally {
    leaving = false;
  }
}

el("signOut").addEventListener("click", signOut);
el("retrySignOut").addEventListener("click", signOut);
el("clearNames").addEventListener("click", () => clearRegister("Pupil names cleared."));
el("nameSort").addEventListener("change", render);
el("loadNames").addEventListener("click", () => el("registerFile").click());
el("registerFile").addEventListener("change", (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file || !approved || leaving || Date.now() >= expiresAt) return;
  clearRegister();
  if (!/\.csv$/i.test(file.name) || file.size > 1024 * 1024) {
    el("registerSummary").textContent = "Choose a UTF-8 CSV file up to 1 MB.";
    return;
  }
  const pending = new FileReader();
  reader = pending;
  const fail = () => {
    if (reader === pending)
      clearRegister(
        "Could not read the register. Use a UTF-8 CSV with pupil_code,pupil_name headers.",
      );
  };
  pending.addEventListener("error", fail);
  pending.addEventListener("load", () => {
    if (reader !== pending || !approved || leaving || Date.now() >= expiresAt) return;
    try {
      register = parse(pending.result);
      reader = null;
      render();
    } catch {
      fail();
    }
  });
  el("registerSummary").textContent = "Reading register…";
  render();
  pending.readAsArrayBuffer(file);
});

for (const button of yearButtons) {
  button.addEventListener("click", () => {
    if (!approved || checking) return;
    year = button.dataset.year;
    syncYear();
    updateSelectors();
    loadResults();
  });
}
classSelect.addEventListener("change", () => {
  if (!approved || checking) return;
  updateSelectors();
  loadResults();
});
weekSelect.addEventListener("change", () => {
  if (!approved || checking) return;
  selectedQuiz = quizzes.find((quiz) => quiz.id === weekSelect.value) || null;
  loadResults();
});
document.addEventListener("quiz-published", revalidate);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) render();
  else {
    if (expiresAt && Date.now() >= expiresAt) clearRegister();
    revalidate();
  }
});
window.addEventListener("pagehide", () => {
  ++sessionGeneration;
  ++resultsGeneration;
  clearTimeout(expiryTimer);
  clearRegister();
});
document.addEventListener("resume", () => {
  if (!document.hidden && !checking) {
    if (expiresAt && Date.now() >= expiresAt) clearRegister();
    revalidate();
  }
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) revalidate();
});
window.addEventListener("storage", (event) => {
  if (event.key === sessionBoundary.recoveryKey && sessionBoundary.recovering())
    lockResults("Complete password recovery on the sign-in page.");
});
window.addEventListener("offline", () => {
  clearRegister("Pupil names cleared because the session could not be verified offline.");
});

if (!window.supabase || SUPABASE_URL !== TEST_PROJECT || location.search || location.hash) {
  lockResults("Open the dashboard from the teacher sign-in page.");
} else {
  client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { detectSessionInUrl: false, autoRefreshToken: true, persistSession: true },
  });
  client.auth.onAuthStateChange((event, session) => {
    if (leaving || locked) return;
    if (event === "PASSWORD_RECOVERY" || sessionBoundary.recovering()) {
      lockResults("Complete password recovery on the sign-in page.");
      return;
    }
    const userId = session?.user?.id || null;
    if (!userId || (observedIdentity && observedIdentity !== userId)) {
      lockResults("The teacher session changed. Please sign in again.");
      return;
    }
    observedIdentity = userId;
    if (event === "INITIAL_SESSION") setTimeout(revalidate, 0);
    else if (event === "TOKEN_REFRESHED" && identity === userId) {
      if (Date.now() >= expiresAt) clearRegister();
      trackExpiry(session);
    }
  });
}
