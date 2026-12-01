import {
  BalanceSnapshotsMap,
  BudgetMap,
  CategorizeRule,
  CategorizeRuleMap,
  ExpenseTag,
  ForecastConfigData,
  GrantMap,
  ImportHistory,
  KnownStoreKeys,
  NonExpenseTags,
  RsuVestsMap,
  RsuSettlementsMap,
  SalesMap,
  SsdiConfig,
  StockMap,
  StoreExpenseMap,
  Tag,
} from "./types";

import { v4 as uuidv4 } from "uuid";
import { format, subMonths, addMonths } from "date-fns";

const INCOME_GROUP = NonExpenseTags.Income;
const SAVINGS_GROUP = NonExpenseTags.Savings;

const GROUP_ESSENTIALS = "Essentials";
const GROUP_DISCRETIONARY = "Discretionary";
const GROUP_IRREGULAR = "Irregular";

const descriptions: Partial<Record<string, string[]>> = {
  [ExpenseTag.Food]: [
    "Groceries",
    "Restaurant",
    "Coffee Shop",
    "Lunch",
    "Dinner",
  ],
  [ExpenseTag.Entertainment]: [
    "Movie Tickets",
    "Streaming",
    "Concert",
    "Games",
  ],
  [ExpenseTag.Shopping]: ["Amazon", "Clothing", "Home Goods", "Electronics"],
  [ExpenseTag.Transportation]: ["Uber", "Bus Pass", "Parking"],
  [ExpenseTag.Health_Med]: ["Pharmacy", "Doctor Copay", "Dental"],
  [ExpenseTag.Gifts]: ["Birthday Gift", "Holiday Gift", "Wedding Gift"],
  [ExpenseTag.Misc]: ["Haircut", "Laundry", "Subscriptions", "Fees"],
};

const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

const descFor = (tag: string): string =>
  pick((descriptions as Record<string, string[]>)[tag] ?? [tag]);

const roundAmt = (n: number) => Math.round(n * 100) / 100;

const addExpense = (
  map: StoreExpenseMap,
  date: Date,
  amount: number,
  tags: Tag[],
  description: string,
  group?: string,
) => {
  const id = uuidv4();
  map[id] = {
    id,
    amount: roundAmt(amount),
    tags,
    ...(group ? { group } : {}),
    date: format(date, "yyyy-MM-dd'T'HH:mm:ss"),
    description,
  };
};

const addGroupedExpenses = (
  map: StoreExpenseMap,
  entries: {
    date: Date;
    amount: number;
    tags: Tag[];
    description: string;
  }[],
  group: string,
) => {
  for (const e of entries) {
    addExpense(map, e.date, e.amount, e.tags, e.description, group);
  }
};

