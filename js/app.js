/* Meu Controle - inicialização, navegação e folha de nova despesa. */
(function () {
  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.from((root || document).querySelectorAll(sel)); };
  const HISTORY_MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  let historyYear = new Date().getFullYear();
  let historyMonth = null;
  let editingId = null;
  let monthRolloverTimer = null;
  let reportYear = new Date().getFullYear();
  let reportMonth = "all";
  let reportCategory = "all";

  /* ---------- Navegação entre telas ---------- */

  function showScreen(name) {
    $$(".screen").forEach(function (s) {
      s.classList.toggle("is-active", s.dataset.screen === name);
    });
    $("#fab-add").hidden = name !== "despesas" && name !== "contas";
    if (name === "historico") renderHistory();
    if (name === "relatorios") renderReports();
    $$(".tab").forEach(function (t) {
      const active = t.dataset.tab === name;
      t.classList.toggle("is-active", active);
      if (active) t.setAttribute("aria-current", "page");
      else t.removeAttribute("aria-current");
    });
    const active = $('.screen[data-screen="' + name + '"]');
    if (active) active.scrollTop = 0;
  }

  function bindNavigation() {
    $$("[data-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () { showScreen(btn.dataset.tab); });
    });
    $$("[data-go]").forEach(function (btn) {
      btn.addEventListener("click", function () { showScreen(btn.dataset.go); });
    });
  }

  /* ---------- Folha de nova despesa ---------- */

  const sheet = $("#sheet-expense");
  const backdrop = $("#sheet-backdrop");
  const amountInput = $("#expense-amount");
  const dateInput = $("#expense-date");
  const categoryInput = $("#expense-category");
  const typeSelector = $("#expense-type");

  const paidField = $("#field-paid");
  const paidInput = $("#expense-paid");
  let sheetMode = "expense"; // "expense", "conta" ou "income"

  const MODE_LABELS = { expense: "Nova despesa", conta: "Nova conta fixa", income: "Meu salário" };
  const MODE_BUTTONS = { expense: "Salvar despesa", conta: "Salvar conta", income: "Salvar salário" };
  const MODE_PLACEHOLDERS = { expense: "Ex.: Almoço", conta: "Ex.: Energia", income: "Salário mensal" };

  function setTypeUI(mode) {
    sheetMode = mode;
    $$("#expense-type .segmented__btn").forEach(function (b) {
      b.classList.toggle("is-active", b.dataset.type === mode);
    });
    $("#sheet-title").textContent = MODE_LABELS[mode];
    saveBtn.textContent = MODE_BUTTONS[mode];
    nameInput.placeholder = MODE_PLACEHOLDERS[mode];
    paidField.hidden = mode !== "conta";
    $("#field-category").hidden = mode === "income";
    paidInput.checked = false;
  }

  function openSheet(mode, expense) {
    editingId = expense ? expense.id : null;
    setTypeUI(expense ? expense.type : mode || "expense");
    typeSelector.hidden = Boolean(expense);
    $("#sheet-title").textContent = expense ? "Editar movimentação" : MODE_LABELS[sheetMode];
    saveBtn.textContent = expense ? "Salvar alterações" : MODE_BUTTONS[sheetMode];
    amountInput.value = expense ? Utils.formatBRL(expense.amount) : "";
    nameInput.value = expense ? expense.name : "";
    categoryInput.value = expense ? expense.category || "Sem categoria" : "Outros";
    paidInput.checked = Boolean(expense && expense.paid);
    dateInput.value = expense ? dateToInputValue(expense.date) : dateToInputValue(new Date());
    refreshSaveState();
    backdrop.hidden = false;
    sheet.setAttribute("aria-hidden", "false");
    requestAnimationFrame(function () {
      backdrop.classList.add("is-open");
      sheet.classList.add("is-open");
    });
    setTimeout(function () { amountInput.focus(); }, 320);
  }

  function closeSheet() {
    backdrop.classList.remove("is-open");
    sheet.classList.remove("is-open");
    sheet.setAttribute("aria-hidden", "true");
    editingId = null;
    typeSelector.hidden = false;
    document.activeElement && document.activeElement.blur();
    setTimeout(function () { backdrop.hidden = true; }, 260);
  }

  function bindSheet() {
    $("#fab-add").addEventListener("click", function () {
      const activeScreen = $(".screen.is-active");
      const screenName = activeScreen && activeScreen.dataset.screen;
      openSheet(screenName === "contas" ? "conta" : "expense");
    });
    $$("#expense-type .segmented__btn").forEach(function (btn) {
      btn.addEventListener("click", function () { setTypeUI(btn.dataset.type); });
    });
    $("#sheet-close").addEventListener("click", closeSheet);
    backdrop.addEventListener("click", closeSheet);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && sheet.classList.contains("is-open")) closeSheet();
    });

    // Máscara de moeda: os dígitos digitados viram centavos.
    amountInput.addEventListener("input", function () {
      const value = Utils.parseBRL(amountInput.value);
      amountInput.value = value > 0 ? Utils.formatBRL(value) : "";
      refreshSaveState();
    });

    nameInput.addEventListener("input", refreshSaveState);
    dateInput.addEventListener("input", refreshSaveState);
    saveBtn.addEventListener("click", submitExpense);
  }

  /* ---------- Armazenamento ---------- */

  const STORAGE_KEY = "meucontrole.expenses";
  const RECURRING_KEY = "meucontrole.recurringBills";

  function loadExpenses() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const data = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data : [];
    } catch (e) {
      return [];
    }
  }

  function saveExpense(expense) {
    const list = loadExpenses();
    list.push(expense);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  function removeExpense(id) {
    const expenses = loadExpenses();
    const removed = expenses.find(function (expense) { return expense.id === id; });
    const list = expenses.filter(function (expense) { return expense.id !== id; });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    if (removed && removed.type === "conta" && removed.recurringId) {
      removeRecurringBill(removed.recurringId);
    }
  }

  function loadRecurringBills() {
    try {
      const raw = localStorage.getItem(RECURRING_KEY);
      const data = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data : [];
    } catch (e) {
      return [];
    }
  }

  function saveRecurringBill(bill) {
    const bills = loadRecurringBills();
    const index = bills.findIndex(function (item) { return String(item.id) === String(bill.id); });
    if (index < 0) bills.push(bill);
    else bills[index] = bill;
    localStorage.setItem(RECURRING_KEY, JSON.stringify(bills));
  }

  function removeRecurringBill(id) {
    const bills = loadRecurringBills().filter(function (bill) {
      return String(bill.id) !== String(id);
    });
    localStorage.setItem(RECURRING_KEY, JSON.stringify(bills));
  }

  function monthKey(date) {
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
  }

  function ensureRecurringAccounts() {
    const expenses = loadExpenses();
    const bills = loadRecurringBills();
    const billIds = new Set(bills.map(function (bill) { return String(bill.id); }));
    let expensesChanged = false;
    let billsChanged = false;

    const legacyAccounts = expenses.filter(function (expense) {
      return expense.type === "conta" && !expense.recurringId && expenseDate(expense);
    }).sort(function (a, b) {
      return expenseDate(a).getTime() - expenseDate(b).getTime();
    });
    const accountGroups = Object.create(null);
    legacyAccounts.forEach(function (expense) {
      const category = expense.category || "Sem categoria";
      const key = String(expense.name || "").trim().toLocaleLowerCase() + "|" + category.toLocaleLowerCase();
      const date = expenseDate(expense);
      const keyForMonth = monthKey(date);
      if (!accountGroups[key]) accountGroups[key] = [];
      let group = accountGroups[key].find(function (candidate) {
        return !candidate.months.has(keyForMonth);
      });
      if (!group) {
        group = { records: [], months: new Set() };
        accountGroups[key].push(group);
      }
      group.records.push(expense);
      group.months.add(keyForMonth);
    });

    Object.keys(accountGroups).forEach(function (key) {
      accountGroups[key].forEach(function (group) {
        const first = group.records[0];
        const latest = group.records[group.records.length - 1];
        const latestDate = expenseDate(latest);
        const recurrenceStart = latestDate.getTime() > Date.now() ? latestDate : new Date();
        const id = "bill-" + String(first.id);
        group.records.forEach(function (record) {
          record.recurringId = id;
        });
        expensesChanged = true;
        if (billIds.has(id)) return;
        bills.push({
          id: id,
          name: latest.name,
          amount: latest.amount,
          category: latest.category || "Sem categoria",
          day: latestDate.getDate(),
          startMonth: monthKey(recurrenceStart)
        });
        billIds.add(id);
        billsChanged = true;
      });
    });

    const now = new Date();
    const currentMonthIndex = now.getFullYear() * 12 + now.getMonth();
    bills.forEach(function (bill) {
      const startParts = String(bill.startMonth).split("-").map(Number);
      const startMonthIndex = startParts[0] * 12 + startParts[1] - 1;
      if (!startParts[0] || !startParts[1] || startMonthIndex > currentMonthIndex) return;
      for (let monthIndex = startMonthIndex; monthIndex <= currentMonthIndex; monthIndex += 1) {
        const year = Math.floor(monthIndex / 12);
        const month = monthIndex % 12;
        const monthDate = new Date(year, month, 1, 12);
        const alreadyExists = expenses.some(function (expense) {
          const date = expenseDate(expense);
          return expense.type === "conta" &&
            String(expense.recurringId) === String(bill.id) &&
            date &&
            date.getFullYear() === year &&
            date.getMonth() === month;
        });
        if (alreadyExists) continue;

        const day = Math.max(1, Number(bill.day) || 1);
        const lastDay = new Date(year, month + 1, 0).getDate();
        const dueDate = new Date(year, month, Math.min(day, lastDay), 12);
        expenses.push({
          id: "recurring-" + String(bill.id) + "-" + monthKey(monthDate),
          recurringId: bill.id,
          type: "conta",
          name: bill.name,
          amount: bill.amount,
          category: bill.category || "Sem categoria",
          paid: false,
          date: dueDate.toISOString()
        });
        expensesChanged = true;
      }
    });

    if (expensesChanged) localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
    if (billsChanged) localStorage.setItem(RECURRING_KEY, JSON.stringify(bills));
  }

  function getCurrentMonthExpenses(expenses) {
    const now = new Date();
    return (expenses || loadExpenses()).filter(function (expense) {
      const date = expenseDate(expense);
      return date && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
    });
  }

  function isCurrentMonth(date) {
    if (!date) return false;
    const now = new Date();
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }

  function updateRecurringBill(expense) {
    if (!expense.recurringId) return;
    const date = expenseDate(expense);
    if (!date) return;
    const bills = loadRecurringBills();
    const bill = bills.find(function (item) {
      return String(item.id) === String(expense.recurringId);
    });
    if (!bill) return;
    bill.name = expense.name;
    bill.amount = expense.amount;
    bill.category = expense.category || "Sem categoria";
    bill.day = date.getDate();
    localStorage.setItem(RECURRING_KEY, JSON.stringify(bills));
  }

  function dateToInputValue(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.getFullYear() + "-" +
      String(date.getMonth() + 1).padStart(2, "0") + "-" +
      String(date.getDate()).padStart(2, "0");
  }

  function inputValueToDate(value) {
    const parts = value.split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2], 12).toISOString();
  }

  function expenseDate(expense) {
    const date = new Date(expense.date);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  /* ---------- Validação da folha ---------- */

  const nameInput = $("#expense-name");
  const saveBtn = $("#expense-save");

  function refreshSaveState() {
    const amount = Utils.parseBRL(amountInput.value);
    const name = nameInput.value.trim();
    saveBtn.disabled = !(amount > 0 && name && dateInput.value);
  }

  function submitExpense() {
    if (saveBtn.disabled) return;
    const isEditing = editingId !== null;
    const isIncome = sheetMode === "income";
    const amount = Utils.parseBRL(amountInput.value);
    const name = nameInput.value.trim() || (isIncome ? "Salário" : "");
    const expense = {
      id: isEditing ? editingId : Date.now(),
      type: sheetMode,
      name: name,
      amount: amount,
      paid: sheetMode === "conta" ? paidInput.checked : false,
      date: inputValueToDate(dateInput.value)
    };
    if (!isIncome) expense.category = categoryInput.value || "Sem categoria";
    if (isEditing) {
      const list = loadExpenses();
      const index = list.findIndex(function (item) { return String(item.id) === String(editingId); });
      if (index < 0) {
        Utils.toast("Esta movimentação não foi encontrada.");
        closeSheet();
        return;
      }
      const previousExpense = list[index];
      const updateRecurring = previousExpense.type === "conta" &&
        isCurrentMonth(expenseDate(previousExpense)) &&
        isCurrentMonth(expenseDate(expense));
      list[index] = Object.assign({}, list[index], expense);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      if (updateRecurring) updateRecurringBill(list[index]);
      const updatedDate = new Date(expense.date);
      historyYear = updatedDate.getFullYear();
      historyMonth = updatedDate.getMonth();
    } else {
      if (sheetMode === "conta") {
        const accountDate = expenseDate(expense);
        expense.recurringId = "bill-" + String(expense.id);
        saveRecurringBill({
          id: expense.recurringId,
          name: expense.name,
          amount: expense.amount,
          category: expense.category,
          day: accountDate.getDate(),
          startMonth: monthKey(accountDate)
        });
      }
      saveExpense(expense);
    }
    const savedMode = sheetMode;
    amountInput.value = "";
    nameInput.value = "";
    refreshSaveState();
    closeSheet();
    renderAll();
    if (!isEditing && savedMode !== "conta") showScreen("inicio");
    Utils.toast(isEditing
      ? "Movimentação atualizada."
      : savedMode === "conta"
        ? "Conta salva e será repetida mensalmente."
        : MODE_BUTTONS[savedMode].replace("Salvar", "") + " salva!");
  }

  /* ---------- Início ---------- */

  function renderHome(monthExpenses) {
    $("#month-label").textContent = Utils.monthLabel(new Date());

    const expenses = monthExpenses || getCurrentMonthExpenses();
    const settings = loadSettings();
    let income = 0, totalSpent = 0, paid = 0, pending = 0;
    expenses.forEach(function (e) {
      if (e.type === "income") income += e.amount;
      else {
        totalSpent += e.amount;
        if (e.paid) paid += e.amount;
        else pending += e.amount;
      }
    });

    const totalIncome = income || settings.salary || 0;
    $("#hero-available").textContent = Utils.formatBRL(totalIncome - totalSpent);
    $("#sum-income").textContent = Utils.formatBRL(totalIncome);
    $("#sum-expenses").textContent = Utils.formatBRL(totalSpent);
    $("#sum-paid").textContent = Utils.formatBRL(paid);
    $("#sum-pending").textContent = Utils.formatBRL(pending);
    $("#home-empty").hidden = expenses.length > 0;

    const limit = settings.limit || 0;
    const budget = totalIncome > 0 && limit > 0 ? Math.min(totalIncome, limit) : totalIncome || limit;
    const limitStartsAt = totalIncome > 0 && limit > 0 ? Math.max(0, totalIncome - budget) : 0;
    const affectedLimit = budget > 0 ? Math.max(0, totalSpent - limitStartsAt) : 0;
    const pct = budget > 0 ? Math.round((affectedLimit / budget) * 100) : 0;
    $("#budget-bar").style.width = Math.min(100, pct) + "%";
    $("#budget-bar").className = "progress__bar " + (pct >= 90 ? "is-danger" : pct >= 70 ? "is-warn" : "is-ok");
    $("#budget-bar").closest(".progress").setAttribute("aria-valuenow", Math.min(100, pct));
    $("#budget-bar").closest(".progress").setAttribute("aria-valuetext", pct + "% do limite de gastos utilizado");
    $("#budget-used").textContent = budget > 0 ? pct + "% do limite usado" : "Sem limite definido";
    $("#budget-limit").textContent = budget > 0 ? "Limite: " + Utils.formatBRL(budget) : "Limite não definido";
    $("#budget-remaining").textContent = budget > 0
      ? affectedLimit > budget
        ? "Acima em " + Utils.formatBRL(affectedLimit - budget)
        : "Restam " + Utils.formatBRL(budget - affectedLimit)
      : "";
  }

  /* ---------- Listas com remoção ---------- */

  function renderList(containerId, emptyId, items) {
    const container = $("#" + containerId);
    const empty = $("#" + emptyId);
    if (!container || !empty) return;
    container.innerHTML = "";
    empty.hidden = items.length > 0;
    items.forEach(function (e) {
      const item = document.createElement("div");
      item.className = "list__item";
      item.innerHTML =
        '<div class="list__info">' +
        '<p class="list__name"></p>' +
        '<p class="list__date"></p>' +
        '</div>' +
        '<span class="list__amount"></span>' +
        '<button class="icon-btn list__remove" type="button" aria-label="Remover">' +
        Icons.svg("trash") + '</button>';
      item.querySelector(".list__name").textContent = e.name;
      item.querySelector(".list__date").textContent = new Date(e.date).toLocaleDateString("pt-BR");
      item.querySelector(".list__amount").textContent = Utils.formatBRL(e.amount);
      if (e.type !== "income") {
        item.classList.add(e.paid ? "is-paid" : "is-pending");
        const status = document.createElement("button");
        status.type = "button";
        status.className = "list__status";
        status.textContent = e.paid ? "Paga" : "Pagar";
        status.addEventListener("click", function () {
          const list = loadExpenses();
          const target = list.find(function (x) { return x.id === e.id; });
          if (target) target.paid = !target.paid;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
          renderAll();
          Utils.toast(target && target.paid ? '"' + e.name + '" marcada como paga.' : '"' + e.name + '" voltou para pendente.');
        });
        item.insertBefore(status, item.querySelector(".list__remove"));
      }
      item.querySelector(".list__remove").addEventListener("click", function () {
        item.classList.add("is-removing");
        setTimeout(function () {
          removeExpense(e.id);
          renderAll();
          Utils.toast(e.type === "conta"
            ? '"' + e.name + '" removida e não será repetida. Os registros anteriores continuam no Histórico.'
            : '"' + e.name + '" removido.');
        }, 180);
      });
      container.appendChild(item);
    });
  }

  function appendHistoryStat(container, label, amount, kind) {
    const stat = document.createElement("div");
    stat.className = "history-stat" + (kind ? " history-stat--" + kind : "");
    const statLabel = document.createElement("span");
    statLabel.className = "history-stat__label";
    statLabel.textContent = label;
    const statValue = document.createElement("strong");
    statValue.className = "history-stat__value";
    statValue.textContent = Utils.formatBRL(amount);
    stat.appendChild(statLabel);
    stat.appendChild(statValue);
    container.appendChild(stat);
  }

  function renderHistorySummary(containerId, income, expenses, balanceLabel) {
    const container = $("#" + containerId);
    container.innerHTML = "";
    appendHistoryStat(container, "Receitas", income, "income");
    appendHistoryStat(container, "Despesas", expenses, "expense");
    appendHistoryStat(container, balanceLabel, income - expenses, income >= expenses ? "income" : "expense");
  }

  function renderHistory() {
    const allExpenses = loadExpenses();
    const availableYears = new Set([new Date().getFullYear()]);
    allExpenses.forEach(function (expense) {
      const date = expenseDate(expense);
      if (date) availableYears.add(date.getFullYear());
    });

    if (!availableYears.has(historyYear)) historyYear = new Date().getFullYear();
    const yearSelect = $("#history-year");
    yearSelect.innerHTML = "";
    Array.from(availableYears).sort(function (a, b) { return b - a; }).forEach(function (year) {
      const option = document.createElement("option");
      option.value = String(year);
      option.textContent = String(year);
      yearSelect.appendChild(option);
    });
    yearSelect.value = String(historyYear);

    const yearExpenses = allExpenses.filter(function (expense) {
      const date = expenseDate(expense);
      return date && date.getFullYear() === historyYear;
    });
    const annualIncome = yearExpenses.reduce(function (sum, expense) {
      return sum + (expense.type === "income" ? expense.amount : 0);
    }, 0);
    const annualExpenses = yearExpenses.reduce(function (sum, expense) {
      return sum + (expense.type === "income" ? 0 : expense.amount);
    }, 0);
    renderHistorySummary("history-annual-summary", annualIncome, annualExpenses, "Saldo acumulado");

    const overview = $("#history-overview");
    const detail = $("#history-detail");
    overview.hidden = historyMonth !== null;
    detail.hidden = historyMonth === null;
    if (historyMonth === null) {
      const months = $("#history-months");
      months.innerHTML = "";
      HISTORY_MONTHS.forEach(function (monthName, monthIndex) {
        const monthExpenses = yearExpenses.filter(function (expense) {
          const date = expenseDate(expense);
          return date && date.getMonth() === monthIndex;
        });
        const spent = monthExpenses.reduce(function (sum, expense) {
          return sum + (expense.type === "income" ? 0 : expense.amount);
        }, 0);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "history-month";
        button.dataset.historyMonth = String(monthIndex);
        button.setAttribute("aria-label", monthName + " de " + historyYear + ", total gasto " + Utils.formatBRL(spent));
        const title = document.createElement("strong");
        title.className = "history-month__name";
        title.textContent = monthName;
        const total = document.createElement("span");
        total.className = "history-month__total";
        total.textContent = Utils.formatBRL(spent);
        const count = document.createElement("span");
        count.className = "history-month__count";
        count.textContent = monthExpenses.length + (monthExpenses.length === 1 ? " movimentação" : " movimentações");
        button.appendChild(title);
        button.appendChild(total);
        button.appendChild(count);
        months.appendChild(button);
      });
    } else {
      renderHistoryMonth(yearExpenses);
    }
  }

  function renderHistoryMonth(yearExpenses) {
    const monthName = HISTORY_MONTHS[historyMonth];
    $("#history-month-title").textContent = monthName + " de " + historyYear;
    const monthExpenses = yearExpenses.filter(function (expense) {
      const date = expenseDate(expense);
      return date && date.getMonth() === historyMonth;
    });
    const income = monthExpenses.reduce(function (sum, expense) {
      return sum + (expense.type === "income" ? expense.amount : 0);
    }, 0);
    const expensesTotal = monthExpenses.reduce(function (sum, expense) {
      return sum + (expense.type === "income" ? 0 : expense.amount);
    }, 0);
    renderHistorySummary("history-month-summary", income, expensesTotal, "Saldo final");

    const categoryTotals = {};
    monthExpenses.forEach(function (expense) {
      if (expense.type === "income") return;
      const category = expense.category || "Sem categoria";
      categoryTotals[category] = (categoryTotals[category] || 0) + expense.amount;
    });
    const categories = $("#history-categories");
    categories.innerHTML = "";
    Object.keys(categoryTotals).sort(function (a, b) {
      return categoryTotals[b] - categoryTotals[a];
    }).forEach(function (category) {
      const row = document.createElement("div");
      row.className = "history-category";
      const name = document.createElement("span");
      name.className = "history-category__name";
      name.textContent = category;
      const amount = document.createElement("strong");
      amount.className = "history-category__amount";
      amount.textContent = Utils.formatBRL(categoryTotals[category]);
      row.appendChild(name);
      row.appendChild(amount);
      categories.appendChild(row);
    });
    $("#history-categories-empty").hidden = Object.keys(categoryTotals).length > 0;

    const movements = $("#history-movements");
    movements.innerHTML = "";
    monthExpenses.sort(function (a, b) {
      return expenseDate(b).getTime() - expenseDate(a).getTime();
    }).forEach(function (expense) {
      const row = document.createElement("div");
      row.className = "history-movement";
      const info = document.createElement("div");
      info.className = "history-movement__info";
      const name = document.createElement("strong");
      name.className = "history-movement__name";
      name.textContent = expense.name;
      const metadata = document.createElement("span");
      metadata.className = "history-movement__meta";
      const typeLabel = expense.type === "income" ? "Receita" : expense.type === "conta" ? "Conta fixa" : "Despesa";
      const details = [typeLabel, expenseDate(expense).toLocaleDateString("pt-BR")];
      if (expense.type !== "income") details.push(expense.category || "Sem categoria");
      if (expense.type === "conta") details.push(expense.paid ? "Paga" : "Pendente");
      metadata.textContent = details.join(" · ");
      info.appendChild(name);
      info.appendChild(metadata);

      const amount = document.createElement("strong");
      amount.className = "history-movement__amount " + (expense.type === "income" ? "is-income" : "is-expense");
      amount.textContent = (expense.type === "income" ? "+" : "−") + Utils.formatBRL(expense.amount);
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "history-movement__edit";
      edit.dataset.editExpense = String(expense.id);
      edit.setAttribute("aria-label", "Editar " + expense.name);
      edit.innerHTML = Icons.svg("edit");

      row.appendChild(info);
      row.appendChild(amount);
      row.appendChild(edit);
      movements.appendChild(row);
    });
    $("#history-movements-empty").hidden = monthExpenses.length > 0;
  }

  function bindHistory() {
    $("#history-year").addEventListener("change", function () {
      historyYear = Number(this.value);
      historyMonth = null;
      renderHistory();
    });
    $("#history-months").addEventListener("click", function (event) {
      const button = event.target.closest("[data-history-month]");
      if (!button) return;
      historyMonth = Number(button.dataset.historyMonth);
      renderHistory();
    });
    $("#history-back").addEventListener("click", function () {
      historyMonth = null;
      renderHistory();
    });
    $("#history-movements").addEventListener("click", function (event) {
      const button = event.target.closest("[data-edit-expense]");
      if (!button) return;
      const expense = loadExpenses().find(function (item) {
        return String(item.id) === button.dataset.editExpense;
      });
      if (!expense) {
        Utils.toast("Esta movimentação não foi encontrada.");
        return;
      }
      openSheet(expense.type, expense);
    });
  }

  const SVG_NS = "http://www.w3.org/2000/svg";

  function reportSvgNode(tag, attributes, text) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.keys(attributes || {}).forEach(function (name) {
      node.setAttribute(name, attributes[name]);
    });
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function createReportSvg(height, label) {
    const svg = reportSvgNode("svg", {
      viewBox: "0 0 400 " + height,
      role: "img",
      "aria-label": label,
      class: "report-svg"
    });
    return svg;
  }

  function reportExpenseCategory(expense) {
    return expense.category || "Sem categoria";
  }

  function matchesReportCategory(expense) {
    return reportCategory === "all" || reportExpenseCategory(expense) === reportCategory;
  }

  function appendReportStat(container, label, amount, kind) {
    const stat = document.createElement("div");
    stat.className = "report-stat" + (kind ? " report-stat--" + kind : "");
    const statLabel = document.createElement("span");
    statLabel.className = "report-stat__label";
    statLabel.textContent = label;
    const statValue = document.createElement("strong");
    statValue.className = "report-stat__value";
    statValue.textContent = Utils.formatBRL(amount);
    stat.appendChild(statLabel);
    stat.appendChild(statValue);
    container.appendChild(stat);
  }

  function renderReportCategoryChart(expenses) {
    const chart = $("#report-category-chart");
    chart.innerHTML = "";
    const totals = {};
    expenses.forEach(function (expense) {
      const category = reportExpenseCategory(expense);
      totals[category] = (totals[category] || 0) + expense.amount;
    });
    const categories = Object.keys(totals).sort(function (a, b) { return totals[b] - totals[a]; });
    $("#report-category-empty").hidden = categories.length > 0;
    if (!categories.length) return;

    const height = categories.length * 36 + 12;
    const svg = createReportSvg(height, "Despesas por categoria: " + categories.map(function (category) {
      return category + " " + Utils.formatBRL(totals[category]);
    }).join(", "));
    const max = Math.max.apply(null, categories.map(function (category) { return totals[category]; })) || 1;
    categories.forEach(function (category, index) {
      const y = 8 + index * 36;
      const width = Math.max(2, (totals[category] / max) * 170);
      svg.appendChild(reportSvgNode("text", {
        x: 2, y: y + 13, fill: "#555B66", "font-size": 12
      }, category));
      svg.appendChild(reportSvgNode("rect", {
        x: 132, y: y + 1, width: 170, height: 15, rx: 7, fill: "#E5E5EA"
      }));
      const bar = reportSvgNode("rect", {
        x: 132, y: y + 1, width: width, height: 15, rx: 7, fill: "#0A84FF"
      });
      bar.appendChild(reportSvgNode("title", {}, category + ": " + Utils.formatBRL(totals[category])));
      svg.appendChild(bar);
      svg.appendChild(reportSvgNode("text", {
        x: 398, y: y + 13, fill: "#1C1C1E", "font-size": 11, "text-anchor": "end"
      }, Utils.formatBRL(totals[category])));
    });
    chart.appendChild(svg);
  }

  function getReportMonthData(yearExpenses) {
    const shortMonths = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
    return HISTORY_MONTHS.map(function (name, month) {
      const records = yearExpenses.filter(function (expense) {
        const date = expenseDate(expense);
        return expense.type !== "income" && date && date.getMonth() === month && matchesReportCategory(expense);
      });
      return {
        name: name,
        shortName: shortMonths[month],
        amount: records.reduce(function (sum, expense) { return sum + expense.amount; }, 0),
        count: records.length,
        month: month
      };
    });
  }

  function renderReportMonthHighlights(monthData) {
    const highlights = $("#report-month-highlights");
    highlights.innerHTML = "";
    if (!monthData.some(function (item) { return item.count > 0; })) {
      const empty = document.createElement("p");
      empty.className = "report-empty";
      empty.textContent = "Sem despesas registradas para comparar.";
      highlights.appendChild(empty);
      return;
    }

    const highest = monthData.reduce(function (result, item) {
      return item.amount > result.amount ? item : result;
    });
    const lowest = monthData.reduce(function (result, item) {
      return item.amount < result.amount ? item : result;
    });
    [ { label: "Maior total gasto", value: highest }, { label: "Menor total gasto", value: lowest } ].forEach(function (highlight) {
      const card = document.createElement("div");
      card.className = "report-highlight";
      const label = document.createElement("span");
      label.className = "report-highlight__label";
      label.textContent = highlight.label;
      const month = document.createElement("strong");
      month.className = "report-highlight__month";
      month.textContent = highlight.value.name;
      const amount = document.createElement("span");
      amount.className = "report-highlight__amount";
      amount.textContent = Utils.formatBRL(highlight.value.amount);
      const count = document.createElement("span");
      count.className = "report-highlight__count";
      count.textContent = highlight.value.count + (highlight.value.count === 1 ? " despesa" : " despesas");
      card.appendChild(label);
      card.appendChild(month);
      card.appendChild(amount);
      card.appendChild(count);
      highlights.appendChild(card);
    });
  }

  function renderReportMonthChart(monthData) {
    const chart = $("#report-month-chart");
    chart.innerHTML = "";
    const svg = createReportSvg(190, "Comparativo mensal de despesas em " + reportYear + ": " +
      monthData.map(function (item) { return item.name + " " + Utils.formatBRL(item.amount); }).join(", "));
    const max = Math.max.apply(null, monthData.map(function (item) { return item.amount; })) || 1;
    const baseY = 150;
    const chartHeight = 120;
    [0, 1, 2, 3].forEach(function (line) {
      const y = baseY - line * 40;
      svg.appendChild(reportSvgNode("line", {
        x1: 18, y1: y, x2: 390, y2: y, stroke: "#E5E5EA", "stroke-width": 1
      }));
    });
    monthData.forEach(function (item, index) {
      const x = 20 + index * 31;
      const barHeight = item.amount > 0 ? Math.max(2, (item.amount / max) * chartHeight) : 1;
      const bar = reportSvgNode("rect", {
        x: x + 5, y: baseY - barHeight, width: 18, height: barHeight, rx: 4,
        fill: String(item.month) === reportMonth ? "#F5A623" : "#0A84FF"
      });
      bar.appendChild(reportSvgNode("title", {},
        item.name + ": " + Utils.formatBRL(item.amount) + " (" + item.count + " despesas)"));
      svg.appendChild(bar);
      svg.appendChild(reportSvgNode("text", {
        x: x + 14, y: 174, fill: "#6B7280", "font-size": 9, "text-anchor": "middle"
      }, item.shortName));
    });
    chart.appendChild(svg);
  }

  function renderReportTrend(monthData) {
    const chart = $("#report-trend-chart");
    chart.innerHTML = "";
    const hasExpenses = monthData.some(function (item) { return item.count > 0; });
    $("#report-trend-empty").hidden = hasExpenses;
    if (!hasExpenses) return;

    const svg = createReportSvg(190, "Evolução mensal de despesas em " + reportYear + ": " +
      monthData.map(function (item) { return item.name + " " + Utils.formatBRL(item.amount); }).join(", "));
    const max = Math.max.apply(null, monthData.map(function (item) { return item.amount; })) || 1;
    const left = 20;
    const top = 18;
    const bottom = 148;
    const chartHeight = bottom - top;
    [0, 1, 2, 3].forEach(function (line) {
      const y = bottom - line * (chartHeight / 3);
      svg.appendChild(reportSvgNode("line", {
        x1: 14, y1: y, x2: 390, y2: y, stroke: "#E5E5EA", "stroke-width": 1
      }));
    });
    const points = monthData.map(function (item, index) {
      const x = left + index * 32;
      const y = bottom - (item.amount / max) * chartHeight;
      return { x: x, y: y, item: item };
    });
    svg.appendChild(reportSvgNode("polyline", {
      points: points.map(function (point) { return point.x + "," + point.y; }).join(" "),
      fill: "none", stroke: "#30C463", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round"
    }));
    points.forEach(function (point) {
      const circle = reportSvgNode("circle", {
        cx: point.x, cy: point.y, r: 3.5,
        fill: String(point.item.month) === reportMonth ? "#F5A623" : "#30C463"
      });
      circle.appendChild(reportSvgNode("title", {},
        point.item.name + ": " + Utils.formatBRL(point.item.amount) + " (" + point.item.count + " despesas)"));
      svg.appendChild(circle);
      svg.appendChild(reportSvgNode("text", {
        x: point.x, y: 174, fill: "#6B7280", "font-size": 9, "text-anchor": "middle"
      }, point.item.shortName));
    });
    chart.appendChild(svg);
  }

  function renderReports() {
    const expenses = loadExpenses();
    const years = new Set([new Date().getFullYear()]);
    const categories = new Set();
    expenses.forEach(function (expense) {
      const date = expenseDate(expense);
      if (date) years.add(date.getFullYear());
      if (expense.type !== "income") categories.add(reportExpenseCategory(expense));
    });
    if (!years.has(reportYear)) reportYear = new Date().getFullYear();

    const yearSelect = $("#report-year");
    yearSelect.innerHTML = "";
    Array.from(years).sort(function (a, b) { return b - a; }).forEach(function (year) {
      const option = document.createElement("option");
      option.value = String(year);
      option.textContent = String(year);
      yearSelect.appendChild(option);
    });
    yearSelect.value = String(reportYear);

    const categorySelect = $("#report-category");
    categorySelect.innerHTML = "";
    const allCategories = document.createElement("option");
    allCategories.value = "all";
    allCategories.textContent = "Todas as categorias";
    categorySelect.appendChild(allCategories);
    Array.from(categories).sort(function (a, b) { return a.localeCompare(b, "pt-BR"); }).forEach(function (category) {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      categorySelect.appendChild(option);
    });
    if (reportCategory !== "all" && !categories.has(reportCategory)) reportCategory = "all";
    categorySelect.value = reportCategory;
    $("#report-month").value = reportMonth;

    const yearExpenses = expenses.filter(function (expense) {
      const date = expenseDate(expense);
      return date && date.getFullYear() === reportYear;
    });
    const periodExpenses = yearExpenses.filter(function (expense) {
      const date = expenseDate(expense);
      return reportMonth === "all" || (date && date.getMonth() === Number(reportMonth));
    });
    const income = periodExpenses.reduce(function (sum, expense) {
      return sum + (expense.type === "income" ? expense.amount : 0);
    }, 0);
    const spending = periodExpenses.reduce(function (sum, expense) {
      return sum + (expense.type === "income" || !matchesReportCategory(expense) ? 0 : expense.amount);
    }, 0);
    const balance = income - spending;
    $("#report-summary-title").textContent = reportMonth === "all"
      ? "Resumo do ano " + reportYear
      : "Resumo de " + HISTORY_MONTHS[Number(reportMonth)] + " de " + reportYear;
    const summary = $("#report-summary");
    summary.innerHTML = "";
    appendReportStat(summary, "Receitas", income, "income");
    appendReportStat(summary, "Despesas", spending, "expense");
    appendReportStat(summary, "Saldo", balance, balance >= 0 ? "income" : "expense");
    appendReportStat(summary, balance >= 0 ? "Economizado" : "Déficit", Math.abs(balance), balance >= 0 ? "income" : "expense");

    const categoryExpenses = periodExpenses.filter(function (expense) {
      return expense.type !== "income" && matchesReportCategory(expense);
    });
    renderReportCategoryChart(categoryExpenses);
    const monthData = getReportMonthData(yearExpenses);
    renderReportMonthHighlights(monthData);
    renderReportMonthChart(monthData);
    renderReportTrend(monthData);

    const monthLabel = reportMonth === "all" ? "Todos os meses" : HISTORY_MONTHS[Number(reportMonth)];
    const categoryLabel = reportCategory === "all" ? "Todas as categorias" : reportCategory;
    $("#reports-print-meta").textContent = "Ano: " + reportYear + " · Mês: " + monthLabel + " · Categoria: " + categoryLabel;
  }

  function bindReports() {
    $("#report-year").addEventListener("change", function () {
      reportYear = Number(this.value);
      renderReports();
    });
    $("#report-month").addEventListener("change", function () {
      reportMonth = this.value;
      renderReports();
    });
    $("#report-category").addEventListener("change", function () {
      reportCategory = this.value;
      renderReports();
    });
    $("#reports-export").addEventListener("click", function () {
      window.print();
    });
  }

  function renderAll() {
    ensureRecurringAccounts();
    const expenses = getCurrentMonthExpenses();
    const despesas = expenses.filter(function (e) { return e.type === "expense"; });
    const contas = expenses.filter(function (e) { return e.type === "conta"; });
    renderList("despesas-list", "despesas-empty", despesas);
    renderList("contas-list", "contas-empty", contas);
    renderHome(expenses);
    renderHistory();
    renderReports();
  }

  /* ---------- Configurações ---------- */

  const SETTINGS_KEY = "meucontrole.settings";

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      const data = raw ? JSON.parse(raw) : {};
      return data && typeof data === "object" ? data : {};
    } catch (e) {
      return {};
    }
  }

  function bindSettings() {
    const salaryInput = $("#salary-amount");
    const limitInput = $("#budget-limit-input");
    const settings = loadSettings();
    if (settings.salary) salaryInput.value = Utils.formatBRL(settings.salary);
    if (settings.limit) limitInput.value = Utils.formatBRL(settings.limit);

    [salaryInput, limitInput].forEach(function (input) {
      input.addEventListener("input", function () {
        const value = Utils.parseBRL(input.value);
        input.value = value > 0 ? Utils.formatBRL(value) : "";
      });
    });

    $("#settings-save").addEventListener("click", function () {
      const salary = Utils.parseBRL(salaryInput.value);
      const limit = Utils.parseBRL(limitInput.value);
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ salary: salary, limit: limit }));
      renderHome();
      Utils.toast("Ajustes salvos!");
    });

    $("#clear-data").addEventListener("click", function () {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(RECURRING_KEY);
      localStorage.removeItem(SETTINGS_KEY);
      salaryInput.value = "";
      limitInput.value = "";
      renderAll();
      Utils.toast("Todos os dados foram apagados.");
    });
  }

  /* ---------- Start ---------- */

  function scheduleMonthRollover() {
    if (monthRolloverTimer !== null) clearTimeout(monthRolloverTimer);
    const now = new Date();
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 1);
    monthRolloverTimer = setTimeout(function () {
      renderAll();
      scheduleMonthRollover();
    }, Math.max(1000, nextMonth.getTime() - now.getTime()));
  }

  function init() {
    Icons.render();
    bindNavigation();
    bindSheet();
    bindHistory();
    bindReports();
    bindSettings();
    renderAll();
    scheduleMonthRollover();
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) {
        renderAll();
        scheduleMonthRollover();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
