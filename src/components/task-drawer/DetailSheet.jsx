import React from "react";
import { Dialog } from "../../design/Controls.jsx";

// Okno nad detailem úkolu. Jen obal společného okna, aby měl detail jedno místo pro své třídy.
export default function DetailSheet({ className = "", ...props }) {
  return <Dialog className={`td-sheet ${className}`} {...props} />;
}