const generateRealisticExpenses = (from: Date, to: Date): StoreExpenseMap => {
  const map: StoreExpenseMap = {};
  let current = new Date(from.getFullYear(), from.getMonth(), 1);
  let monthIndex = 0;

  while (current <= to) {
    const year = current.getFullYear();
    const month = current.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    if (monthIndex === 3) {
      addGroupedExpenses(
        map,
        [
          { date: new Date(year, month, 6), amount: 850, tags: [ExpenseTag.Vacation_Travel], description: "Flight to Tokyo" },
          { date: new Date(year, month, 6), amount: 240, tags: [ExpenseTag.Vacation_Travel], description: "Hotel — Shinjuku (night 1)" },
          { date: new Date(year, month, 7), amount: 38, tags: [ExpenseTag.Food], description: "Ramen dinner" },
          { date: new Date(year, month, 7), amount: 22, tags: [ExpenseTag.Transportation], description: "Narita Express" },
          { date: new Date(year, month, 8), amount: 55, tags: [ExpenseTag.Entertainment], description: "TeamLab Planets" },
          { date: new Date(year, month, 8), amount: 240, tags: [ExpenseTag.Vacation_Travel], description: "Hotel — Shinjuku (night 2)" },
          { date: new Date(year, month, 9), amount: 46, tags: [ExpenseTag.Food], description: "Izakaya dinner" },
          { date: new Date(year, month, 9), amount: 28, tags: [ExpenseTag.Transportation], description: "Metro day pass" },
          { date: new Date(year, month, 10), amount: 95, tags: [ExpenseTag.Shopping], description: "Souvenirs — Nakamise" },
          { date: new Date(year, month, 10), amount: 32, tags: [ExpenseTag.Food], description: "Sushi breakfast" },
        ],
        "Japan Trip",
      );
    }

    if (monthIndex === 7) {
      addGroupedExpenses(
        map,
        [
          { date: new Date(year, month, 4), amount: 320, tags: [ExpenseTag.One_Off], description: "Tile order" },
          { date: new Date(year, month, 12), amount: 145, tags: [ExpenseTag.One_Off], description: "Plumber call-out" },
          { date: new Date(year, month, 19), amount: 210, tags: [ExpenseTag.Shopping], description: "Vanity + mirror" },
          { date: new Date(year, month, 26), amount: 88, tags: [ExpenseTag.One_Off], description: "Paint & sealant" },
        ],
        "Bathroom Reno",
      );
    }

    if (monthIndex === 1) {
      addGroupedExpenses(
        map,
        [
          { date: new Date(year, month, 2), amount: 220, tags: [ExpenseTag.Shopping], description: "Desk" },
          { date: new Date(year, month, 2), amount: 130, tags: [ExpenseTag.Shopping], description: "Ergonomic chair" },
          { date: new Date(year, month, 5), amount: 85, tags: [ExpenseTag.Misc], description: "Monitor arm" },
          { date: new Date(year, month, 8), amount: 45, tags: [ExpenseTag.Misc], description: "Cable management + lamps" },
        ],
        "Home Office",
      );
    }

    if (monthIndex === 11) {
      addGroupedExpenses(
        map,
        [
          { date: new Date(year, month, 3), amount: 60, tags: [ExpenseTag.Gifts], description: "Gift for Mom" },
          { date: new Date(year, month, 10), amount: 45, tags: [ExpenseTag.Gifts], description: "Gift for friend" },
          { date: new Date(year, month, 16), amount: 210, tags: [ExpenseTag.Shopping], description: "Holiday decorations" },
          { date: new Date(year, month, 22), amount: 120, tags: [ExpenseTag.Food], description: "Grocery run for Christmas dinner" },
        ],
        "Holiday Season",
      );
    }
    monthIndex++;

    // Semimonthly salary (15th + last day) — ~$4,600/month after tax on $80k/yr
    addExpense(
      map,
      new Date(year, month, 15),
      -2300,
      ["Paycheck"],
      "Salary",
      INCOME_GROUP,
    );
    addExpense(
      map,
      new Date(year, month, daysInMonth),
      -2300,
      ["Paycheck"],
      "Salary",
      INCOME_GROUP,
    );

    // Rent — 1st
    addExpense(
      map,
      new Date(year, month, 1),
      2000,
      [ExpenseTag.Rent_Mortgage],
      "Rent",
      GROUP_ESSENTIALS,
    );

    // Utilities — 5th
    addExpense(
      map,
      new Date(year, month, 5),
      300,
      [ExpenseTag.Utilities],
      "Electric & Internet",
      GROUP_ESSENTIALS,
    );

    // Insurance — 1st
    addExpense(
      map,
      new Date(year, month, 1),
      150,
      [ExpenseTag.Insurance],
      "Health Insurance",
      GROUP_ESSENTIALS,
    );

    // Car loan — 15th
    addExpense(
      map,
      new Date(year, month, 15),
      400,
      [ExpenseTag.Debt],
      "Car Loan Payment",
      GROUP_ESSENTIALS,
    );

    // Student loan — 10th
    addExpense(
      map,
      new Date(year, month, 10),
      300,
      [ExpenseTag.Debt],
      "Student Loan Payment",
      GROUP_ESSENTIALS,
    );

    // Food — ~$500/month spread across 6-8 transactions
    let foodTotal = 0;
    while (foodTotal < 500) {
      const day = 1 + Math.floor(Math.random() * daysInMonth);
      const amt = Math.min(500 - foodTotal, 15 + Math.random() * 55);
      if (amt < 5) break;
      addExpense(
        map,
        new Date(year, month, day),
        amt,
        [ExpenseTag.Food],
        descFor(ExpenseTag.Food),
        GROUP_ESSENTIALS,
      );
      foodTotal += amt;
    }

    // Gas — 2x per month
    addExpense(
      map,
      new Date(year, month, 8 + Math.floor(Math.random() * 5)),
      35 + Math.random() * 15,
      [ExpenseTag.Gas],
      "Gas",
      GROUP_ESSENTIALS,
    );
    addExpense(
      map,
      new Date(year, month, 20 + Math.floor(Math.random() * 7)),
      35 + Math.random() * 15,
      [ExpenseTag.Gas],
      "Gas",
      GROUP_ESSENTIALS,
    );

    // Entertainment — 1-2x per month
    const entCount = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < entCount; i++) {
      const day = 1 + Math.floor(Math.random() * daysInMonth);
      addExpense(
        map,
        new Date(year, month, day),
        15 + Math.random() * 50,
        [ExpenseTag.Entertainment],
        descFor(ExpenseTag.Entertainment),
        GROUP_DISCRETIONARY,
      );
    }

    // Shopping — once per month
    addExpense(
      map,
      new Date(year, month, 1 + Math.floor(Math.random() * daysInMonth)),
      50 + Math.random() * 150,
      [ExpenseTag.Shopping],
      descFor(ExpenseTag.Shopping),
      GROUP_DISCRETIONARY,
    );

    // Misc / Health / Transport / Gifts — 2-3 smaller items
    const miscCount = 2 + Math.floor(Math.random() * 2);
    const miscPools = [
      ExpenseTag.Misc,
      ExpenseTag.Health_Med,
      ExpenseTag.Gifts,
      ExpenseTag.Transportation,
    ];
    for (let i = 0; i < miscCount; i++) {
      const day = 1 + Math.floor(Math.random() * daysInMonth);
      const tag = pick(miscPools);
      addExpense(
        map,
        new Date(year, month, day),
        10 + Math.random() * 80,
        [tag],
        descFor(tag),
        tag === ExpenseTag.Gifts ? GROUP_DISCRETIONARY : GROUP_ESSENTIALS,
      );
    }

    if (monthIndex === 9) {
      addGroupedExpenses(
        map,
        [
          { date: new Date(year, month, 3), amount: 620, tags: [ExpenseTag.Vacation_Travel], description: "Flight to Paris" },
          { date: new Date(year, month, 3), amount: 95, tags: [ExpenseTag.Transportation], description: "Airport transfer" },
          { date: new Date(year, month, 4), amount: 180, tags: [ExpenseTag.Vacation_Travel], description: "Hotel — Le Marais (night 1)" },
          { date: new Date(year, month, 5), amount: 64, tags: [ExpenseTag.Food], description: "Bistro dinner" },
          { date: new Date(year, month, 5), amount: 40, tags: [ExpenseTag.Entertainment], description: "Louvre tickets" },
          { date: new Date(year, month, 6), amount: 180, tags: [ExpenseTag.Vacation_Travel], description: "Hotel — Le Marais (night 2)" },
          { date: new Date(year, month, 6), amount: 52, tags: [ExpenseTag.Food], description: "Café brunch" },
          { date: new Date(year, month, 7), amount: 120, tags: [ExpenseTag.Shopping], description: "Souvenirs — Marché" },
          { date: new Date(year, month, 7), amount: 38, tags: [ExpenseTag.Food], description: "Crêpe dinner" },
        ],
        "Vacation Europe 2025",
      );
    }

    if (monthIndex === 2) {
      addExpense(
        map,
        new Date(year, month, 12),
        180,
        [ExpenseTag.One_Off],
        "Car registration & smog",
        GROUP_IRREGULAR,
      );
    }

    if (monthIndex === 5) {
      addExpense(
        map,
        new Date(year, month, 21),
        320,
        [ExpenseTag.One_Off],
        "Dental crown",
        GROUP_IRREGULAR,
      );
    }

    if (monthIndex === 8) {
      addExpense(
        map,
        new Date(year, month, 15),
        140,
        [ExpenseTag.One_Off],
        "Annual software subscriptions",
        GROUP_IRREGULAR,
      );
    }

    const monthsLeft = Math.round((to.getTime() - current.getTime()) / (30.44 * 24 * 3600 * 1000));
    const isRecent = monthsLeft <= 1;
    const subscription = (day: number, amount: number, tag: Tag, description: string) => {
      const date = new Date(year, month, Math.min(day, daysInMonth));
      if (date > to) return;
      if (isRecent && description === "Spotify Premium") addExpense(map, date, amount, [], "SPOTIFY PREMIUM");
      else addExpense(map, date, amount, [tag], description, GROUP_DISCRETIONARY);
    };
    subscription(14, monthsLeft <= 2 ? 17.99 : 15.49, ExpenseTag.Entertainment, "Netflix.com");
    subscription(3, 11.99, ExpenseTag.Entertainment, "Spotify Premium");
    subscription(17, 24.99, ExpenseTag.Health_Med, "Planet Fitness");
    subscription(26, 2.99, ExpenseTag.Misc, "iCloud+ Storage");
    if (monthsLeft >= 5) subscription(9, 7.99, ExpenseTag.Entertainment, "Hulu");

    if (monthIndex % 3 === 1) {
      const date = new Date(year, month, 20);
      if (date <= to) {
        if (monthsLeft <= 3) addExpense(map, date, -850, [], "ACME DESIGN CO PAYMENT");
        else addExpense(map, date, -850, ["Freelance"], "Acme Design Co Payment", INCOME_GROUP);
      }
    }

    // Savings transfer — last day
    addExpense(
      map,
      new Date(year, month, daysInMonth),
      600,
      ["Transfer"],
      "Monthly Savings",
      SAVINGS_GROUP,
    );

    current = new Date(year, month + 1, 1);
  }

  return map;
};

