// Einstieg für neue Nutzer: Willkommen, Ziel und Erfahrung, Tagesziele, danach der erste Trainingsplan.
// Der Status liegt im synchronisierten Tagebuch (profile.onboardedAt), erscheint also pro Konto nur einmal.
const onboarding = (() => {
  const dialog = document.querySelector("#onboarding-dialog");
  const form = document.querySelector("#onboarding-form");
  const steps = [...dialog.querySelectorAll(".onboarding-step")];
  const dots = [...dialog.querySelectorAll(".onboarding-dots span")];
  const back = document.querySelector("#onboarding-back");
  const next = document.querySelector("#onboarding-next");
  const skip = document.querySelector("#onboarding-skip");
  const status = document.querySelector("#onboarding-status");
  const stepsInput = form.elements.steps;
  const stepsOutput = document.querySelector("#onboarding-steps-value");
  const calorieHint = document.querySelector("#onboarding-calorie-hint");
  const defaultHint = calorieHint.textContent;
  const number = new Intl.NumberFormat("de-DE");
  const nextLabels = ["Los geht's", "Weiter", "Speichern"];
  let index = 0;
  let accountId = null;
  let checked = null;

  function show(target) {
    index = Math.max(0, Math.min(steps.length - 1, target));
    steps.forEach((step, position) => { step.hidden = position !== index; });
    dots.forEach((dot, position) => dot.classList.toggle("is-active", position <= index));
    const finished = steps[index].dataset.step === "done";
    back.hidden = index === 0 || finished;
    next.hidden = finished;
    skip.hidden = finished;
    next.textContent = nextLabels[index] ?? "Weiter";
    status.textContent = "";
    dialog.scrollTop = 0;
    steps[index].querySelector("h2")?.focus({ preventScroll: true });
  }

  function renderSteps() {
    stepsOutput.textContent = number.format(stepsInput.valueAsNumber);
  }

  function renderGoal() {
    calorieHint.textContent = form.elements.goal.value === "lose"
      ? "Zum Abnehmen liegt das Ziel meist etwa 300–500 kcal unter deinem Bedarf. Der Wert hier ist nur ein Startpunkt."
      : defaultHint;
  }

  function complete(values) {
    return dailyTracking.completeOnboarding(values, status);
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const step = steps[index].dataset.step;
    if (step === "targets") {
      const calories = form.elements.calories;
      if (!calories.reportValidity()) return;
      const saved = complete({
        goal: form.elements.goal.value,
        level: form.elements.level.value,
        steps: stepsInput.valueAsNumber,
        calories: calories.valueAsNumber,
      });
      if (!saved) return;
    }
    show(index + 1);
  });
  back.addEventListener("click", () => show(index - 1));
  skip.addEventListener("click", () => { if (complete({})) close(); });
  stepsInput.addEventListener("input", renderSteps);
  form.addEventListener("change", (event) => { if (event.target.name === "goal") renderGoal(); });

  dialog.querySelectorAll("[data-finish]").forEach((button) => button.addEventListener("click", () => {
    const target = button.dataset.finish;
    close();
    if (target === "plan") {
      const settings = document.querySelector("#plan-settings");
      const goal = form.elements.goal.value === "lose" ? "fitness" : form.elements.goal.value;
      if ([...settings.elements.goal.options].some((option) => option.value === goal)) settings.elements.goal.value = goal;
      if ([...settings.elements.level.options].some((option) => option.value === form.elements.level.value)) {
        settings.elements.level.value = form.elements.level.value;
      }
      location.hash = "#trainingsplan";
      requestAnimationFrame(() => {
        const open = document.querySelector("#plan-settings-open");
        if (!open.disabled) open.click();
      });
    } else if (target === "garmin") {
      location.hash = "#cardio";
      requestAnimationFrame(() => {
        const setup = document.querySelector("#garmin-setup");
        if (setup) { setup.open = true; setup.scrollIntoView({ block: "start", behavior: "smooth" }); }
      });
    } else {
      location.hash = "#home";
    }
  }));

  async function maybeStart(id, { hasPlans = false } = {}) {
    if (!id || checked === id) return;
    checked = accountId = id;
    // Erst den Stand vom Server abwarten, sonst sähe ein bekanntes Konto auf einem neuen Gerät das Onboarding.
    await accountSync.ready();
    if (accountId !== id) return;
    const state = dailyTracking.getOnboardingState();
    if (state.done) return;
    if (hasPlans || state.hasEntries || strengthDashboard.getTrainingDates().length) {
      complete({});
      return;
    }
    if (document.querySelector("dialog[open]")) return;
    form.reset();
    if (Number.isFinite(state.goals.steps)) stepsInput.value = state.goals.steps;
    if (Number.isFinite(state.goals.calories)) form.elements.calories.value = state.goals.calories;
    renderSteps();
    renderGoal();
    dialog.showModal();
    show(0);
  }

  document.querySelector("#onboarding-reopen").addEventListener("click", () => {
    document.querySelector("#account-dialog").close();
    onboarding.open();
  });

  return {
    maybeStart,
    close() {
      accountId = checked = null;
      close();
    },
    // Zum erneuten Ansehen, etwa aus den Kontoeinstellungen.
    open() {
      form.reset();
      renderSteps();
      renderGoal();
      dialog.showModal();
      show(0);
    },
  };
})();
