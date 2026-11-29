"use client";

import { type ReactNode, useId, useState } from "react";
import styles from "../page.module.css";

export default function SettingsTabs({ children, shop, onClose }: { children: ReactNode; shop: ReactNode; onClose: () => void }) {
  const [selected, setSelected] = useState(0);
  const id = useId();
  return <>
    <div className={styles.settingsTabsHeader}>
    <div role="tablist" aria-label="Account sections" className={styles.settingsTabs}>
      {["Settings", "Shop"].map((name, index) => <button key={name} type="button" role="tab"
        id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`} aria-selected={selected === index}
        tabIndex={selected === index ? 0 : -1} className={styles.settingsTab} onClick={() => setSelected(index)}
        onKeyDown={event => {
          const next = event.key === "Home" ? 0 : event.key === "End" ? 1 :
            ["ArrowLeft", "ArrowRight"].includes(event.key) ? 1 - index : null;
          if (next === null) return;
          event.preventDefault();
          setSelected(next);
          document.getElementById(`${id}-tab-${next}`)?.focus();
        }}>{name}</button>)}
    </div>
    <button type="button" className={styles.settingsCloseButton} onClick={onClose} aria-label="Close panel">×</button>
    </div>
    <div role="tabpanel" id={`${id}-panel-0`} aria-labelledby={`${id}-tab-0`} tabIndex={0} hidden={selected !== 0}>{children}</div>
    <div role="tabpanel" id={`${id}-panel-1`} aria-labelledby={`${id}-tab-1`} tabIndex={0} hidden={selected !== 1}>{selected === 1 && shop}</div>
  </>;
}