const generateMockStocks = (): StockMap => {
  const id = uuidv4();
  return {
    [id]: { id, ticker: "AAPL", currentPrice: 175 },
  };
};

const generateMockGrants = (stockId: string, vestStartDate: Date): GrantMap => {
  const map: GrantMap = {};
  const grantId = uuidv4();
  map[grantId] = {
    id: grantId,
    name: "Q1 2024 RSU Grant",
    stockId,
    grantPrice: 150,
    totalShares: 300,
    vestingSchedule: {
      startDate: format(vestStartDate, "yyyy-MM-dd"),
      totalYears: 4,
      frequency: "quarterly",
      distribution: [25, 25, 25, 25],
    },
  };
  return map;
};

const generateMockRsuVests = (from: Date, grants: GrantMap): RsuVestsMap => {
  const map: RsuVestsMap = {};
  const grantId = Object.keys(grants)[0];
  if (!grantId) return map;
  // 5 vests so far; only the first 4 have gone through a settlement (see
  // generateMockRsuSettlements) — the most recent one is deliberately left
  // pending, to demonstrate the "Pending Settlement" state.
  for (const month of [1, 4, 7, 10, 11]) {
    const id = uuidv4();
    const vestDate = addMonths(from, month);
    map[id] = {
      id,
      grantId,
      vestDate: format(vestDate, "yyyy-MM-dd"),
      shares: 50,
    };
  }
  return map;
};

