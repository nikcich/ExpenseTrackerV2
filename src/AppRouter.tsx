import {
  BrowserRouter,
  HashRouter,
  Route,
  Routes,
} from "react-router-dom";
import { Pages } from "./types/routes";
import { JSX } from "react";

import { TableView } from "./pages/TableView/TableView";
import { Charts } from "./pages/Charts/Charts";
import { ChartDetail } from "./pages/Charts/ChartDetail";
import { ShareNotifications } from "@/components/LocalShare/ShareNotifications";
import { Forecast } from "./pages/Forecast/Forecast";
import { Overview } from "./pages/Overview/Overview";
import { Accounts } from "./pages/Accounts/Accounts";
import { RSU } from "./pages/RSU/RSU";
import { Data } from "./pages/Data/Data";
import { SSDI } from "./pages/SSDI/SSDI";
import { SelectionInsights } from "./pages/SelectionInsights/SelectionInsights";
import { Groups } from "./pages/Groups/Groups";
import { Anomalies } from "./pages/Anomalies/Anomalies";
import { Recurring } from "./pages/Recurring/Recurring";
import { Review } from "./pages/Review/Review";
import { Budget } from "./pages/Budget/Budget";
import { ExpenseTrackerServiceProvider } from "./services/ServiceProvider";
import { AppShell } from "./components/AppShell/AppShell";

const RouteComponent = ({ element }: { element: JSX.Element }) => <AppShell>{element}</AppShell>;

export function AppRouter() {
  const Router = __DEMO_USE_HASH_ROUTER__ ? HashRouter : BrowserRouter;
  return (
    <ExpenseTrackerServiceProvider>
      <ShareNotifications />
      <Router>
        <Routes>
          <Route
            path={Pages.TableView}
            element={<RouteComponent element={<TableView />} />}
          />

          <Route
            path={Pages.Charts}
            element={<RouteComponent element={<Charts />} />}
          />

          <Route
            path={`${Pages.Charts}/:type`}
            element={<RouteComponent element={<ChartDetail />} />}
          />

          <Route
            path={Pages.Forecast}
            element={<RouteComponent element={<Forecast />} />}
          />

          <Route
            path={Pages.Overview}
            element={<RouteComponent element={<Overview />} />}
          />

          <Route
            path={Pages.Accounts}
            element={<RouteComponent element={<Accounts />} />}
          />

          <Route
            path={Pages.RSU}
            element={<RouteComponent element={<RSU />} />}
          />

          <Route
            path={Pages.Data}
            element={<RouteComponent element={<Data />} />}
          />

          <Route
            path={Pages.SSDI}
            element={<RouteComponent element={<SSDI />} />}
          />

          <Route
            path={Pages.SelectionInsights}
            element={<RouteComponent element={<SelectionInsights />} />}
          />

          <Route
            path={Pages.Groups}
            element={<RouteComponent element={<Groups />} />}
          />

          <Route
            path={`${Pages.Groups}/:groupName`}
            element={<RouteComponent element={<Groups />} />}
          />

          <Route
            path={Pages.Anomalies}
            element={<RouteComponent element={<Anomalies />} />}
          />

          <Route
            path={Pages.Budget}
            element={<RouteComponent element={<Budget />} />}
          />

          <Route
            path={Pages.Recurring}
            element={<RouteComponent element={<Recurring />} />}
          />

          <Route
            path={Pages.Review}
            element={<RouteComponent element={<Review />} />}
          />
        </Routes>
      </Router>
    </ExpenseTrackerServiceProvider>
  );
}
