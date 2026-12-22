import React from "react";
import { useApp } from "../../context/AppContext.jsx";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog } from "../../design/Controls.jsx";

// Okno akcí nad úkolem. Otevírá se z míst mimo nový vzhled, proto si nese vlastní DesignRoot.
export function BottomSheet(props) {
  const { uiSettings } = useApp();
  return (
    <DesignRoot settings={uiSettings}>
      <Dialog open {...props} />
    </DesignRoot>
  );
}