const generateMockRsuSettlements = (from: Date, grants: GrantMap): RsuSettlementsMap => {
  const map: RsuSettlementsMap = {};
  const grantId = Object.keys(grants)[0];
  if (!grantId) return map;
  // Settlement happens semi-annually here, bundling two quarterly vest
  // tranches (100 gross shares) per settlement, with ~28% withheld for taxes
  // — demonstrates that vest and settlement can run on different cadences.
  for (const month of [4, 10]) {
    const id = uuidv4();
    const settlementDate = addMonths(from, month);
    map[id] = {
      id,
      grantId,
      date: format(settlementDate, "yyyy-MM-dd"),
      shares: 100,
      basisPrice: Math.round((45 + Math.random() * 15) * 10) / 10,
      sharesWithheld: 28,
    };
  }
  return map;
};

const generateMockSales = (from: Date, stockId: string): SalesMap => {
  const map: SalesMap = {};
  const sale1Id = uuidv4();
  const saleDate = addMonths(from, 6);
  map[sale1Id] = {
    id: sale1Id,
    stockId,
    date: format(saleDate, "yyyy-MM-dd"),
    shares: 25,
    salePrice: Math.round((180 + Math.random() * 20) * 10) / 10,
    basisPrice: 45,
  };
  const sale2Id = uuidv4();
  const sale2Date = addMonths(from, 9);
  map[sale2Id] = {
    id: sale2Id,
    stockId,
    date: format(sale2Date, "yyyy-MM-dd"),
    shares: 25,
    salePrice: Math.round((185 + Math.random() * 20) * 10) / 10,
    basisPrice: 50,
  };
  return map;
};

