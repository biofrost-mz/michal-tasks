import React from "react";
import { useApp } from "../context/AppContext.jsx";
import PageLoading from "../components/states/PageLoading.jsx";


const Dashboard = React.lazy(() => import("./dashboard/Dashboard.jsx"));

export default function DashboardPage() {
  const app = useApp();
  return <React.Suspense fallback={<PageLoading label="Načítám přehled…" />}>
    {app.loaded ? <Dashboard app={app} key={JSON.stringify([app.userId,app.activeWorkspaceId])} /> : <PageLoading label="Načítám data…" />}
  </React.Suspense>;
}
