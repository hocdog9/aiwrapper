"use client";

import { type ReactNode, useId } from "react";
import styles from "../page.module.css";

const TAB_NAMES = ["Settings", "Account", "Rewards"] as const;

export default function SettingsTabs({ children, account, shop, onClose, selected, onSelect }: {
  children: ReactNode;
  account: ReactNode;
  shop: ReactNode;
  onClose: () => void;
  selected: number;
  onSelect: (index: number) => void;
}) {
  const id = useId();
  return <>
    <div className={styles.settingsTabsHeader}>
    <div role="tablist" aria-label="Merune sections" className={styles.settingsTabs}>
      {TAB_NAMES.map((name, index) => <button key={name} type="button" role="tab"
        id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`} aria-selected={selected === index}
        tabIndex={selected === index ? 0 : -1} className={styles.settingsTab} onClick={() => onSelect(index)}
        onKeyDown={event => {
          const next = event.key === "Home" ? 0 : event.key === "End" ? TAB_NAMES.length - 1 :
            event.key === "ArrowLeft" ? (index - 1 + TAB_NAMES.length) % TAB_NAMES.length :
            event.key === "ArrowRight" ? (index + 1) % TAB_NAMES.length : null;
          if (next === null) return;
          event.preventDefault();
          onSelect(next);
          document.getElementById(`${id}-tab-${next}`)?.focus();
        }}>{name}</button>)}
    </div>
    <button type="button" className={styles.settingsCloseButton} onClick={onClose} aria-label="Close panel">×</button>
    </div>
    <div role="tabpanel" id={`${id}-panel-0`} aria-labelledby={`${id}-tab-0`} tabIndex={0} hidden={selected !== 0}>{children}</div>
    <div role="tabpanel" id={`${id}-panel-1`} aria-labelledby={`${id}-tab-1`} tabIndex={0} hidden={selected !== 1}>{selected === 1 && account}</div>
    <div role="tabpanel" id={`${id}-panel-2`} aria-labelledby={`${id}-tab-2`} tabIndex={0} hidden={selected !== 2}>{selected === 2 && shop}</div>
  </>;
}