const generateMockBalanceSnapshots = (
  from: Date,
  to: Date,
): BalanceSnapshotsMap => {
  const map: BalanceSnapshotsMap = {};
  const cursor = new Date(from.getFullYear(), from.getMonth(), 15);
  const monthsCount =
    (to.getFullYear() - from.getFullYear()) * 12 +
    to.getMonth() -
    from.getMonth() +
    1;

  while (cursor <= to) {
    const i =
      (cursor.getFullYear() - from.getFullYear()) * 12 +
      cursor.getMonth() -
      from.getMonth();
    const progress = monthsCount > 1 ? i / (monthsCount - 1) : 0;

    const id1 = uuidv4();
    map[id1] = {
      id: id1,
      accountName: "Checking",
      date: format(cursor, "yyyy-MM-dd"),
      balance:
        Math.round((10000 + progress * 2000 + Math.random() * 600 - 300) * 100) /
        100,
      type: "asset",
    };

    const id2 = uuidv4();
    map[id2] = {
      id: id2,
      accountName: "Savings",
      date: format(cursor, "yyyy-MM-dd"),
      balance:
        Math.round(
          (40000 + progress * 16000 + Math.random() * 1400 - 700) * 100,
        ) / 100,
      type: "asset",
    };

    const id3 = uuidv4();
    map[id3] = {
      id: id3,
      accountName: "Credit Card",
      date: format(cursor, "yyyy-MM-dd"),
      balance: Math.round((2000 + Math.random() * 1000 - 500) * 100) / 100,
      type: "debt",
    };

    const id4 = uuidv4();
    const carLoanStart = 12000;
    const carLoanEnd = 8000;
    map[id4] = {
      id: id4,
      accountName: "Car Loan",
      date: format(cursor, "yyyy-MM-dd"),
      balance:
        Math.round(
          (-carLoanStart +
            progress * (carLoanStart - carLoanEnd) +
            Math.random() * 200 -
            100) *
            100,
        ) / 100,
      type: "debt",
    };

    const id5 = uuidv4();
    const studentLoanStart = 26000;
    const studentLoanEnd = 23000;
    map[id5] = {
      id: id5,
      accountName: "Student Loan",
      date: format(cursor, "yyyy-MM-dd"),
      balance:
        Math.round(
          (-studentLoanStart +
            progress * (studentLoanStart - studentLoanEnd) +
            Math.random() * 200 -
            100) *
            100,
        ) / 100,
      type: "debt",
    };

    cursor.setMonth(cursor.getMonth() + 1);
  }
  return map;
};

