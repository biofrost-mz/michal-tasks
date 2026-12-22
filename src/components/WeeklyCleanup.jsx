// Týdenní úklid v novém stylu (etapa 9): úkoly bez aktivity 14 dní, rychlé rozhodnutí
// a volitelná rada AI. Logika v src/cleanup/cleanup.js, volání AI přes aiService.
import React from "react";
import { useApp } from "../context/AppContext.jsx";
import "../cleanup/cleanup.css";


const Review = React.lazy(() => import("./review/Review.jsx"));

export default function WeeklyCleanup({ onClose }) {
  const app = useApp();
  return <Review key={JSON.stringify([app.userId, app.activeWorkspaceId])} app={app} onClose={onClose} />;
}
