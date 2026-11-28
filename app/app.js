'use strict';

/*
 * app.js — Ledgerly's application shell.
 *
 * One clear job: routing and rendering. A tiny hash router swaps four
 * views (Overview, Transactions, Budgets, Goals) into the page, keeps
 * the top nav, the segmented control and the phone tab bar in sync,
 * and wires every control to the data layer in data.js. Charts are
 * delegated to charts.js. All state changes are saved immediately.
 */

(() => {
  const { EXPENSE_CATEGORIES, INCOME_CATEGORIES, categoryById } = BudgetData;
  const { monthKeyOf, shiftMonth, monthLabel, fmtMoney } = BudgetData;

  let state = BudgetData.loadState();
  let selectedMonth = monthKeyOf(new Date());
  let editingGoalId = null;
  let flashTxId = null; // id of a just-added transaction, flashed once on render

  const viewRoot = document.getElementById('view');

  const save = () => BudgetData.saveState(state);

  const esc = (text) => String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

  /* ---- Derived numbers ------------------------------------------------- */

  const txInMonth = (key) => state.transactions.filter((t) => t.date.startsWith(key));

  const sumBy = (list, type, category) => list
    .filter((t) => t.type === type && (category === undefined || t.category === category))
    .reduce((sum, t) => sum + t.amount, 0);

  const monthTotals = (key) => {
    const list = txInMonth(key);
    const income = sumBy(list, 'income');
    const expenses = sumBy(list, 'expense');
    return { income, expenses, balance: income - expenses, list };
  };

  const expenseSlices = (key) => EXPENSE_CATEGORIES
    .map((c) => ({ label: c.label, color: c.color, value: sumBy(txInMonth(key), 'expense', c.id) }))
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value);

  const trendPoints = () => {
    const points = [];
    for (let back = 5; back >= 0; back--) {
      const key = shiftMonth(monthKeyOf(new Date()), -back);
      const { income, expenses } = monthTotals(key);
      const [y, m] = key.split('-').map(Number);
      points.push({
        label: new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' }),
        income,
        expenses,
      });
    }
    return points;
  };

  /* ---- Shared fragments -------------------------------------------------- */

  const monthSwitcher = () => `
    <div class="month-switcher" role="group" aria-label="Choose month">
      <button class="month-btn" data-action="prev-month" aria-label="Previous month">‹</button>
      <span class="month-name">${monthLabel(selectedMonth)}</span>
      <button class="month-btn" data-action="next-month" aria-label="Next month">›</button>
      ${selectedMonth === monthKeyOf(new Date()) ? '' : '<button class="month-today" data-action="this-month">Today</button>'}
    </div>`;

  /* ---- View: Overview ------------------------------------------------------ */

  const renderOverview = () => {
    const { income, expenses, balance } = monthTotals(selectedMonth);
    const rate = income > 0 ? Math.max(0, Math.round((balance / income) * 100)) : 0;
    const slices = expenseSlices(selectedMonth);
    const top = slices[0];

    viewRoot.innerHTML = `
      <section class="view-head">
        <div>
          <h2>Overview</h2>
          <p class="view-sub">${monthLabel(selectedMonth)} at a glance — every dollar, accounted for.</p>
        </div>
        ${monthSwitcher()}
      </section>

      <section class="cards">
        <article class="card stat">
          <span class="stat-label">Income</span>
          <span class="stat-value income">${fmtMoney(income)}</span>
          <span class="stat-note">Salary, freelance &amp; interest</span>
        </article>
        <article class="card stat">
          <span class="stat-label">Expenses</span>
          <span class="stat-value expense">${fmtMoney(expenses)}</span>
          <span class="stat-note">${top ? `Biggest: ${esc(top.label)} ${fmtMoney(top.value)}` : 'Nothing spent yet'}</span>
        </article>
        <article class="card stat">
          <span class="stat-label">Balance</span>
          <span class="stat-value">${fmtMoney(balance)}</span>
          <span class="stat-note">${balance >= 0 ? 'Left to save or invest' : 'Over this month — trim back'}</span>
        </article>
        <article class="card stat">
          <span class="stat-label">Savings Rate</span>
          <span class="stat-value">${rate}%</span>
          <span class="stat-note">Of income kept this month</span>
        </article>
      </section>

      <section class="panels">
        <article class="card panel">
          <h3>Spending by Category</h3>
          <canvas id="donut" class="chart donut" height="240"></canvas>
          <ul class="legend">
            ${slices.map((s) => `
              <li>
                <span class="dot" style="background:${s.color}"></span>
                <span class="legend-name">${esc(s.label)}</span>
                <span class="legend-value">${fmtMoney(s.value)}</span>
              </li>`).join('')}
          </ul>
        </article>
        <article class="card panel">
          <h3>Last Six Months</h3>
          <canvas id="trend" class="chart" height="240"></canvas>
          <div class="trend-legend">
            <span><span class="dot" style="background:#34c759"></span>Income</span>
            <span><span class="dot" style="background:#ff6482"></span>Expenses</span>
          </div>
          <p class="panel-note">A healthy month is a green bar taller than its pink neighbour.
          Ledgerly keeps six months of history so the pattern is easy to spot.</p>
        </article>
      </section>`;

    requestAnimationFrame(() => {
      const donut = document.getElementById('donut');
      const trend = document.getElementById('trend');
      if (donut) BudgetCharts.drawDonut(donut, slices, fmtMoney(expenses), `spent in ${monthLabel(selectedMonth).split(' ')[0]}`);
      if (trend) BudgetCharts.drawTrend(trend, trendPoints());
    });
  };

  /* ---- View: Transactions ---------------------------------------------------- */

  const renderTransactions = () => {
    const list = txInMonth(selectedMonth).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    const flashId = flashTxId;
    flashTxId = null;
    const { income, expenses } = monthTotals(selectedMonth);
    const today = new Date();
    const defaultDate = selectedMonth === monthKeyOf(today)
      ? today.toISOString().slice(0, 10)
      : `${selectedMonth}-01`;

    viewRoot.innerHTML = `
      <section class="view-head">
        <div>
          <h2>Transactions</h2>
          <p class="view-sub">${monthLabel(selectedMonth)} — ${fmtMoney(income)} in, ${fmtMoney(expenses)} out.</p>
        </div>
        ${monthSwitcher()}
      </section>

      <article class="card panel">
        <h3>Add a Transaction</h3>
        <form id="tx-form" class="tx-form">
          <label class="field">
            <span>Type</span>
            <select id="tx-type">
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </label>
          <label class="field">
            <span>Category</span>
            <select id="tx-category"></select>
          </label>
          <label class="field">
            <span>Amount</span>
            <input id="tx-amount" type="number" min="0.01" step="0.01" placeholder="0.00" required>
          </label>
          <label class="field">
            <span>Date</span>
            <input id="tx-date" type="date" value="${defaultDate}" required>
          </label>
          <label class="field grow">
            <span>Note</span>
            <input id="tx-note" type="text" placeholder="What was it for?" maxlength="60">
          </label>
          <button class="btn-primary" type="submit">Add</button>
        </form>
      </article>

      <article class="card panel">
        <h3>Activity</h3>
        ${list.length === 0 ? '<p class="empty">No transactions this month yet. Add the first one above.</p>' : `
        <ul class="tx-list">
          ${list.map((t) => {
            const c = categoryById(t.category);
            return `
            <li class="tx-row${t.id === flashId ? ' tx-flash' : ''}">
              <span class="tx-dot" style="background:${c.color}"></span>
              <span class="tx-main">
                <span class="tx-note">${esc(t.note || c.label)}</span>
                <span class="tx-meta">${esc(c.label)} · ${t.date}</span>
              </span>
              <span class="tx-amount ${t.type}">${t.type === 'income' ? '+' : '−'}${fmtMoney(t.amount)}</span>
              <button class="tx-delete" data-action="delete-tx" data-id="${t.id}" aria-label="Delete transaction">×</button>
            </li>`;
          }).join('')}
        </ul>`}
      </article>`;

    const typeSelect = document.getElementById('tx-type');
    const categorySelect = document.getElementById('tx-category');
    const fillCategories = () => {
      const cats = typeSelect.value === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      categorySelect.innerHTML = cats.map((c) => `<option value="${c.id}">${c.label}</option>`).join('');
    };
    fillCategories();
    typeSelect.addEventListener('change', fillCategories);

    document.getElementById('tx-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const amount = parseFloat(document.getElementById('tx-amount').value);
      const date = document.getElementById('tx-date').value;
      if (!amount || amount <= 0 || !date) return;
      const tx = {
        id: `tx-${Date.now()}`,
        type: typeSelect.value,
        category: categorySelect.value,
        amount: Math.round(amount * 100) / 100,
        date,
        note: document.getElementById('tx-note').value.trim(),
      };
      state.transactions.push(tx);
      flashTxId = tx.id;
      save();
      selectedMonth = date.slice(0, 7);
      render();
    });
  };

  /* ---- View: Budgets ------------------------------------------------------------ */

  const renderBudgets = () => {
    const list = txInMonth(selectedMonth);
    const rows = EXPENSE_CATEGORIES.map((c) => {
      const spent = sumBy(list, 'expense', c.id);
      const budget = state.budgets[c.id] || 0;
      const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
      return { c, spent, budget, pct, over: spent > budget && budget > 0 };
    });
    const totalBudget = rows.reduce((s, r) => s + r.budget, 0);
    const totalSpent = rows.reduce((s, r) => s + r.spent, 0);
    const overCount = rows.filter((r) => r.over).length;

    viewRoot.innerHTML = `
      <section class="view-head">
        <div>
          <h2>Budgets</h2>
          <p class="view-sub">${fmtMoney(totalSpent)} of ${fmtMoney(totalBudget)} planned for ${monthLabel(selectedMonth)}${overCount ? ` — ${overCount} ${overCount === 1 ? 'category is' : 'categories are'} over budget.` : ' — everything is on track.'}</p>
        </div>
        ${monthSwitcher()}
      </section>

      <section class="budget-list">
        ${rows.map(({ c, spent, budget, pct, over }) => `
        <article class="card budget-row ${over ? 'is-over' : ''}">
          <div class="budget-top">
            <span class="budget-name"><span class="dot" style="background:${c.color}"></span>${esc(c.label)}</span>
            <span class="budget-figures"><strong>${fmtMoney(spent)}</strong> of ${fmtMoney(budget)}</span>
          </div>
          <div class="bar" role="progressbar" aria-valuenow="${Math.min(pct, 100)}" aria-valuemin="0" aria-valuemax="100">
            <span class="bar-fill" style="width:${Math.min(pct, 100)}%;background:${over ? '#ff3b30' : c.color}"></span>
          </div>
          <div class="budget-bottom">
            <span class="budget-status ${over ? 'over' : ''}">${over ? `${fmtMoney(spent - budget)} over budget` : pct >= 85 ? `Careful — ${pct}% used` : `${pct}% used · ${fmtMoney(budget - spent)} left`}</span>
            <label class="budget-edit">Monthly budget
              <input type="number" min="0" step="10" value="${budget}" data-action="budget-input" data-id="${c.id}">
            </label>
          </div>
        </article>`).join('')}
      </section>
      <p class="hint">Budgets save as you type and apply to every month, so a raise or a rent change is one edit away.</p>`;

    viewRoot.querySelectorAll('[data-action="budget-input"]').forEach((input) => {
      input.addEventListener('change', () => {
        const value = parseFloat(input.value);
        state.budgets[input.dataset.id] = Number.isFinite(value) && value >= 0 ? value : 0;
        save();
        render();
      });
    });
  };

  /* ---- View: Goals ----------------------------------------------------------------- */

  const ringSvg = (pct) => {
    const r = 52;
    const circumference = 2 * Math.PI * r;
    const filled = circumference * Math.min(pct, 100) / 100;
    return `
      <svg class="ring" viewBox="0 0 120 120" aria-hidden="true">
        <circle class="ring-track" cx="60" cy="60" r="${r}"></circle>
        <circle class="ring-fill" cx="60" cy="60" r="${r}"
          style="--circ:${circumference.toFixed(1)}"
          stroke-dasharray="${circumference.toFixed(1)}"
          stroke-dashoffset="${(circumference - filled).toFixed(1)}"></circle>
      </svg>
      <span class="ring-pct">${pct}%</span>`;
  };

  const renderGoals = () => {
    viewRoot.innerHTML = `
      <section class="view-head">
        <div>
          <h2>Savings Goals</h2>
          <p class="view-sub">Little by little, on purpose. Add money whenever you like — it all counts.</p>
        </div>
      </section>

      <section class="goal-grid">
        ${state.goals.map((g) => {
          const pct = g.target > 0 ? Math.floor((g.saved / g.target) * 100) : 0;
          return `
          <article class="card goal">
            <div class="ring-wrap">${ringSvg(pct)}</div>
            <h3>${esc(g.name)}</h3>
            <p class="goal-figures"><strong>${fmtMoney(g.saved)}</strong> of ${fmtMoney(g.target)}</p>
            <p class="goal-left">${g.saved >= g.target ? 'Goal reached — nicely done.' : `${fmtMoney(g.target - g.saved)} to go`}</p>
            <form class="goal-form" data-goal-form="${g.id}">
              <input type="number" min="1" step="1" placeholder="Add $" aria-label="Amount to add">
              <button class="btn-primary small" type="submit">Add</button>
            </form>
            ${editingGoalId === g.id ? `
            <form class="goal-edit" data-goal-edit="${g.id}">
              <input type="number" min="1" step="1" value="${g.target}" aria-label="New target amount">
              <div class="goal-edit-actions">
                <button class="btn-primary small" type="submit">Save</button>
                <button class="btn-ghost" type="button" data-action="cancel-goal-edit">Cancel</button>
              </div>
            </form>` : `
            <div class="goal-actions">
              <button class="btn-ghost" data-action="edit-goal" data-id="${g.id}">Edit target</button>
              <button class="btn-ghost danger" data-action="delete-goal" data-id="${g.id}">Remove</button>
            </div>`}
          </article>`;
        }).join('')}
      </section>

      <article class="card panel">
        <h3>New Goal</h3>
        <form id="goal-form" class="tx-form">
          <label class="field grow">
            <span>Name</span>
            <input id="goal-name" type="text" placeholder="e.g. House deposit" maxlength="40" required>
          </label>
          <label class="field">
            <span>Target</span>
            <input id="goal-target" type="number" min="1" step="1" placeholder="5000" required>
          </label>
          <button class="btn-primary" type="submit">Create Goal</button>
        </form>
      </article>`;

    viewRoot.querySelectorAll('[data-goal-form]').forEach((form) => {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const amount = parseFloat(form.querySelector('input').value);
        if (!amount || amount <= 0) return;
        const goal = state.goals.find((g) => g.id === form.dataset.goalForm);
        if (goal) {
          goal.saved = Math.round((goal.saved + amount) * 100) / 100;
          save();
          render();
        }
      });
    });

    viewRoot.querySelectorAll('[data-goal-edit]').forEach((form) => {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const value = parseFloat(form.querySelector('input').value);
        if (!Number.isFinite(value) || value <= 0) return;
        const goal = state.goals.find((g) => g.id === form.dataset.goalEdit);
        if (goal) {
          goal.target = value;
          editingGoalId = null;
          save();
          render();
        }
      });
      const input = form.querySelector('input');
      input.focus();
      input.select();
    });

    document.getElementById('goal-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const name = document.getElementById('goal-name').value.trim();
      const target = parseFloat(document.getElementById('goal-target').value);
      if (!name || !target || target <= 0) return;
      state.goals.push({ id: `goal-${Date.now()}`, name, target, saved: 0 });
      save();
      render();
    });
  };

  /* ---- Router ------------------------------------------------------------------------ */

  const VIEWS = {
    overview: renderOverview,
    transactions: renderTransactions,
    budgets: renderBudgets,
    goals: renderGoals,
  };

  const currentView = () => {
    const name = (location.hash || '#/overview').replace('#/', '');
    return VIEWS[name] ? name : 'overview';
  };

  const syncChrome = (name) => {
    document.querySelectorAll('[data-nav]').forEach((link) => {
      link.classList.toggle('active', link.dataset.nav === name);
    });
    document.querySelectorAll('[data-seg]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.seg === name);
      btn.setAttribute('aria-selected', btn.dataset.seg === name ? 'true' : 'false');
    });
  };

  const render = () => {
    const name = currentView();
    syncChrome(name);
    VIEWS[name]();
    window.scrollTo(0, 0);
  };

  // Delegated clicks: month stepping works in every view that shows it.
  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'prev-month' || action === 'next-month') {
      selectedMonth = shiftMonth(selectedMonth, action === 'prev-month' ? -1 : 1);
      render();
    }
    if (action === 'this-month') {
      selectedMonth = monthKeyOf(new Date());
      render();
    }
    if (action === 'delete-tx') {
      state.transactions = state.transactions.filter((t) => t.id !== target.dataset.id);
      save();
      render();
    }
    if (action === 'delete-goal') {
      state.goals = state.goals.filter((g) => g.id !== target.dataset.id);
      if (editingGoalId === target.dataset.id) editingGoalId = null;
      save();
      render();
    }
    if (action === 'edit-goal') {
      editingGoalId = target.dataset.id;
      render();
    }
    if (action === 'cancel-goal-edit') {
      editingGoalId = null;
      render();
    }
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (currentView() === 'overview') renderOverview();
    }, 180);
  });

  window.addEventListener('hashchange', render);
  render();
})();