const generateMockSsdiPayPeriods = (expenses: StoreExpenseMap): Record<string, { id: string; beginDate: string; endDate: string; depositExpenseId: string; grossEarnings: number }> => {
  const map: Record<string, { id: string; beginDate: string; endDate: string; depositExpenseId: string; grossEarnings: number }> = {};
  const currentYear = new Date().getFullYear();
  const expenseIds = Object.keys(expenses);
  const salaryIds = expenseIds.filter((id) => {
    const exp = expenses[id];
    return exp.description === "Salary";
  }).sort((a, b) => new Date(expenses[a].date).getTime() - new Date(expenses[b].date).getTime());
  const allExpenseIds = expenseIds.sort((a, b) => new Date(expenses[a].date).getTime() - new Date(expenses[b].date).getTime());

  let periodStart = new Date(currentYear, 0, 1);
  let salaryIdx = 0;
  const maxPeriods = 22;
  for (let i = 0; i < maxPeriods; i++) {
    const periodEnd = new Date(periodStart);
    periodEnd.setDate(periodEnd.getDate() + 13);
    if (periodEnd.getFullYear() > currentYear) break;

    const depositExpenseId = salaryIdx < salaryIds.length ? salaryIds[salaryIdx] : allExpenseIds[Math.floor(Math.random() * allExpenseIds.length)];
    const id = uuidv4();
    map[id] = {
      id,
      beginDate: format(periodStart, "yyyy-MM-dd"),
      endDate: format(periodEnd, "yyyy-MM-dd"),
      depositExpenseId,
      grossEarnings: 2700 + Math.round(Math.random() * 600),
    };

    periodStart.setDate(periodStart.getDate() + 14);
    salaryIdx++;
  }
  return map;
};

const generateMockBudgets = (): BudgetMap => {
  const lines: { kind: "tag" | "group"; name: string; monthly: number }[] = [
    { kind: "group", name: GROUP_ESSENTIALS, monthly: 3800 },
    { kind: "group", name: GROUP_DISCRETIONARY, monthly: 320 },
    { kind: "group", name: GROUP_IRREGULAR, monthly: 300 },
    { kind: "tag", name: ExpenseTag.Food, monthly: 650 },
    { kind: "tag", name: ExpenseTag.Utilities, monthly: 300 },
    { kind: "tag", name: ExpenseTag.Transportation, monthly: 250 },
    { kind: "tag", name: ExpenseTag.Entertainment, monthly: 150 },
    { kind: "tag", name: ExpenseTag.Shopping, monthly: 200 },
    { kind: "tag", name: ExpenseTag.Gas, monthly: 100 },
  ];
  return Object.fromEntries(
    lines.map((line) => {
      const id = uuidv4();
      return [id, { ...line, id }];
    }),
  );
};

const generateMockCategorizeRules = (): CategorizeRuleMap => {
  const rules: Omit<CategorizeRule, "id" | "createdAt">[] = [
    { match: "netflix com", field: "tag", value: ExpenseTag.Entertainment },
    { match: "netflix com", field: "group", value: GROUP_DISCRETIONARY },
    { match: "salary", field: "group", value: INCOME_GROUP },
    { match: "rent", field: "tag", value: ExpenseTag.Rent_Mortgage },
  ];
  const createdAt = new Date().toISOString();
  return Object.fromEntries(
    rules.map((rule) => {
      const id = uuidv4();
      return [id, { ...rule, id, createdAt }];
    }),
  );
};

