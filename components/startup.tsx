"use client";

import { useEffect, useState } from "react";
import styles from "./startup.module.css";

/** Skip the open mark before paint: later visits, phone embeds, and the judge board. */
export const STARTUP_BOOT = `(function(){try{var q=location.search;var embed=/[?&](embed|shoot)=1/.test(q);var framed=window.top!==window;var seen=sessionStorage.getItem("lw-opened")==="1";if(embed)document.documentElement.dataset.embed="1";if(embed||framed||seen)document.documentElement.dataset.started="1";}catch(e){}})();`;

export function Startup() {
  const [on, setOn] = useState(true);

  useEffect(() => {
    if (document.documentElement.dataset.started === "1") {
      const frame = window.requestAnimationFrame(() => setOn(false));
      return () => window.cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem("lw-opened", "1");
      } catch {
        // The mark still leaves when storage is blocked.
      }
      document.documentElement.dataset.started = "1";
      setOn(false);
    }, 900);
    return () => window.clearTimeout(timer);
  }, []);

  if (!on) return null;

  return (
    <div
      className={styles.startup}
      data-startup=""
      role="presentation"
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) return;
        try {
          sessionStorage.setItem("lw-opened", "1");
        } catch {
          // Private browsing can refuse storage. The mark still leaves.
        }
        document.documentElement.dataset.started = "1";
        setOn(false);
      }}
    >
      <p className={styles.mark}>The Long Way</p>
    </div>
  );
}
