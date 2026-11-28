'use strict';

/*
 * data.js — Ledgerly's data layer.
 *
 * One clear job: define the categories, grow a realistic set of seed
 * transactions the first time the site runs, and read/write the whole
 * household state (transactions, budgets, goals) to localStorage.
 * No rendering, no charts — those live in app.js and charts.js.
 */

const BudgetData = (() => {
  const STORAGE_KEY = 'ledgerly.v2.state';

  /* ---- Categories ---------------------------------------------------- */

  // Soft, iOS-flavoured palette: one calm colour per expense category.
  const EXPENSE_CATEGORIES = [
    { id: 'housing',       label: 'Housing',       color: '#0071e3' },
    { id: 'groceries',     label: 'Groceries',     color: '#34c759' },
    { id: 'dining',        label: 'Dining Out',    color: '#ff9500' },
    { id: 'transport',     label: 'Transport',     color: '#5e5ce6' },
    { id: 'utilities',     label: 'Utilities',     color: '#32ade6' },
    { id: 'entertainment', label: 'Entertainment', color: '#ff375f' },
    { id: 'health',        label: 'Health',        color: '#30b0c7' },
    { id: 'shopping',      label: 'Shopping',      color: '#bf5af2' },
    { id: 'other',         label: 'Other',         color: '#8e8e93' },
  ];

  const INCOME_CATEGORIES = [
    { id: 'salary',    label: 'Salary',    color: '#248a3d' },
    { id: 'freelance', label: 'Freelance', color: '#0a84ff' },
    { id: 'interest',  label: 'Interest',  color: '#6e6e73' },
  ];

  const categoryById = (id) =>
    EXPENSE_CATEGORIES.concat(INCOME_CATEGORIES).find((c) => c.id === id) ||
    { id: 'other', label: 'Other', color: '#8e8e93' };

  /* ---- Small date helpers -------------------------------------------- */

  const pad2 = (n) => String(n).padStart(2, '0');

  // 'YYYY-MM' for a Date.
  const monthKeyOf = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;

  // 'YYYY-MM-DD' from parts.
  const dateString = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;

  // Shift a 'YYYY-MM' key by n months.
  const shiftMonth = (key, n) => {
    const [y, m] = key.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return monthKeyOf(d);
  };

  const monthLabel = (key) => {
    const [y, m] = key.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };

  /* ---- Deterministic little randomiser ------------------------------- */

  // Same seed every run, so the demo household is stable and believable.
  const mulberry32 = (seed) => () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* ---- Seed state ------------------------------------------------------ */

  let idCounter = 1;
  const nextId = () => `tx-${idCounter++}`;

  // Build one month of plausible household activity. `capDay` keeps the
  // current month from spending money in the future.
  const seedMonth = (rand, year, month, capDay) => {
    const tx = [];
    const add = (type, category, amount, day, note) => {
      if (day > capDay) return;
      tx.push({
        id: nextId(),
        type,
        category,
        amount: Math.round(amount * 100) / 100,
        date: dateString(year, month, day),
        note,
      });
    };
    const jitter = (base, spread) => base + (rand() - 0.5) * 2 * spread;

    // Income: two salaries and a little freelance work.
    add('income', 'salary', 4850, 1, 'Monthly salary — Alex');
    add('income', 'salary', 2360, 15, 'Monthly salary — Sam');
    add('income', 'freelance', jitter(640, 130), 12, 'Freelance design invoice');
    add('income', 'interest', jitter(18, 6), 20, 'Savings account interest');

    // Fixed costs.
    add('expense', 'housing', 1650, 2, 'Rent');
    add('expense', 'utilities', 59.99, 6, 'Fibre broadband');
    add('expense', 'utilities', jitter(104, 26), 9, 'Electricity bill');
    add('expense', 'utilities', jitter(48, 9), 18, 'Water bill');
    add('expense', 'transport', 34, 3, 'Monthly transit pass');

    // Groceries: a weekly rhythm.
    [4, 11, 18, 25].forEach((day, i) => {
      add('expense', 'groceries', jitter(118, 34), day, ['Weekly supermarket shop', 'Farmers market', 'Weekly supermarket shop', 'Pantry restock'][i]);
    });
    add('expense', 'groceries', jitter(36, 10), 14, 'Bakery and fruit');

    // Dining: a few meals out; this is the category that creeps over budget.
    add('expense', 'dining', 86, 7, 'Dinner at Osteria Verde');
    add('expense', 'dining', 64, 13, 'Sushi lunch with friends');
    add('expense', 'dining', 92, 21, 'Anniversary dinner');
    add('expense', 'dining', 58, 26, 'Weekend brunch');

    // Getting around.
    add('expense', 'transport', jitter(56, 10), 8, 'Fuel');
    add('expense', 'transport', jitter(52, 10), 22, 'Fuel');

    // Fun and life.
    add('expense', 'entertainment', 15.99, 5, 'Streaming subscription');
    add('expense', 'entertainment', 32, 16, 'Cinema tickets');
    add('expense', 'entertainment', jitter(29, 12), 24, 'Concert ticket');
    add('expense', 'health', jitter(31, 12), 10, 'Pharmacy');
    add('expense', 'shopping', jitter(96, 44), 17, 'Clothes and shoes');
    add('expense', 'other', jitter(27, 9), 19, 'Household bits and bulbs');
    add('expense', 'other', jitter(14, 5), 23, 'Postage and printing');

    return tx;
  };

  const seedState = () => {
    const rand = mulberry32(20261128);
    const now = new Date();
    const transactions = [];

    // Six months of history, oldest first, so the trend chart is full.
    for (let back = 5; back >= 0; back--) {
      const d = new Date(now.getFullYear(), now.getMonth() - back, 1);
      const isCurrent = back === 0;
      const capDay = isCurrent ? now.getDate() - 1 : 28;
      transactions.push(...seedMonth(rand, d.getFullYear(), d.getMonth(), Math.max(capDay, 26)));
    }
    transactions.sort((a, b) => (a.date < b.date ? -1 : 1));

    return {
      transactions,
      budgets: {
        housing: 1700, groceries: 650, dining: 280, transport: 260,
        utilities: 320, entertainment: 180, health: 150, shopping: 300, other: 120,
      },
      goals: [
        { id: 'goal-1', name: 'Emergency Fund', target: 10000, saved: 6850 },
        { id: 'goal-2', name: 'Kyoto Trip', target: 3200, saved: 2140 },
        { id: 'goal-3', name: 'New Laptop', target: 1800, saved: 450 },
      ],
    };
  };

  /* ---- Storage --------------------------------------------------------- */

  const loadState = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.transactions) && parsed.budgets && parsed.goals) {
          return parsed;
        }
      }
    } catch (err) {
      /* corrupted storage falls through to a fresh seed */
    }
    const fresh = seedState();
    saveState(fresh);
    return fresh;
  };

  const saveState = (state) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      /* storage full or unavailable: the in-memory state still works */
    }
  };

  /* ---- Money formatting -------------------------------------------------- */

  const fmtMoney = (n) => {
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const fmtMoneyShort = (n) => {
    const abs = Math.abs(n);
    if (abs >= 1000) return `$${(n / 1000).toFixed(2).replace(/\.?0+$/, '')}k`;
    return `$${Math.round(n)}`;
  };

  return {
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    categoryById,
    monthKeyOf,
    shiftMonth,
    monthLabel,
    loadState,
    saveState,
    fmtMoney,
    fmtMoneyShort,
  };
})();