export type MockDataMap = Partial<Record<KnownStoreKeys, unknown>>;

export const createMockData = (): MockDataMap => {
  const now = new Date();
  const startDate = subMonths(now, 12);
  const endDate = now;

  const expenses = generateRealisticExpenses(startDate, endDate);
  const stocks = generateMockStocks();
  const firstStockId = Object.keys(stocks)[0];
  const grants = generateMockGrants(firstStockId, startDate);
  const rsuVests = generateMockRsuVests(startDate, grants);
  const rsuSettlements = generateMockRsuSettlements(startDate, grants);
  const sales = generateMockSales(startDate, firstStockId);
  const balanceSnapshots = generateMockBalanceSnapshots(startDate, endDate);

  const forecastStartMonth = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    1,
  );

  const forecastConfig: ForecastConfigData = {
    startBalance: 10000,
    reserve: 2000,
    startDate: format(forecastStartMonth, "yyyy-MM-dd"),
    endDate: format(endDate, "yyyy-MM-dd"),
    incomeStreams: [
      {
        name: "Salary",
        amount: 2300,
        payPeriod: "semimonthly",
        firstPaycheckDate: format(forecastStartMonth, "yyyy-MM-15"),
        semimonthlyPayday1: 15,
        semimonthlyPayday2: 31,
      },
    ],
    expenses: [
      { name: ExpenseTag.Rent_Mortgage, day: 1, amount: 2000, period: "monthly" },
      { name: ExpenseTag.Utilities, day: 5, amount: 300, period: "monthly" },
      { name: ExpenseTag.Insurance, day: 1, amount: 150, period: "monthly" },
      { name: ExpenseTag.Debt, day: 15, amount: 400, period: "monthly" },
      { name: ExpenseTag.Debt, day: 10, amount: 300, period: "monthly" },
      { name: ExpenseTag.Food, day: 3, amount: 200, period: "biweekly", firstDate: format(forecastStartMonth, "yyyy-MM-03") },
      { name: ExpenseTag.Gas, day: 8, amount: 40, period: "biweekly", firstDate: format(forecastStartMonth, "yyyy-MM-08") },
      { name: ExpenseTag.Entertainment, day: 12, amount: 60, period: "monthly" },
      { name: ExpenseTag.Shopping, day: 18, amount: 100, period: "monthly" },
      { name: ExpenseTag.Misc, day: 22, amount: 80, period: "monthly" },
    ],
  };

  const ssdiPayPeriods = generateMockSsdiPayPeriods(expenses);

  const ssdiConfig: SsdiConfig = {
    year: now.getFullYear(),
    sgaByYear: { [now.getFullYear()]: 1620 },
  };

  const importHistory: ImportHistory = [
    format(subMonths(now, 6), "yyyy-MM-dd"),
    format(subMonths(now, 3), "yyyy-MM-dd"),
    format(subMonths(now, 1), "yyyy-MM-dd"),
  ];

  return {
    [KnownStoreKeys.Expenses]: expenses,
    [KnownStoreKeys.Stocks]: stocks,
    [KnownStoreKeys.Grants]: grants,
    [KnownStoreKeys.RsuVests]: rsuVests,
    [KnownStoreKeys.RsuSettlements]: rsuSettlements,
    [KnownStoreKeys.Sales]: sales,
    [KnownStoreKeys.BalanceSnapshots]: balanceSnapshots,
    [KnownStoreKeys.ForecastConfig]: forecastConfig,
    [KnownStoreKeys.SsdiPayPeriods]: ssdiPayPeriods,
    [KnownStoreKeys.SsdiConfig]: ssdiConfig,
    [KnownStoreKeys.ImportHistory]: importHistory,
    [KnownStoreKeys.Budgets]: generateMockBudgets(),
    [KnownStoreKeys.CategorizeRules]: generateMockCategorizeRules(),
  };
};

export const MOCK_DATA_MAP: MockDataMap = createMockData();
