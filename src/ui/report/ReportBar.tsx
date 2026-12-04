"use client";
// The compact bar of the report page: the mark, a back link to the zone or Home, reports waiting to be sent, the language and the hand switch.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "../i18n/provider";
import { hand as storedHand, rememberHand, type Hand } from "../lib/storage";
import { LanguageButton } from "../shell/LanguageButton";
import { Mark } from "../shell/Mark";
import { QUEUE_EVENT, flushQueue, rejectedCount, waitingCount } from "./report-queue";

export const HAND_EVENT = "wavecudo-hand";

export function ReportBar({ zoneId }: { zoneId: string | null }) {
  const { t } = useT();
  const [waiting, setWaiting] = useState(0);
  const [rejected, setRejected] = useState(0);
  const [hand, setHand] = useState<Hand>("right");

  useEffect(() => {
    setHand(storedHand());
    const update = (): void => {
      setWaiting(waitingCount());
      setRejected(rejectedCount());
    };
    update();
    // reports kept on the phone are retried on load and when the connection returns
    void flushQueue();
    const online = (): void => void flushQueue();
    window.addEventListener(QUEUE_EVENT, update);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener(QUEUE_EVENT, update);
      window.removeEventListener("online", online);
    };
  }, []);

  function switchHand(): void {
    const next: Hand = hand === "right" ? "left" : "right";
    rememberHand(next);
    setHand(next);
    window.dispatchEvent(new Event(HAND_EVENT));
  }

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <div className="compact-bar">
          <Mark />
          <Link href={zoneId ? `/zone?z=${zoneId}` : "/"} className="mono small" data-testid="back-link">
            ← {zoneId ? t("zone.title", { id: zoneId }) : t("nav.home")}
          </Link>
          <span className="spacer" />
          {waiting > 0 || rejected > 0 ? (
            <span className="waiting-count" data-testid="queue-status" role="status">
              {waiting > 0 ? `⏳ ${t("queue.waiting", { n: waiting })}` : ""} {rejected > 0 ? `⚠️ ${t("queue.rejected", { n: rejected })}` : ""}
            </span>
          ) : null}
          <LanguageButton />
          <button type="button" className="hand-switch" onClick={switchHand} aria-label={t("hand.switch")} data-testid="hand-switch">
            {hand === "right" ? "🤚 " : "✋ "}
            {t(hand === "right" ? "hand.right" : "hand.left")}
          </button>
        </div>
      </div>
    </header>
  );
}