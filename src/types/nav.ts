import type { IconType } from "react-icons";
import {
  LuChartColumn,
  LuCoins,
  LuDatabase,
  LuFileText,
  LuGauge,
  LuLayers,
  LuLayoutDashboard,
  LuReceiptText,
  LuRepeat,
  LuTrendingUp,
  LuTriangleAlert,
  LuWallet,
} from "react-icons/lu";
import { Pages } from "./routes";

export type NavItem = {
  page: Pages;
  label: string;
  icon: IconType;
  conditional?: "rsu" | "ssdi";
};

export type NavSection = {
  title?: string;
  items: NavItem[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    items: [
      { page: Pages.Overview, label: "Overview", icon: LuLayoutDashboard },
      { page: Pages.TableView, label: "Transactions", icon: LuReceiptText },
    ],
  },
  {
    title: "Plan",
    items: [
      { page: Pages.Budget, label: "Budget", icon: LuGauge },
      { page: Pages.Forecast, label: "Forecast", icon: LuTrendingUp },
    ],
  },
  {
    title: "Insights",
    items: [
      { page: Pages.Charts, label: "Charts", icon: LuChartColumn },
      { page: Pages.Groups, label: "Groups", icon: LuLayers },
      { page: Pages.Recurring, label: "Recurring", icon: LuRepeat },
      { page: Pages.Anomalies, label: "Anomalies", icon: LuTriangleAlert },
    ],
  },
  {
    title: "Net worth",
    items: [
      { page: Pages.Accounts, label: "Accounts", icon: LuWallet },
      { page: Pages.RSU, label: "RSU", icon: LuCoins, conditional: "rsu" },
    ],
  },
  {
    title: "Benefits",
    items: [{ page: Pages.SSDI, label: "SSDI", icon: LuFileText, conditional: "ssdi" }],
  },
];

export const NAV_FOOTER_ITEMS: NavItem[] = [{ page: Pages.Data, label: "Data", icon: LuDatabase }];

export const ALL_NAV_ITEMS: NavItem[] = [...NAV_SECTIONS.flatMap((s) => s.items), ...NAV_FOOTER_ITEMS];

export const MOBILE_TAB_PAGES: Pages[] = [Pages.Overview, Pages.TableView, Pages.Budget, Pages.Charts];

export const isActivePage = (pathname: string, page: string): boolean =>
  page === "/" ? pathname === "/" : pathname === page || pathname.startsWith(`${page}/`);

export const NAV_PAGE_ORDER: Pages[] = ALL_NAV_ITEMS.filter((item) => !item.conditional).map((item) => item.page);
